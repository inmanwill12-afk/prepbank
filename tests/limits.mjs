// Runs the real api/ai.js with a pretend database and a pretend Claude, to prove the spending limits
// stop a request before any money is spent.
import { createRequire } from "node:module";
import { Readable } from "node:stream";
Object.assign(process.env, { ANTHROPIC_API_KEY: "test", SUPABASE_URL: "http://db.test", SUPABASE_ANON_KEY: "test", SUPABASE_SERVICE_ROLE_KEY: "test", AI_DAILY_BUDGET_USD: "1" });
const handler = createRequire(import.meta.url)("../api/ai.js");
let world;
globalThis.fetch = async (url, opts = {}) => {
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
  url = String(url);
  if (url.includes("anthropic.com")) { world.claude.push(JSON.parse(opts.body)); return world.claudeDown ? reply({ error: { message: "secret detail" } }, 500) : reply({ content: [{ type: "text", text: '{"results":[]}' }], stop_reason: "end_turn" }); }
  if (url.includes("/auth/v1/user")) return world.signedOut ? reply({}, 401) : reply({ id: "11111111-1111-4111-8111-111111111111" });
  if (url.includes("use_ai_quota")) { world.counted++; return world.dbDown ? reply({ message: "no" }, 500) : reply(world.underLimit); }
  if (url.includes("/ai_usage")) return reply(world.usage);
  throw new Error("unexpected call to " + url);
};
console.error = () => {};
async function ask(set = {}, body = {}) {
  world = { claude: [], counted: 0, underLimit: true, usage: [], ...set };
  const res = { status(c) { this.code = c; return this; }, json(d) { this.data = d; return this; }, setHeader() {}, end() {} };
  const text = JSON.stringify({ action: "grade", pairs: [{ prompt: "p", expectedAnswer: "a", studentAnswer: "x".repeat(100000) }], ...body });
  await handler(Object.assign(Readable.from([text]), { method: "POST", headers: { authorization: "Bearer x" } }), res);
  return { code: res.code, error: res.data && res.data.error, calls: world.claude.length, sent: JSON.stringify(world.claude), counted: world.counted };
}
let failed = 0;
const check = (name, good, got) => { console.log(`${good ? "ok  " : "FAIL"} ${name}${good ? "" : "\n      " + JSON.stringify(got).slice(0, 300)}`); if (!good) failed++; };
let r = await ask(); check("AI: a normal request goes through", r.code === 200 && r.calls === 1, r);
check("AI: a huge answer is trimmed before it's paid for", r.sent.length < 8000, r.sent.length);
r = await ask({ signedOut: true }); check("AI: signed out is refused for free", r.code === 401 && !r.calls, r);
r = await ask({ dbDown: true }); check("AI: off when the limits can't be checked", r.code === 503 && !r.calls, r);
r = await ask({ underLimit: false }); check("AI: a student over their limit is refused for free", r.code === 429 && !r.calls, r);
r = await ask({ usage: Array(10).fill({ action: "sheet", used: 3 }) }); check("AI: the whole site stops at the daily budget", r.code === 429 && !r.calls && /used up for today/.test(r.error), r);
r = await ask({ usage: [{ action: "sheet", used: 100000 }] }); check("AI: refused requests don't eat everyone's budget", r.code === 200, r);
for (const action of ["nope", "constructor"]) { r = await ask({}, { action }); check(`AI: unknown action "${action}" is refused for free`, r.code === 400 && r.error === "Unknown action" && !r.calls && !r.counted, r); }
r = await ask({ claudeDown: true }); check("AI: an error isn't retried in a loop or shown raw", r.calls === 1 && !/secret/.test(r.error), r);
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
