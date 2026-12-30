// The study pack for one guide: a practice test made from the packet's own questions, key ideas,
// formulas, and a note of what's missing. The AI never retypes a question. It answers with the
// numbers of the lines it used, and the words, tables and pictures shown here come from the guide.

window.createPack = function (deps) {
  "use strict";
  const { sb, render, esc, icon, aiFetch, rich, blockHtml, guideNow } = deps;

  const PAGES_PER_CALL = 3; // small enough that each answer is back well inside the server's 5 minutes
  const MAX_QUESTIONS = 45; // PrepBank's limit for one test; longer packets become several tests
  const ui = { tab: "copy", quiz: null };

  // Line numbers count only pages that were read, because those are the ones that get saved
  const readPages = (guide) => guide.pages.filter((p) => p.status === "done");
  const blockAt = (guide, ref) => {
    const [p, b] = String(ref).split("-").map(Number);
    const page = readPages(guide)[p];
    return (page && page.blocks[b]) || null;
  };
  // A line can be used whole, or just the part that belongs to this question. If that part isn't
  // really in the line (the student edited it, or the AI slipped), the whole line is shown.
  const wordsAt = (guide, part) => {
    const block = blockAt(guide, part.block);
    if (!block) return "";
    return part.text && String(block.text).includes(part.text) ? part.text : String(block.text || "");
  };

  // ---- Making the pack --------------------------------------------------
  async function picturesFor(guide, from, to) {
    const out = [];
    for (const [p, page] of readPages(guide).entries()) {
      if (p < from || p > to) continue;
      for (const [b, block] of page.blocks.entries()) {
        if (block.type !== "picture" || out.length >= 20) continue;
        const blob = block.blob || (block.src ? await fetch(block.src).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : null);
        if (!blob) continue;
        const bmp = await createImageBitmap(blob);
        const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        out.push({ block: `${p}-${b}`, image: c.toDataURL("image/jpeg", 0.8).split(",")[1] });
      }
    }
    return out;
  }

  async function ask(payload) {
    const resp = await aiFetch(payload);
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(json.error || "The study pack couldn't be made. Try again.");
    return json;
  }

  const lines = (guide) => readPages(guide).map((p) => p.blocks.map(({ type, text, marker, rows }) => ({ type, text, marker, rows })));

  async function make(guide) {
    if (guide.packBusy) return;
    guide.packBusy = true; guide.packError = null; show(guide);
    try {
      const pages = lines(guide), last = pages.length - 1;
      if (!guide.pack) {
        const sheet = await ask({ action: "sheet", pages, pictures: await picturesFor(guide, 0, last) });
        guide.pack = { units: sheet.units, missing: sheet.missing, parts: Array(Math.ceil(pages.length / PAGES_PER_CALL)).fill(null) };
        show(guide);
      }
      const units = guide.pack.units.map((u) => u.name);
      const failed = [];
      await Promise.all(guide.pack.parts.map(async (part, i) => {
        if (part) return;
        const from = i * PAGES_PER_CALL, to = Math.min(last, from + PAGES_PER_CALL - 1);
        try {
          const { questions } = await ask({ action: "questions", pages, units, from, to, pictures: await picturesFor(guide, from, to) });
          guide.pack.parts[i] = questions;
        } catch (e) { failed.push(e.message); }
      }));
      if (failed.length) guide.packError = failed[0];
    } catch (e) { guide.packError = e.message; }
    guide.packBusy = false;
    if (guide.pack) await store(guide);
    show(guide);
  }

  async function store(guide) {
    guide.packUnsaved = false;
    // An unsaved guide has no row yet; its own save includes the pack
    if (!guide.saved) return;
    const { data, error } = await sb.from("guides").update({ pack: guide.pack }).eq("id", guide.id).select("id");
    guide.packUnsaved = !!error || !data || !data.length;
  }

  function show(guide) { if (guideNow() === guide) render(); }

  // ---- Practice ---------------------------------------------------------
  const allQuestions = (guide) => guide.pack.parts.flatMap((p) => p || []);
  const unitName = (guide, q) => (guide.pack.units[q.unit] || { name: "Other questions" }).name;

  function start(questions) {
    ui.quiz = { questions, index: 0, marks: {}, picked: {}, shown: {}, over: false };
    render(); window.scrollTo(0, 0);
  }

  function questionHtml(guide, q) {
    return q.prompt.map((part) => {
      const block = blockAt(guide, part.block);
      if (!block) return "";
      return block.type === "picture" || block.type === "table" ? blockHtml(block, 0, 0) : `<p>${rich(wordsAt(guide, part))}</p>`;
    }).join("");
  }

  function answerHtml(guide, q) {
    const letters = q.correct.map((i) => "ABCDEFGHIJ"[i]).join(" or ");
    return `${q.kind === "choice" ? `<p><strong>${letters}</strong></p>` : `<p class="pack-lines"><strong>${rich(q.answer)}</strong></p>`}
      ${q.why ? `<p class="pack-lines">${rich(q.why)}</p>` : ""}
      ${q.note ? `<p class="pack-flag">${rich(q.note)}</p>` : ""}`;
  }

  function quizView(guide) {
    const z = ui.quiz, q = z.questions[z.index], done = !!z.shown[z.index], last = z.index === z.questions.length - 1;
    if (z.over) return resultView(guide);
    const picked = z.picked[z.index], right = z.marks[z.index];
    const choices = q.kind === "choice" ? `<div class="choices">${q.choices.map((c, i) => {
      const cls = !done ? "" : q.correct.includes(i) ? " correct" : picked === i ? " incorrect" : "";
      return `<button class="choice${cls}" data-action="pack-pick" data-i="${i}" ${done ? "disabled" : ""}><span class="choice-letter">${"ABCDEFGHIJ"[i]}</span><span class="choice-text">${rich(wordsAt(guide, c))}</span></button>`;
    }).join("")}</div>` : "";
    return `<div class="pack-quiz">
      <div class="quiz-top"><button class="btn" data-action="pack-exit">Stop</button>
        <span class="meta">${z.index + 1} of ${z.questions.length}, ${esc(unitName(guide, q))}</span><span></span></div>
      <div class="card question-card">
        <div class="pack-prompt">${q.number ? `<p class="pack-number">Question ${esc(q.number)}</p>` : ""}${questionHtml(guide, q)}</div>
        ${choices}
        ${done ? `<div class="feedback ${q.kind === "choice" ? (right ? "good" : "bad") : "neutral"}" role="status">${q.kind === "choice" ? `<strong>${right ? "Correct" : "Not quite"}</strong>` : ""}${answerHtml(guide, q)}</div>` : ""}
      </div>
      <div class="quiz-nav">
        <button class="btn" data-action="pack-back" ${z.index === 0 ? "disabled" : ""}>Back</button>
        ${q.kind === "written" && !done ? `<button class="btn primary" data-action="pack-reveal">Show answer</button>` : ""}
        ${q.kind === "written" && done && right === undefined ? `<span class="pack-self"><button class="btn" data-action="pack-mark" data-right="0">I missed it</button><button class="btn primary" data-action="pack-mark" data-right="1">I got it</button></span>` : ""}
        ${right !== undefined ? `<button class="btn primary" data-action="pack-next">${last ? "See my score" : "Next question"}</button>` : q.kind === "choice" || !done ? `<button class="btn" data-action="pack-next">Skip</button>` : ""}
      </div></div>`;
  }

  function resultView(guide) {
    const z = ui.quiz, got = z.questions.filter((_, i) => z.marks[i]).length;
    const missed = z.questions.filter((_, i) => !z.marks[i]);
    const byUnit = new Map();
    z.questions.forEach((q, i) => { const u = byUnit.get(q.unit) || { got: 0, of: 0, name: unitName(guide, q) }; u.of++; if (z.marks[i]) u.got++; byUnit.set(q.unit, u); });
    return `<div class="pack-quiz"><div class="card pack-result">
      <h2>You got ${got} of ${z.questions.length}</h2>
      <ul class="pack-units">${[...byUnit.values()].map((u) => `<li><span>${esc(u.name)}</span><strong>${u.got} of ${u.of}</strong><meter min="0" max="${u.of}" value="${u.got}" aria-label="${esc(u.name)}"></meter></li>`).join("")}</ul>
      <div class="pack-self">${missed.length ? `<button class="btn primary" data-action="pack-missed">Retry the ones I missed</button>` : ""}
      <button class="btn" data-action="pack-exit">Back to practice tests</button></div></div></div>`;
  }

  // ---- Screens ----------------------------------------------------------
  function offer(guide, what) {
    if (guide.packBusy) return `<div class="card guide-wait" role="status"><span class="spinner"></span><p>${guide.pack ? "Finding the questions and working out the answers" : "Reading your guide"}. A long packet can take a few minutes, and this page has to stay open.</p></div>`;
    return `<div class="card pack-offer"><h2>${what}</h2>
      <p>PrepBank finds the questions already in your packet and keeps their exact words and order. It adds the answers, a short why for each one, the big ideas for each unit and any formulas.</p>
      <p>Fix any copying mistakes first, because the test uses this copy.</p>
      ${guide.packError ? `<div class="error-box">${esc(guide.packError)}</div>` : ""}
      <button class="btn primary lg" data-action="pack-make">Make my study pack</button></div>`;
  }

  function practiceView(guide) {
    if (ui.quiz) return quizView(guide);
    if (!guide.pack) return offer(guide, "Practice with your own packet");
    const all = allQuestions(guide), sets = [];
    for (let i = 0; i < all.length; i += MAX_QUESTIONS) sets.push(all.slice(i, i + MAX_QUESTIONS));
    const flagged = all.filter((q) => q.note).length;
    const failed = guide.pack.parts.some((p) => !p);
    return `${guide.packBusy ? offer(guide, "") : ""}
      ${failed && !guide.packBusy ? `<div class="error-box">Some pages didn't make it into the test. ${esc(guide.packError || "")} <button class="btn small" data-action="pack-make">Try those pages again</button></div>` : ""}
      ${guide.packUnsaved ? `<div class="error-box">This study pack isn't saved yet. <button class="btn small" data-action="pack-store">Save again</button></div>` : ""}
      ${sets.length ? `<div class="card pack-offer"><h2>${all.length} ${all.length === 1 ? "question" : "questions"} from your packet</h2>
        <p>PrepBank's AI worked out the answers, so check with your teacher if one looks off.${flagged ? ` ${flagged} ${flagged === 1 ? "has" : "have"} a note about the answer.` : ""}</p>
        <div class="pack-self">${sets.map((s, i) => `<button class="btn primary" data-action="pack-start" data-i="${i}">${sets.length === 1 ? "Start practicing" : `Part ${i + 1}, ${s.length} questions`}</button>`).join("")}</div></div>`
        : guide.packBusy || failed ? "" : `<div class="card pack-offer"><h2>No questions in this guide</h2><p>These pages are notes, not questions. The key ideas are ready to study.</p></div>`}
      ${missingHtml(guide)}`;
  }

  function missingHtml(guide) {
    const unclear = readPages(guide).reduce((n, p) => n + p.blocks.reduce((m, b) => m + (`${b.text || ""} ${JSON.stringify(b.rows || [])}`.match(/\[unclear\]/g) || []).length, 0), 0);
    const notes = [...guide.pack.missing];
    if (unclear) notes.push(`${unclear} ${unclear === 1 ? "spot was" : "spots were"} too blurry to read. Look for [unclear] in the copy.`);
    return notes.length ? `<div class="card pack-offer"><h2>What's missing</h2><ul>${notes.map((n) => `<li>${rich(n)}</li>`).join("")}</ul></div>` : "";
  }

  function ideasView(guide) {
    if (!guide.pack) return offer(guide, "Key ideas and formulas");
    return guide.pack.units.map((u) => `<article class="sheet pack-sheet"><h2>${esc(u.name)}</h2>
      <ul>${u.ideas.map((t) => `<li>${rich(t)}</li>`).join("")}</ul>
      ${u.formulas.length ? `<h3>Formulas and rules</h3>${u.formulas.map((f) => `<div class="pack-formula"><p>${rich(f.rule)}</p>${f.example ? `<p class="pack-lines">${rich(f.example)}</p>` : ""}</div>`).join("")}` : ""}</article>`).join("");
  }

  const TABS = [["copy", "Exact copy"], ["practice", "Practice test"], ["ideas", "Key ideas"]];
  const tabs = () => `<nav class="pack-tabs" aria-label="Study pack">${TABS.map(([id, name]) => `<button data-action="pack-tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ""}>${name}</button>`).join("")}</nav>`;
  const view = (guide) => (ui.tab === "practice" ? practiceView(guide) : ideasView(guide));

  document.addEventListener("click", (e) => {
    const el = e.target.closest('[data-action^="pack-"]');
    const guide = guideNow();
    if (!el || !guide) return;
    const z = ui.quiz;
    const mark = (right) => { z.marks[z.index] = right; };
    switch (el.dataset.action) {
      case "pack-tab": ui.tab = el.dataset.tab; render(); break;
      case "pack-make": make(guide); break;
      case "pack-store": store(guide).then(() => show(guide)); break;
      case "pack-start": { const i = Number(el.dataset.i) * MAX_QUESTIONS; start(allQuestions(guide).slice(i, i + MAX_QUESTIONS)); break; }
      case "pack-missed": start(z.questions.filter((_, i) => !z.marks[i])); break;
      case "pack-exit": ui.quiz = null; render(); break;
      case "pack-pick": { const i = Number(el.dataset.i); z.picked[z.index] = i; z.shown[z.index] = true; mark(z.questions[z.index].correct.includes(i)); render(); break; }
      case "pack-reveal": z.shown[z.index] = true; render(); break;
      case "pack-back": z.index--; render(); break;
      case "pack-mark": mark(el.dataset.right === "1"); // then move on
      // falls through
      case "pack-next":
        if (z.index === z.questions.length - 1) z.over = true; else z.index++;
        render(); window.scrollTo(0, 0); break;
    }
  });

  return { ui, tabs, view, reset() { ui.tab = "copy"; ui.quiz = null; } };
};
