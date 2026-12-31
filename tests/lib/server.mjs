// A stand-in PrepBank for testing: serves the real site files next to a pretend Supabase
// and a pretend AI, all in memory. Nothing here touches the live database, sends email or
// spends AI credit. Run `npm run demo` to click around it yourself.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";
import { seed, pageAnswer, PACK } from "./data.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, "../..");
const MODULES = path.resolve(HERE, "../node_modules");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".json": "application/json" };
const VENDOR = {
  "/vendor/pdf.min.js": "pdfjs-dist/build/pdf.min.js",
  "/vendor/pdf.worker.min.js": "pdfjs-dist/build/pdf.worker.min.js",
  "/vendor/supabase.js": "@supabase/supabase-js/dist/umd/supabase.js",
};
const FONTS = { Gabarito: "gabarito", "Hanken Grotesk": "hanken-grotesk", "JetBrains Mono": "jetbrains-mono" };
const fontCss = Object.entries(FONTS).map(([family, slug]) => `@font-face{font-family:"${family}";font-weight:400 800;src:url(/vendor/fonts/${slug}.woff2) format("woff2")}`).join("\n");

// The site loads these from the internet. Tests use the same files from node_modules.
const localize = (text) => text
  .replaceAll("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/", "/vendor/")
  .replaceAll("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/", "/vendor/")
  .replace(/https:\/\/fonts\.googleapis\.com\/css2[^"]*/, "/vendor/fonts.css")
  .replace(/<link rel="preconnect"[^>]*>/g, "");

export async function startServer({ port = 0 } = {}) {
  const world = { db: seed(), files: new Map(), ai: { queue: [], calls: [], delay: 0 }, failSaves: false };
  const reset = () => { world.db = seed(); world.files.clear(); world.ai = { queue: [], calls: [], delay: 0 }; world.failSaves = false; };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const body = () => { try { return JSON.parse(raw.toString() || "{}"); } catch { return {}; } };
    const send = (status, data, type = "application/json") => {
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      res.end(Buffer.isBuffer(data) || typeof data === "string" ? data : JSON.stringify(data));
    };
    try {
      if (url.pathname.startsWith("/sb/auth/v1/")) return auth(url, body(), send);
      if (url.pathname.startsWith("/sb/rest/v1/")) return rest(req, url, body(), send);
      if (url.pathname.startsWith("/sb/storage/v1/object/")) return storage(req, url, raw, body, send);
      if (url.pathname === "/api/ai") return ai(req, body(), send);
      if (url.pathname === "/config.js") return send(200, `window.PREPBANK_CONFIG={SUPABASE_URL:location.origin+"/sb",SUPABASE_ANON_KEY:"test-key"};`, "text/javascript");
      if (url.pathname === "/vendor/fonts.css") return send(200, fontCss, "text/css");
      const font = url.pathname.match(/^\/vendor\/fonts\/([a-z-]+)\.woff2$/);
      if (font && Object.values(FONTS).includes(font[1])) return send(200, await readFile(`${MODULES}/@fontsource-variable/${font[1]}/files/${font[1]}-latin-wght-normal.woff2`), "font/woff2");
      if (VENDOR[url.pathname]) return send(200, await readFile(path.join(MODULES, VENDOR[url.pathname])), "text/javascript");
      const file = path.join(SITE, url.pathname === "/" ? "index.html" : path.normalize(url.pathname));
      const type = TYPES[path.extname(file)];
      if (!type || !file.startsWith(SITE + path.sep) || /node_modules|[/\\]\./.test(file.slice(SITE.length))) return send(404, "Not found", "text/plain");
      const text = await readFile(file, "utf8").catch(() => null);
      return text === null ? send(404, "Not found", "text/plain") : send(200, localize(text), type);
    } catch (e) {
      console.error("test server:", req.method, req.url, e);
      send(500, { message: String(e) });
    }
  });

  // ---- Sign in ----
  const sessionFor = (u) => ({
    access_token: "token-" + u.id, refresh_token: "refresh-" + u.id, token_type: "bearer", expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    user: { id: u.id, email: u.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-09-01T00:00:00Z" },
  });
  function auth(url, b, send) {
    const { users, profiles } = world.db;
    if (url.pathname.endsWith("/token")) {
      const u = b.refresh_token ? users.find((x) => "refresh-" + x.id === b.refresh_token) : users.find((x) => x.email === b.email && x.password === b.password);
      return u ? send(200, sessionFor(u)) : send(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    if (url.pathname.endsWith("/signup")) {
      const u = { id: crypto.randomUUID(), email: b.email, password: b.password };
      users.push(u); profiles.push({ id: u.id, display_name: b.data.display_name, is_admin: false, theme: "system", accent: "scots" });
      return send(200, sessionFor(u));
    }
    if (url.pathname.endsWith("/logout")) return send(204, "");
    return send(404, { msg: "not part of the stand-in" });
  }

  // ---- Database: just enough of Supabase's query language for this site ----
  const userOf = (req) => (req.headers.authorization || "").match(/^Bearer token-(.+)$/)?.[1];
  function rest(req, url, b, send) {
    const { db } = world, uid = userOf(req), name = url.pathname.split("/v1/")[1];
    if (!uid && name !== "rpc/is_inappropriate") return send(401, { message: "not signed in" });
    if (name.startsWith("rpc/")) {
      const fn = { is_inappropriate: () => /badword/i.test(b.t), class_test_list: () => [], my_test_stats: () => [], my_stats: () => db.stats, leaderboard: () => db.leaderboard }[name.slice(4)];
      return fn ? send(200, JSON.stringify(fn())) : send(404, { message: "unknown function " + name });
    }
    if (name === "guides" && world.failSaves && req.method !== "GET") return send(500, { message: "save failed" });
    const table = db[name] || (name === "class_test_counts" ? db.classes.map((c) => ({ class_id: c.id, test_count: db.tests.filter((t) => t.class_id === c.id).length, official_count: db.tests.filter((t) => t.class_id === c.id && t.is_official).length })) : null);
    if (!table) return send(404, { message: "unknown table " + name });
    const filters = [...url.searchParams].filter(([, v]) => v.startsWith("eq."));
    const mine = (r) => name !== "guides" || r.user_id === uid; // same privacy rule as upgrade 10
    let rows = table.filter((r) => mine(r) && filters.every(([k, v]) => String(r[k]) === v.slice(3)));
    if (req.method === "POST") {
      rows = [].concat(b).map((r) => {
        const old = r.id && table.find((x) => x.id === r.id);
        if (old) return Object.assign(old, r);
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...r }; table.push(row); return row;
      });
    } else if (req.method === "PATCH") rows.forEach((r) => Object.assign(r, b));
    else if (req.method === "DELETE") db[name] = table.filter((r) => !rows.includes(r));
    const order = url.searchParams.get("order")?.split(",")[0].split(".");
    if (order) rows = [...rows].sort((x, y) => (x[order[0]] > y[order[0]] ? 1 : -1) * (order[1] === "desc" ? -1 : 1));
    rows = rows.map((r) => ({ ...r, ...(name === "tests" ? { profiles: db.profiles.find((p) => p.id === r.created_by), classes: db.classes.find((c) => c.id === r.class_id) } : {}), ...(name === "pins" ? { tests: db.tests.find((t) => t.id === r.test_id) || null } : {}) }));
    const one = /pgrst\.object/.test(req.headers.accept || "");
    if (one && rows.length !== 1) return send(406, { code: "PGRST116", message: "expected one row" });
    send(200, one ? rows[0] : rows);
  }

  // ---- Files ----
  function storage(req, url, raw, body, send) {
    const rel = decodeURIComponent(url.pathname.split("/object/")[1]);
    if (req.method === "POST" && rel === "sign/guides") return send(200, body().paths.map((p) => ({ path: p, error: null, signedURL: `/object/signed/guides/${p}?token=t` })));
    if (req.method === "GET") { const f = world.files.get(rel.replace(/^signed\//, "")); return f ? send(200, f, "image/jpeg") : send(404, { message: "no such file" }); }
    if (req.method === "DELETE") { for (const p of body().prefixes || []) world.files.delete(`guides/${p}`); return send(200, []); }
    const dir = rel.split("/")[1];
    if (dir !== userOf(req)) return send(403, { message: "wrong folder" });
    const boundary = (req.headers["content-type"] || "").match(/boundary=(.+)$/)?.[1];
    let file = raw;
    if (boundary) { // the file is the last part of the form
      const start = raw.lastIndexOf(Buffer.from("\r\n\r\n")) + 4;
      const jpeg = raw.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
      file = raw.subarray(jpeg > 0 ? jpeg : start, raw.lastIndexOf(Buffer.from(`\r\n--${boundary}`)));
    }
    world.files.set(rel, Buffer.from(file)); send(200, { Key: rel, Id: "x" });
  }

  // ---- AI: answers from the queue first, so a test can make it fail or ask for a rotation ----
  async function ai(req, b, send) {
    if (!userOf(req)) return send(401, { error: "Sign in first." });
    world.ai.calls.push({ ...b, image: b.image && b.image.length });
    if (world.ai.delay) await new Promise((r) => setTimeout(r, world.ai.delay));
    const next = b.action === "read" && world.ai.queue.shift();
    if (next) return send(next.status || 200, next.json);
    if (b.action === "read") return send(200, pageAnswer(b.width, b.height));
    if (b.action === "grade") return send(200, { results: b.pairs.map((p) => ({ isCorrect: p.studentAnswer.toLowerCase().includes(p.expectedAnswer.toLowerCase()), feedback: "Checked by the stand-in." })) });
    if (b.action === "generate") return send(200, { detectedUnit: 2, mc: world.db.tests[0].questions.filter((q) => q.type === "mc").slice(0, b.counts.mc), short: [], flashcards: world.db.tests[0].flashcards.slice(0, b.counts.flashcards) });
    if (b.action === "sheet") return send(200, PACK.sheet);
    if (b.action === "questions") return send(200, { questions: PACK.questions });
    if (b.action === "review") return send(200, { score: 88, note: "Clear questions." });
    send(400, { error: "Unknown action" });
  }

  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  return { url: `http://localhost:${server.address().port}`, world, reset, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer({ port: 4173 });
  console.log(`Stand-in PrepBank: ${s.url}\nSign in with student@example.com / test-password`);
}
