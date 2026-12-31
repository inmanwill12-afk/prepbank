// Takes the screen pictures a video uses, from the stand-in PrepBank (no real student data).
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { startServer } from "../../tests/lib/server.mjs";
import { STUDENT, samplePhoto } from "../../tests/lib/data.mjs";
const { chromium } = createRequire(new URL("../../tests/package.json", import.meta.url))("playwright");

export async function capture(browser, dir) {
  await mkdir(dir, { recursive: true });
  const server = await startServer(), paper = await samplePhoto(browser);
  await writeFile(dir + "/paper.jpg", paper);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce", colorScheme: "light" });
  const p = await context.newPage();
  const shot = async (name) => { await p.waitForTimeout(400); await p.screenshot({ path: `${dir}/${name}.png`, fullPage: true }); };
  await p.goto(server.url);
  await p.fill("#email", STUDENT.email); await p.fill("#password", STUDENT.password); await p.click('#auth-form button[type="submit"]');
  await p.waitForSelector("#guide-files", { state: "attached" }); await p.evaluate(() => document.fonts.ready); await shot("home");
  await p.setInputFiles("#guide-files", { name: "guide.jpg", mimeType: "image/jpeg", buffer: paper });
  await p.waitForFunction(() => document.querySelector(".guide-status")?.textContent === "Saved"); await shot("guide");
  await p.locator(".sheet figure img").evaluate((i) => i.src).then(async (src) => writeFile(dir + "/picture.jpg", Buffer.from(await p.evaluate(async (u) => { const b = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); }, src), "base64")));
  await p.click('[data-action="guide-edit"]'); await shot("edit");
  await context.close(); await server.close();
}
