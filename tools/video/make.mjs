// Makes a finished vertical video (1080x1920) from a short script file.
//   node tools/video/make.mjs stop-retyping                    writes tools/video/out/stop-retyping.mp4
//   node tools/video/make.mjs stop-retyping --voice me.m4a     adds a recording of your voice
//   node tools/video/make.mjs stop-retyping --check            only checks the script against the rules
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { once } from "node:events";
const HERE = new URL("./", import.meta.url), at = (p) => new URL(p, HERE).pathname;
const [name, ...flags] = process.argv.slice(2);
if (!name || !/^[\w-]+$/.test(name)) { console.error("Which script? For example: node tools/video/make.mjs stop-retyping"); process.exit(1); }
const voice = flags.includes("--voice") ? flags[flags.indexOf("--voice") + 1] : null;
const script = JSON.parse(await readFile(at(`scripts/${name}.json`), "utf8"));

// The rules in docs/video-rules.md that a computer can check
const total = script.scenes.reduce((n, s) => n + s.seconds, 0), broken = [];
script.scenes.forEach((s, i) => {
  if (s.seconds > 3) broken.push(`Scene ${i + 1} lasts ${s.seconds}s. Something has to change every 3 seconds.`);
  const pace = (s.say || "").split(" ").length / s.seconds;
  if (pace > 3.6) broken.push(`Scene ${i + 1} has ${pace.toFixed(1)} words a second. Keep it under 3.6 so people can read it.`);
});
if (!script.title || script.title.split(" ").length > 8) broken.push("The hook at the top needs 1 to 8 words.");
if (total > 60) broken.push(`It runs ${total.toFixed(0)}s. Keep it under 60.`);
if (broken.length) { console.error(broken.join("\n")); process.exit(1); }
console.log(`Script is fine: ${script.scenes.length} scenes, ${total.toFixed(1)} seconds`);
if (flags.includes("--check")) process.exit(0);

const { chromium } = createRequire(new URL("../../tests/package.json", HERE))("playwright");
const { capture } = await import("./capture.mjs");
const browser = await chromium.launch(), shots = at("out/shots");
await mkdir(at("out"), { recursive: true }); await capture(browser, shots);
const data = async (f, type) => `data:${type};base64,${(await readFile(f)).toString("base64")}`;
const images = {};
for (const image of new Set(script.scenes.map((s) => s.image).filter(Boolean))) {
  images[image] = await data(`${shots}/${image}.png`, "image/png").catch(() => data(`${shots}/${image}.jpg`, "image/jpeg"));
}
const font = await data(at("../../tests/node_modules/@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2"), "font/woff2");
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
page.on("pageerror", (e) => { console.error(e); process.exit(1); });
await page.setContent((await readFile(at("stage.html"), "utf8")).replace("FONT", font));
const length = await page.evaluate(([s, i]) => setup(s, i), [script, images]);

const FPS = 30, frames = Math.round(length * FPS), out = at(`out/${name}.mp4`);
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  ...(voice ? ["-i", voice] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]),
  "-map", "0:v", "-map", "1:a", ...(voice ? ["-af", "loudnorm=I=-14:TP=-1.5,apad"] : []), "-t", String(length),
  "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
for (let f = 0; f < frames; f++) {
  await page.evaluate((t) => frame(t), f / FPS);
  if (!ff.stdin.write(await page.screenshot({ type: "jpeg", quality: 92 }))) await once(ff.stdin, "drain");
}
ff.stdin.end();
const [code] = await once(ff, "close"); await browser.close();
if (code) process.exit(code);
console.log(`Made ${out}`);
