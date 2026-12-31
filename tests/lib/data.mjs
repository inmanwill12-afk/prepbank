// Pretend students, classes and tests, plus a sample study guide with a known answer.

export const STUDENT = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com", password: "test-password" };
const id = (n) => `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;

export function seed() {
  const classes = [
    ["AP Biology", "Science", "AP"], ["Chemistry Honors", "Science", "Honors"], ["AP United States History", "Social Studies", "AP"],
    ["Pre-Calculus Honors", "Math", "Honors"], ["Health", "Health", "On-Level"],
  ].map(([name, subject, level], i) => ({ id: id(i + 1), name, subject, level, has_tag: false, sort_order: i, created_at: "2026-09-01T00:00:00Z" }));
  const questions = [
    { type: "mc", prompt: "Which organelle makes most of a cell's ATP?", choices: ["Nucleus", "Mitochondrion", "Ribosome", "Vacuole"], correctIndex: 1, explanation: "Mitochondria carry out cellular respiration." },
    { type: "mc", prompt: "Where are proteins built?", choices: ["Ribosomes", "Cell wall", "Lysosomes", "Centrioles"], correctIndex: 0, explanation: "Ribosomes link amino acids into proteins." },
    { type: "short", prompt: "What structure controls what enters and leaves the cell?", answer: "cell membrane" },
  ];
  const flashcards = [{ term: "Nucleus", definition: "Holds the cell's DNA" }, { term: "Ribosome", definition: "Builds proteins" }, { term: "Vacuole", definition: "Stores water and nutrients" }];
  return {
    users: [{ ...STUDENT }],
    profiles: [{ id: STUDENT.id, display_name: "Sam Student", is_admin: false, theme: "system", accent: "scots" }],
    subscriptions: [], pins: [], attempts: [], guides: [], classes,
    tests: [{ id: id(100), class_id: classes[0].id, title: "Unit 2 Cell Structure", created_by: STUDENT.id, is_free: true, is_official: true, unit: 2, question_count: 3, questions, flashcards, created_at: "2026-10-01T00:00:00Z", reviewed_at: "2026-10-01T00:00:00Z" }],
    stats: [{ points: 40, plays: 3, tests_published: 1, rank: 1 }],
    leaderboard: [{ rank: 1, user_id: STUDENT.id, display_name: "Sam Student", points: 40, plays: 3, tests_published: 1 }],
  };
}

// ---- Sample study guide ----
export const GUIDE = {
  title: "Unit 2: Cell Structure",
  blocks: [
    ["title", "Unit 2: Cell Structure"],
    ["paragraph", "Know the job of **every organelle** below. The quiz is Friday."],
    ["heading", "Organelles"],
    ["item", "Nucleus holds the DNA", "1."],
    ["item", "Mitochondria make ATP", "2."],
    ["item", "Ribosomes build proteins", "3."],
    ["item", "Cell membrane controls what gets in & out", "4."],
    ["picture", "Diagram of an animal cell with labels"],
    ["heading", "Fill in the blank"],
    ["paragraph", "Plant cells have a _____ but animal cells don't."],
  ],
};
// What the AI sends back for that page's study pack. Numbers like "0-3" point at page 0, line 3.
export const PACK = {
  sheet: { units: [{ name: "Cell structure", ideas: ["Each organelle has one main job."], formulas: [{ rule: "Surface area ÷ volume", example: "6 ÷ 1 = 6" }] }], missing: ["No answer key was found."] },
  questions: [
    { number: "1", unit: 0, kind: "choice", prompt: [{ block: "0-1", text: "" }], choices: [{ block: "0-3", text: "" }, { block: "0-4", text: "" }], correct: [1], answer: "", why: "Mitochondria make ATP.", note: "" },
    { number: "2", unit: 0, kind: "written", prompt: [{ block: "0-9", text: "" }], choices: [], correct: [], answer: "cell wall", why: "Only plant cells have one.", note: "" },
  ],
};
export const PAPER = { w: 1200, h: 1600 };
export const PICTURE = { x: 230, y: 800, w: 740, h: 430 }; // where the diagram sits on the sample photo

export function pageAnswer(w, h, blocks = GUIDE.blocks) {
  const kx = w / PAPER.w, ky = h / PAPER.h, r = Math.round;
  return {
    rotate: 0, title: GUIDE.title,
    blocks: blocks.map(([type, text, marker = ""]) => ({
      type, text, marker, level: 0, rows: [],
      box: type === "picture" ? [r(PICTURE.x * kx), r(PICTURE.y * ky), r((PICTURE.x + PICTURE.w) * kx), r((PICTURE.y + PICTURE.h) * ky)] : [],
    })),
  };
}

const cell = `<svg viewBox="0 0 740 430" width="740" height="430" font-family="Arial" font-size="22">
  <rect x="2" y="2" width="736" height="426" fill="#fffdf4" stroke="#333" stroke-width="3"/>
  <ellipse cx="370" cy="215" rx="225" ry="165" fill="#ffe3c2" stroke="#d9783a" stroke-width="7"/>
  <circle cx="335" cy="205" r="66" fill="#c9b3f0" stroke="#6b3fc4" stroke-width="5"/><circle cx="345" cy="212" r="22" fill="#6b3fc4"/>
  <g fill="#f3907e" stroke="#b42335" stroke-width="4"><ellipse cx="480" cy="140" rx="46" ry="23" transform="rotate(25 480 140)"/><ellipse cx="455" cy="295" rx="46" ry="23" transform="rotate(-20 455 295)"/></g>
  <g fill="#157a52"><circle cx="250" cy="125" r="7"/><circle cx="275" cy="300" r="7"/><circle cx="235" cy="245" r="7"/><circle cx="390" cy="330" r="7"/><circle cx="545" cy="215" r="7"/></g>
  <g stroke="#333" stroke-width="2.5"><path d="M130 95 300 170M610 80 510 125M125 340 262 303M625 345 562 303"/></g>
  <text x="38" y="88">Nucleus</text><text x="572" y="68">Mitochondrion</text><text x="32" y="368">Ribosome</text><text x="590" y="372">Membrane</text></svg>`;

export const paperHtml = `<!doctype html><style>
  *{box-sizing:border-box;margin:0} body{width:${PAPER.w}px;height:${PAPER.h}px;background:linear-gradient(120deg,#8a6242,#6f4a2f);font:31px/1.45 Georgia,"Liberation Serif",serif;color:#1c1c1c}
  .p{position:absolute;inset:45px 60px;background:linear-gradient(105deg,#fdfcf7,#f1eee4 60%,#e4dfd1);box-shadow:0 12px 40px #0008;padding:75px 95px}
  h1{font-size:54px;margin-bottom:22px} h2{font-size:38px;margin:26px 0 8px} .pic{position:absolute;left:${PICTURE.x - 60}px;top:${PICTURE.y - 45}px} .end{position:absolute;top:1205px}
</style><div class="p"><h1>Unit 2: Cell Structure</h1><p>Know the job of <b>every organelle</b> below. The quiz is Friday.</p><h2>Organelles</h2>
<p>1. Nucleus holds the DNA</p><p>2. Mitochondria make ATP</p><p>3. Ribosomes build proteins</p><p>4. Cell membrane controls what gets in &amp; out</p>
<div class="pic">${cell}</div><div class="end"><h2>Fill in the blank</h2><p>Plant cells have a _____ but animal cells don't.</p></div></div>`;

export async function samplePhoto(browser, { turned = false } = {}) {
  const [w, h] = turned ? [PAPER.h, PAPER.w] : [PAPER.w, PAPER.h];
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(paperHtml);
  // Turned a quarter counterclockwise, so the site has to turn it 90 degrees clockwise
  if (turned) await page.evaluate(([W]) => { document.documentElement.style.cssText = "overflow:hidden"; document.body.style.cssText = `position:absolute;transform-origin:0 0;transform:translate(0,${W}px) rotate(-90deg)`; }, [PAPER.w]);
  const photo = await page.screenshot({ type: "jpeg", quality: 90 });
  await page.close();
  return photo;
}

export async function samplePdf(browser) {
  const page = await browser.newPage();
  await page.setContent(`<style>@page{margin:0}body{margin:0}img{display:block;width:900px;height:1200px;break-after:page}</style>` + `<img src="data:image/jpeg;base64,${(await samplePhoto(browser)).toString("base64")}">`.repeat(2));
  const pdf = await page.pdf({ width: "900px", height: "1200px", printBackground: true });
  await page.close();
  return pdf;
}
