// Runs every database upgrade on a throwaway Postgres, then acts as a signed-out visitor and as a
// nosy student to make sure neither can reach what isn't theirs. Needs Postgres installed (not running).
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SQL = path.join(HERE, "../supabase");
const versions = existsSync("/usr/lib/postgresql") ? readdirSync("/usr/lib/postgresql").sort((a, b) => b - a) : [];
const BIN = versions.length ? `/usr/lib/postgresql/${versions[0]}/bin/` : "";
const dir = mkdtempSync("/tmp/prepbank-db-"); chmodSync(dir, 0o777);
const root = process.getuid() === 0; // Postgres refuses to run as root
const run = (cmd, args, opts = {}) => root ? execFileSync("runuser", ["-u", "postgres", "--", BIN + cmd, ...args], opts) : execFileSync(BIN + cmd, args, opts);
const psql = (sql, stop = true) => {
  const args = ["-h", dir, "-U", "postgres", "-d", "postgres", "-qtA", "-v", `ON_ERROR_STOP=${stop ? 1 : 0}`];
  const r = root ? spawnSync("runuser", ["-u", "postgres", "--", "psql", ...args], { input: sql }) : spawnSync("psql", args, { input: sql });
  return { ok: r.status === 0, out: String(r.stdout).trim(), err: String(r.stderr).trim() };
};
const must = (sql, what) => { const r = psql(sql); if (!r.ok) throw new Error(`${what}: ${r.err}`); return r.out; };

let failed = 0;
const check = (name, good, detail = "") => { console.log(`${good ? "ok  " : "FAIL"} ${name}${good ? "" : "\n      " + detail}`); if (!good) failed++; };
const ANN = "aaaaaaaa-0000-4000-8000-000000000001", BOB = "bbbbbbbb-0000-4000-8000-000000000002";
const T = "cccccccc-0000-4000-8000-000000000003", OFFICIAL = "cccccccc-0000-4000-8000-000000000004", G = "dddddddd-0000-4000-8000-000000000005";
const as = (who, sql) => psql(`select set_config('test.uid', '${who || ""}', false), set_config('test.role', '${who ? "authenticated" : "anon"}', false) \\g /dev/null\nset role ${who ? "authenticated" : "anon"};\n${sql}`);
// Blocked means an error, or nothing touched
const blocked = (name, who, sql) => { const r = as(who, sql); check(name, !r.ok || ["", "0"].includes(r.out), r.out); };
const allowed = (name, who, sql) => { const r = as(who, sql); check(name, r.ok && !["", "0"].includes(r.out), r.err || "nothing happened"); };

try {
  run("initdb", ["-D", `${dir}/data`, "-U", "postgres", "-A", "trust"], { stdio: "ignore" });
  run("pg_ctl", ["-D", `${dir}/data`, "-o", `-k ${dir} -c listen_addresses=''`, "-w", "-l", `${dir}/log`, "start"], { stdio: "ignore" });
  must(readFileSync(`${HERE}/db/before.sql`, "utf8"), "before.sql");
  must(readFileSync(`${SQL}/schema.sql`, "utf8"), "schema.sql");
  must(readFileSync(`${HERE}/db/leftovers.sql`, "utf8"), "leftovers.sql");
  const upgrades = readdirSync(SQL).filter((f) => /^\d{3}_/.test(f)).sort();
  const text = (f) => readFileSync(`${SQL}/${f}`, "utf8").replace(/create extension if not exists pg_cron[^;]*;/, "");
  for (const f of upgrades) must(text(f), f);
  check(`upgrades 2 to ${Number(upgrades.at(-1).slice(0, 3))} run in order`, true);
  const last = psql(text(upgrades.at(-1))); check(`${upgrades.at(-1)} is safe to run twice`, last.ok, last.err);

  must(`insert into auth.users (id, email, raw_user_meta_data) values ('${ANN}', 'ann@example.com', '{"display_name":"Ann"}'), ('${BOB}', 'bob@example.com', '{"display_name":"Bob"}');
    insert into public.tests (id, class_id, title, created_by, is_official, questions) select v.id::uuid, c.id, 'Test', '${ANN}', v.o, '[]' from (values ('${T}', false), ('${OFFICIAL}', true)) v(id, o), (select id from public.classes limit 1) c;
    insert into public.guides (id, user_id, title) values ('${G}', '${ANN}', 'Ann private guide');
    insert into public.attempts (user_id, test_id, mode, score, total) values ('${ANN}', '${T}', 'study', 1, 2);
    insert into storage.objects (bucket_id, name) values ('guides', '${ANN}/${G}/page-0.jpg');`, "sample rows");

  const open = must("select string_agg(relname, ', ') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity", "rls");
  check("every table has row level security on", open === "", open);
  for (const t of must("select string_agg(relname, ' ') from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')", "tables").split(" ")) blocked(`signed out: can't read ${t}`, null, `select count(*) from public.${t}`);

  const first = `(select id from public.classes limit 1)`;
  blocked("student: can't read a classmate's guide", BOB, "select count(*) from public.guides");
  blocked("student: can't change a classmate's guide", BOB, `update public.guides set title = 'x' where id = '${G}' returning 1`);
  blocked("student: can't save a guide under a classmate's name", BOB, `insert into public.guides (user_id, title) values ('${ANN}', 'x') returning 1`);
  blocked("student: can't see a classmate's guide photos", BOB, "select count(*) from storage.objects where bucket_id = 'guides'");
  blocked("student: can't put a file in a classmate's folder", BOB, `insert into storage.objects (bucket_id, name) values ('guides', '${ANN}/x.jpg') returning 1`);
  blocked("student: can't see a classmate's scores", BOB, "select count(*) from public.attempts");
  blocked("student: can't see AI usage", BOB, "select count(*) from public.ai_usage");
  blocked("student: can't reset their own AI limit", BOB, "delete from public.ai_usage returning 1");
  blocked("student: can't call the AI counter", BOB, `select public.use_ai_quota('${BOB}', 'read', 999)`);
  blocked("student: can't make themselves an admin", BOB, `update public.profiles set is_admin = true where id = '${BOB}' returning 1`);
  blocked("student: can't post a test as a classmate", BOB, `insert into public.tests (class_id, title, created_by) values (${first}, 'x', '${ANN}') returning 1`);
  blocked("student: can't delete a classmate's test", BOB, `delete from public.tests where id = '${T}' returning 1`);
  blocked("student: can't rewrite their own test after it's scored", ANN, `update public.tests set title = 'x' where id = '${T}' returning 1`);
  blocked("student: can't delete an official test", ANN, `delete from public.tests where id = '${OFFICIAL}' returning 1`);
  blocked("student: can't add or delete classes", BOB, `with d as (delete from public.classes returning 1) select count(*) from d`);
  blocked("student: can't use a tracking link as a profile picture", BOB, `update public.profiles set avatar_url = 'https://evil.example/p.png' where id = '${BOB}' returning 1`);
  blocked("student: can't give themselves a paid plan", BOB, `with u as (update public.subscriptions set status = 'active' where user_id = '${BOB}' returning status) select count(*) from u where status = 'active'`);
  check("student: can't make a test official", as(BOB, `insert into public.tests (class_id, title, created_by, is_official) values (${first}, 'x', '${BOB}', true) returning is_official`).out === "f");
  blocked("student: can't save more than 20 tests a day, even with fake dates", BOB, `insert into public.tests (class_id, title, created_by, created_at) select ${first}, 'x', '${BOB}', '2020-01-01' from generate_series(1, 25) returning 1`);

  allowed("student: can read classes and tests", BOB, "select count(*) from public.tests t join public.classes c on c.id = t.class_id");
  allowed("student: can post a test", BOB, `insert into public.tests (class_id, title, created_by) values (${first}, 'mine', '${BOB}') returning 1`);
  allowed("student: can delete their own test", BOB, `delete from public.tests where created_by = '${BOB}' returning 1`);
  allowed("student: can save and reopen a guide", BOB, `insert into public.guides (user_id, title) values ('${BOB}', 'mine') returning 1; select count(*) from public.guides`);
  allowed("student: can store a guide photo", BOB, `insert into storage.objects (bucket_id, name) values ('guides', '${BOB}/g/page-0.jpg') returning 1`);
  allowed("student: can record a score", BOB, `insert into public.attempts (user_id, test_id, mode, score, total) values ('${BOB}', '${T}', 'test', 1, 2) returning 1`);
  allowed("student: can change their name and color", BOB, `update public.profiles set display_name = 'Bobby', accent = 'teal' where id = '${BOB}' returning 1`);
  allowed("student: can see the leaderboard", BOB, "select count(*) from public.leaderboard(50)");

  // A trigger that writes to a table with triggers of its own could set itself off
  const writers = must("select string_agg(p.proname, ', ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype and p.prosrc ~* '(insert into|update public|delete from)' and p.proname <> 'handle_new_user'", "triggers");
  check("no trigger writes to tables, so none can set itself off", writers === "", writers);
} catch (e) { console.error(e.message); failed++; } finally {
  try { run("pg_ctl", ["-D", `${dir}/data`, "-m", "immediate", "stop"], { stdio: "ignore" }); } catch { /* never started */ }
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} failed` : "\nThe database rules hold");
process.exit(failed ? 1 : 0);
