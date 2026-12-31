// Measures every screen against the rules in docs/design-rules.md that a computer can check:
// contrast, tap size, text size, sideways scrolling, labels and starting position.
//   npm run audit        prints problems, exits 1 if a "must" rule is broken
import { chromium, devices } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { startServer } from "./lib/server.mjs";
import { STUDENT, samplePhoto } from "./lib/data.mjs";

const AXE = new URL("./node_modules/axe-core/axe.min.js", import.meta.url).pathname;
const OUT = new URL("./out/audit/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch(), server = await startServer();
const photo = { name: "guide.jpg", mimeType: "image/jpeg", buffer: await samplePhoto(browser) };
const act = (p, n) => p.locator(`[data-action="${n}"]`).first();
const click = (p, n) => act(p, n).evaluate((el) => el.click()); // works even if a screen hides the button

const VISITS = [
  ["sign in", async () => {}],
  ["sign up", async (p) => { await click(p, "auth-tab-signup"); }],
  ["study guides", async (p) => { await p.fill("#display_name", "x").catch(() => {}); await click(p, "auth-tab-signin"); await p.fill("#email", STUDENT.email); await p.fill("#password", STUDENT.password); await p.click('#auth-form button[type="submit"]'); await p.waitForSelector("#guide-files", { state: "attached" }); }],
  ["a guide", async (p) => { await p.setInputFiles("#guide-files", photo); await p.waitForFunction(() => document.querySelector(".guide-status")?.textContent === "Saved"); }],
  ["guide with photo", async (p) => { await click(p, "guide-photos"); }],
  ["guide editing", async (p) => { await click(p, "guide-edit"); }],
  ["study pack", async (p) => { await click(p, "guide-cancel-edits"); await p.click('[data-tab="practice"]'); await click(p, "pack-make"); await p.waitForSelector('[data-action="pack-start"]'); }],
  ["pack question", async (p) => { await click(p, "pack-start"); await p.locator(".choice").nth(0).click(); await p.waitForSelector(".feedback"); }],
  ["pack score", async (p) => { await click(p, "pack-next"); await click(p, "pack-next"); await p.waitForSelector(".pack-result"); }],
  ["key ideas", async (p) => { await click(p, "pack-exit"); await p.click('[data-tab="ideas"]'); await p.waitForSelector(".pack-sheet"); }],
  ["classes", async (p) => { await click(p, "nav-browse"); await p.waitForSelector(".class-row"); }],
  ["a class", async (p) => { await p.locator(".class-row").first().click(); await p.waitForSelector(".test-row"); }],
  ["a test", async (p) => { await p.locator(".test-row").first().click(); }],
  ["flashcards", async (p) => { await click(p, "start-flashcards"); await p.waitForSelector(".flashcard"); }],
  ["question", async (p) => { await click(p, "close-flashcards"); await click(p, "start-study"); await p.locator(".choice").nth(0).click(); await click(p, "quiz-check"); }],
  ["my tests", async (p) => { await click(p, "nav-mytests"); await p.waitForSelector(".stats"); }],
  ["leaderboard", async (p) => { await click(p, "nav-leaderboard"); await p.waitForSelector(".lb-row"); }],
  ["settings", async (p) => { await click(p, "nav-settings"); await p.waitForSelector(".settings"); }],
];

function measure() {
  const found = [], seen = new Set();
  const add = (must, rule, el, detail) => {
    const label = (el.getAttribute?.("aria-label") || el.textContent || el.id || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
    const spot = el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/)[0] : "");
    const key = rule + spot + detail; if (seen.has(key)) return; seen.add(key);
    found.push({ must, rule, spot, label, detail });
  };
  const cv = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const backdrop = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none") return null; const c = rgba(s.backgroundColor); stack.push(c); if (c[3] === 1) break; } return stack.reverse().reduce((under, c) => over(c, under), [255, 255, 255, 1]); };
  const visible = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.opacity !== "0"; };

  if (document.documentElement.scrollWidth > innerWidth + 1) add(true, "no sideways scrolling", document.body, `page is ${document.documentElement.scrollWidth}px wide on a ${innerWidth}px screen`);
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el) || el.closest("svg")) continue;
    const look = getComputedStyle(el);
    if (look.backgroundImage.includes("gradient") && !el.matches(".skeleton")) add(true, "looks AI-made", el, "gradient");
    if (look.backdropFilter && look.backdropFilter !== "none") add(true, "looks AI-made", el, "frosted glass");
    if (/ [2-6]px 0px 0px 0px inset/.test(look.boxShadow) || (parseFloat(look.borderLeftWidth) >= 3 && !parseFloat(look.borderTopWidth))) add(true, "looks AI-made", el, "colored stripe on the left");
    const s = getComputedStyle(el), size = parseFloat(s.fontSize);
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !el.closest(":disabled")) {
      const bg = backdrop(el);
      if (bg) {
        const fg = over(rgba(s.color), bg), [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
        const need = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
        if (ratio < need - 0.01) add(true, "readable contrast", el, `${ratio.toFixed(1)}:1, needs ${need}:1`);
      }
      if (size < 12) add(false, "text at least 12px", el, `${size.toFixed(1)}px`);
    }
    if (el.matches('button, a[href], [role="button"], select, input:not([type="file"]):not([type="hidden"])') && s.display !== "inline") {
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) add(true, "tap size at least 24px", el, `${Math.round(r.width)}x${Math.round(r.height)}`);
      else if (innerWidth < 500 && r.height < 40) add(false, "phone tap size about 44px", el, `${Math.round(r.height)}px tall`);
      if (!(el.textContent.trim() || el.getAttribute("aria-label") || el.title || (el.labels && el.labels.length))) add(true, "every control has a name", el, "no label");
    }
    if (el.matches("input, textarea, select") && innerWidth < 500 && size < 16) add(false, "phone text boxes at least 16px", el, `${size.toFixed(1)}px makes iPhones zoom in`);
    if (el.matches("img:not([alt])")) add(true, "every control has a name", el, "picture without alt text");
  }
  return found;
}

const all = new Map();
for (const [mode, options] of Object.entries({
  "phone light": { ...devices["iPhone 13"], defaultBrowserType: undefined, colorScheme: "light" },
  "phone dark": { ...devices["iPhone 13"], defaultBrowserType: undefined, colorScheme: "dark" },
  "laptop light": { viewport: { width: 1280, height: 800 }, colorScheme: "light" },
})) {
  server.reset();
  const context = await browser.newContext({ ...options, reducedMotion: "reduce" }), p = await context.newPage();
  await p.addInitScript({ path: AXE });
  p.setDefaultTimeout(12000);
  await p.goto(server.url); await p.waitForSelector("#auth-form");
  for (const [screen, go] of VISITS) {
    await go(p); await p.waitForTimeout(500);
    const problems = await p.evaluate(measure);
    const axe = await p.evaluate(() => window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"], resultTypes: ["violations"] }));
    for (const v of axe.violations) for (const n of v.nodes.slice(0, 3)) problems.push({ must: !v.tags.includes("best-practice"), rule: "accessibility " + v.id, spot: n.target.join(" ").slice(0, 80), label: v.help, detail: (n.any[0] || n.all[0] || n.none[0] || {}).message || "" });
    const y = await p.evaluate(() => scrollY);
    if (y > 0 && screen === "study guides") problems.push({ must: true, rule: "new screens start at the top", spot: "page", label: screen, detail: `opened ${y}px down` });
    for (const f of problems) {
      const key = [f.rule, f.spot, f.detail].join("|");
      if (!all.has(key)) all.set(key, { ...f, where: new Set() });
      all.get(key).where.add(`${mode}: ${screen}`);
    }
    await p.screenshot({ path: `${OUT}${mode}-${screen}.png`.replaceAll(" ", "-"), fullPage: true });
  }
  await context.close();
}
await browser.close(); await server.close();

const list = [...all.values()].map((f) => ({ ...f, where: [...f.where] })).sort((a, b) => b.must - a.must || a.rule.localeCompare(b.rule));
await writeFile(OUT + "audit.json", JSON.stringify(list, null, 2));
for (const f of list) console.log(`${f.must ? "MUST FIX" : "improve "}  ${f.rule}: ${f.spot} "${f.label}" ${f.detail}  [${f.where.slice(0, 2).join(", ")}${f.where.length > 2 ? ` +${f.where.length - 2}` : ""}]`);
const must = list.filter((f) => f.must).length;
console.log(`\n${must} to fix, ${list.length - must} to improve`);
process.exit(must ? 1 : 0);
