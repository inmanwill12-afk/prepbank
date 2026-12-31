// Clicks through PrepBank like a student would, on a phone and on a laptop.
//   npm test                 everything
//   npm test -- phone guide  only checks whose name contains "phone" and "guide"
// Screenshots and a report land in tests/out/checks/.
import { chromium, devices } from "playwright";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { startServer } from "./lib/server.mjs";
import { STUDENT, GUIDE, PAPER, PICTURE, samplePhoto, samplePdf } from "./lib/data.mjs";

const OUT = process.env.OUT_DIR || new URL("./out/checks/", import.meta.url).pathname; // must end in /
const words = process.argv.slice(2).filter((a) => !a.startsWith("--")).map((a) => a.toLowerCase());
const SCREENS = { phone: { ...devices["iPhone 13"], defaultBrowserType: undefined }, laptop: { viewport: { width: 1280, height: 800 } } };

const browser = await chromium.launch();
const server = await startServer();
const { world } = server;
await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
const jpg = (buffer, name = "guide.jpg") => ({ name, mimeType: "image/jpeg", buffer });
const photo = jpg(await samplePhoto(browser));

const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const same = (got, want, what) => ok(JSON.stringify(got) === JSON.stringify(want), `${what}\n      wanted ${JSON.stringify(want)}\n      got    ${JSON.stringify(got)}`);

// ---- Steps several checks share ----
const act = (p, name) => p.locator(`[data-action="${name}"]`).first();
async function signIn(p) {
  await p.goto(server.url);
  await p.fill("#email", STUDENT.email); await p.fill("#password", STUDENT.password);
  await p.click('#auth-form button[type="submit"]');
  await p.waitForSelector("#guide-files", { state: "attached" });
}
async function upload(p, files = photo) { await p.setInputFiles("#guide-files", files); }
const saved = (p) => p.waitForFunction(() => document.querySelector(".guide-status")?.textContent === "Saved", null, { timeout: 20000 });
async function makeGuide(p) { await signIn(p); await upload(p); await saved(p); }
const openClass = async (p, name) => { await act(p, "nav-browse").click(); await p.locator(".class-row", { hasText: name }).click(); };
const openTest = async (p) => { await openClass(p, "AP Biology"); await p.locator(".test-row").first().click(); };
async function tabTo(p, sel) {
  for (let i = 0; i < 60; i++) { if (await p.evaluate((s) => document.activeElement.matches(s), sel)) return; await p.keyboard.press("Tab"); }
  throw new Error(`Tab never reached ${sel}`);
}
const plain = (t) => t.replace(/\*\*/g, "");

async function sheetText(p, n = 0) {
  return p.locator(".sheet").nth(n).evaluate((s) => [...s.children].map((el) => el.tagName === "FIGURE" ? "[picture] " + el.querySelector("img").alt
    : el.classList.contains("guide-item") ? el.querySelector("span").textContent + " " + el.querySelector("p").textContent : el.textContent));
}
const expected = GUIDE.blocks.map(([type, text, marker]) => type === "picture" ? "[picture] " + text : marker ? `${marker} ${text}` : plain(text));

// Average color difference (0-255) between the picture on the page and that spot on the sample photo
async function pictureError(p, src) {
  return p.evaluate(async ([src, photo64, pic, paper]) => {
    const load = async (u) => { const i = new Image(); i.crossOrigin = "anonymous"; i.src = u; await i.decode(); return i; };
    const small = (img, x, y, w, h) => { const c = document.createElement("canvas"); c.width = 48; c.height = 32; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, x, y, w, h, 0, 0, 48, 32); return g.getImageData(0, 0, 48, 32).data; };
    const got = await load(src), all = await load("data:image/jpeg;base64," + photo64), pad = 0.008 * paper.h;
    const a = small(got, 0, 0, got.naturalWidth, got.naturalHeight), b = small(all, pic.x - pad, pic.y - pad, pic.w + 2 * pad, pic.h + 2 * pad);
    let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
    return d / (a.length * 0.75);
  }, [src, photo.buffer.toString("base64"), PICTURE, PAPER]);
}

// ---- What gets checked ----
const CHECKS = {
  "sign in: wrong password shows an error": async (p) => {
    await p.goto(server.url); await p.fill("#email", STUDENT.email); await p.fill("#password", "not-it-at-all");
    await p.click('#auth-form button[type="submit"]');
    await p.waitForSelector(".auth-card .error-box");
    ok(/invalid/i.test(await p.textContent(".error-box")), "no useful message");
  },
  "sign in: a mistyped password keeps your email": async (p) => {
    await p.goto(server.url); await p.fill("#email", STUDENT.email); await p.fill("#password", "not-it-at-all");
    await p.click('#auth-form button[type="submit"]'); await p.waitForSelector(".error-box");
    same(await p.inputValue("#email"), STUDENT.email, "The email box was emptied, so the student has to type it again");
  },
  "sign up: new account lands on study guides": async (p) => {
    await p.goto(server.url); await act(p, "auth-tab-signup").click();
    await p.fill("#display_name", "New Kid"); await p.fill("#email", "new@example.com"); await p.fill("#password", "another-pass");
    await p.click('#auth-form button[type="submit"]'); await p.waitForSelector("#guide-files", { state: "attached" });
  },
  "guide: photo comes back word for word": async (p) => { await makeGuide(p); same(await sheetText(p), expected, "The words don't match the page"); },
  "guide: picture is cut from the right spot": async (p) => {
    await makeGuide(p);
    const err = await pictureError(p, await p.getAttribute(".sheet figure img", "src"));
    ok(err < 12, `The picture is off by ${err.toFixed(1)} (limit 12)`);
  },
  "guide: sideways photo is turned upright": async (p) => {
    await signIn(p); world.ai.queue.push({ json: { rotate: 90, title: "", blocks: [] } });
    await upload(p, jpg(await samplePhoto(browser, { turned: true }))); await saved(p);
    const err = await pictureError(p, await p.getAttribute(".sheet figure img", "src"));
    ok(err < 14, `The picture is off by ${err.toFixed(1)} (limit 14)`);
  },
  "guide: two-page PDF": async (p) => {
    await signIn(p); await upload(p, { name: "guide.pdf", mimeType: "application/pdf", buffer: await samplePdf(browser) }); await saved(p);
    same(await p.locator(".sheet").count(), 2, "Wrong number of pages");
    for (const n of [0, 1]) same(await sheetText(p, n), expected, `Page ${n + 1} doesn't match`);
    const err = await pictureError(p, await p.locator(".sheet figure img").nth(1).getAttribute("src"));
    ok(err < 14, `Page 2's picture is off by ${err.toFixed(1)}`);
  },
  "guide: reopens with the same words and pictures": async (p) => {
    await makeGuide(p); await act(p, "nav-guides").click(); await p.locator(".guide-card").click(); await p.waitForSelector(".sheet figure img");
    same(await sheetText(p), expected, "The saved copy is different");
    const err = await pictureError(p, await p.getAttribute(".sheet figure img", "src")); ok(err < 14, `The saved picture is off by ${err.toFixed(1)}`);
  },
  "guide: fixing a mistake is kept": async (p) => {
    await makeGuide(p); await act(p, "guide-edit").click();
    await p.locator("[data-edit]").nth(3).fill("Nucleus holds the DNA (chromosomes)"); await act(p, "guide-save-edits").click(); await saved(p);
    await p.reload(); await p.locator(".guide-card").click(); await p.waitForSelector(".sheet figure img");
    ok((await sheetText(p)).includes("1. Nucleus holds the DNA (chromosomes)"), "The fix was lost after reopening");
  },
  "guide: compare shows the photo": async (p) => { await makeGuide(p); await act(p, "guide-photos").click(); await p.waitForSelector(".guide-photo"); },
  "guide: a page that fails can be read again": async (p) => {
    await signIn(p); world.ai.queue.push({ status: 502, json: { error: "This page couldn't be read. Try again." } });
    await upload(p); await act(p, "guide-retry").click(); await saved(p); same(await sheetText(p), expected, "Second try is wrong");
  },
  "guide: failed save says so and can be retried": async (p) => {
    await signIn(p); world.failSaves = true; await upload(p); await p.waitForSelector('[data-action="guide-save"]');
    world.failSaves = false; await act(p, "guide-save").click(); await saved(p);
  },
  "guide: text on the page never runs as code": async (p) => {
    await signIn(p);
    const evil = '<img src=x onerror="window.hacked=1">';
    world.ai.queue.push({ json: { rotate: 0, title: evil, blocks: [{ type: "paragraph", text: evil, marker: "", level: 0, rows: [], box: [] }] } });
    await upload(p); await saved(p); await act(p, "nav-guides").click(); await p.waitForSelector(".guide-card");
    ok(!(await p.evaluate(() => window.hacked)), "Text from a photo ran as code");
  },
  "guide: printing shows only the guide": async (p) => {
    await makeGuide(p); await p.emulateMedia({ media: "print" });
    ok(!(await p.locator(".topbar").isVisible()) && !(await p.locator(".guide-bar").isVisible()), "Menus would be printed");
    ok(await p.locator(".sheet").isVisible(), "The guide wouldn't be printed");
  },
  "guide: delete removes it and its files": async (p) => {
    await makeGuide(p); ok(world.files.size > 0, "nothing was stored"); p.on("dialog", (d) => d.accept());
    await act(p, "guide-delete").click(); await p.waitForSelector(".guides-home");
    await p.waitForFunction(() => !document.querySelector(".guide-card")); await p.waitForTimeout(200);
    same([world.db.guides.length, world.files.size], [0, 0], "Something was left behind");
  },
  "classes: search finds APUSH by its nickname": async (p) => {
    await signIn(p); await act(p, "nav-browse").click(); await p.fill("#class-search", "apush");
    same(await p.locator(".class-row .class-name").allTextContents(), ["AP United States History"], "Wrong results");
  },
  "tests: study mode to a score": async (p) => {
    await signIn(p); await openTest(p); await act(p, "start-study").click();
    for (const pick of [1, 2]) { await p.locator(".choice").nth(pick).click(); await act(p, "quiz-check").click(); await p.waitForSelector(".feedback"); await act(p, "quiz-next").click(); }
    await p.fill("#short-answer-input", "the cell membrane"); await act(p, "quiz-check").click(); await act(p, "quiz-submit").click();
    await p.waitForSelector(".score-card"); await p.waitForTimeout(1100);
    same(await p.textContent("[data-countup]"), "2/3", "Wrong score");
  },
  "tests: timed mode hides answers": async (p) => {
    await signIn(p); await openTest(p); await act(p, "start-test-mode").click(); await p.waitForSelector("#quiz-timer");
    await p.locator(".choice").first().click(); same(await p.locator(".choice.correct").count(), 0, "The answer is showing");
  },
  "tests: flashcards": async (p) => {
    await signIn(p); await openTest(p); await act(p, "start-flashcards").click(); await act(p, "flip-card").click();
    await p.waitForSelector(".flashcard.flipped"); await act(p, "flash-know").click(); ok(/2/.test(await p.textContent(".flash-stats")), "Didn't move to the next card");
  },
  "tests: switching apps and back keeps your place": async (p) => {
    await signIn(p); await openTest(p); await act(p, "start-study").click(); await p.locator(".choice").nth(1).click();
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))); await p.waitForTimeout(1200);
    ok(await p.locator(".choice.selected").count() === 1, "Coming back to PrepBank threw the student out of their test");
  },
  "guide: switching apps and back keeps your guide open": async (p) => {
    await makeGuide(p); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))); await p.waitForTimeout(1200);
    ok(await p.locator(".sheet").count() === 1, "Coming back to PrepBank closed the guide");
  },
  "settings: dark mode sticks": async (p) => {
    await signIn(p); await act(p, "nav-settings").click(); await p.click('[data-theme="dark"][data-action]'); await p.waitForTimeout(150); await p.reload(); await p.waitForSelector(".topbar");
    same(await p.evaluate(() => document.documentElement.dataset.theme), "dark", "Went back to light");
  },
  "pack: practice questions to a score": async (p) => {
    await makeGuide(p); await p.click('[data-tab="practice"]'); await act(p, "pack-make").click(); await act(p, "pack-start").click();
    await p.locator(".choice").nth(1).click(); await act(p, "pack-next").click(); await act(p, "pack-reveal").click(); await p.click('[data-action="pack-mark"][data-right="1"]');
    ok(/2 of 2/.test(await p.textContent(".pack-result h2")), "Wrong score");
  },
  "AI limit: the message reaches the student": async (p) => {
    await signIn(p); world.ai.queue.push({ status: 429, json: { error: "PrepBank's free AI is used up for today." } }); await upload(p);
    await p.getByText("used up for today").first().waitFor();
  },
  "keyboard: a whole test without a mouse": async (p) => {
    await signIn(p); await openClass(p, "AP Biology");
    const press = async (sel) => { await tabTo(p, sel); await p.keyboard.press("Enter"); };
    await p.locator(".test-row").waitFor(); await press("button.tr-title"); await press('[data-action="start-study"]');
    await press('.choice[data-index="1"], .choice:nth-of-type(2)'); await press('[data-action="quiz-check"]'); await p.waitForSelector(".feedback");
    const spot = await p.evaluate(() => !!document.activeElement.closest("main"));
    ok(spot, "Checking an answer sent the keyboard back to the top of the page"); await press('[data-action="quiz-next"]');
    ok(await p.evaluate(() => !!document.activeElement.closest("main")), "The next question didn't take the keyboard with it");
  },
  "keyboard: a button keeps focus after it redraws the page": async (p) => {
    await signIn(p); await act(p, "nav-settings").click(); await p.focus('[data-action="set-theme"][data-theme="dark"]'); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
    same(await p.evaluate(() => document.activeElement.dataset.theme), "dark", "Focus was lost");
  },
  "keyboard: space presses the focused button, not the flashcard": async (p) => {
    await signIn(p); await openTest(p); await act(p, "start-flashcards").click(); await act(p, "close-flashcards").focus(); await p.keyboard.press("Space");
    await p.waitForFunction(() => !document.querySelector(".flashcard"));
  },
  "keyboard: skip link goes past the menu": async (p) => {
    await signIn(p); await p.focus(".skip"); await p.keyboard.press("Enter"); await p.keyboard.press("Tab");
    ok(await p.evaluate(() => !!document.activeElement.closest("main")), "Still in the menu");
  },
  "security: a script slipped into the page can't run": async (p) => {
    await signIn(p);
    await p.evaluate(() => { const s = document.createElement("script"); s.textContent = "window.hacked=1"; document.body.append(s); }).catch(() => {});
    ok(!(await p.evaluate(() => window.hacked)), "An injected script ran"); p.expectBlocked = true;
  },
  "terms page follows the student's theme": async (p) => {
    await signIn(p); await act(p, "nav-settings").click(); await p.click('[data-theme="dark"][data-action]'); await p.waitForFunction(() => document.documentElement.dataset.theme === "dark"); await p.waitForTimeout(400); await p.goto(server.url + "/terms.html");
    same(await p.evaluate(() => document.documentElement.dataset.theme), "dark", "The terms page ignored dark mode");
  },
  "sign out": async (p) => { await signIn(p); await act(p, "nav-settings").click(); await act(p, "signout").click(); await p.waitForSelector("#auth-form"); },
};

const results = [];
for (const [screen, options] of Object.entries(SCREENS)) for (const [name, check] of Object.entries(CHECKS)) {
  const title = `${screen} / ${name}`;
  if (!words.every((w) => title.toLowerCase().includes(w))) continue;
  server.reset();
  const context = await browser.newContext(options), p = await context.newPage(), noise = [];
  p.setDefaultTimeout(12000);
  p.on("console", (m) => { if (/Content Security Policy/i.test(m.text()) && !/hacked/.test(m.text())) noise.push("Blocked by the security headers: " + m.text()); });
  p.on("pageerror", (e) => noise.push("Page error: " + e.message));
  const started = Date.now(); let error = null;
  try { await check(p); if (noise.length && !p.expectBlocked) throw new Error(noise.join("\n")); } catch (e) { error = e.message.split("\n").slice(0, 8).join("\n"); }
  const shot = title.replace(/[^a-z0-9]+/gi, "-") + ".png";
  await p.screenshot({ path: OUT + shot, fullPage: true }).catch(() => {});
  results.push({ title, error, ms: Date.now() - started, shot });
  console.log(`${error ? "FAIL" : "ok  "} ${title}${error ? "\n      " + error : ""}`);
  await context.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.error);
await writeFile(OUT + "report.json", JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length} of ${results.length} passed${failed.length ? `. ${failed.length} failed, screenshots in tests/out/checks/` : ""}`);
process.exit(failed.length || !results.length ? 1 : 0);
