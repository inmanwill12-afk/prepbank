// PrepBank study guides: photos (or PDFs) in, the same guide back as clean text, word for
// word, with every picture cut out of the photo and put back in its place.
// The AI only copies text and says where the pictures are. The pictures themselves are
// cropped here in the browser from the student's own photo, so they are never redrawn.

window.createGuides = function (deps) {
  "use strict";
  const { sb, state, render, esc, icon, aiFetch, setToast } = deps;

  const MAX_PAGES = 12;
  const g = { list: [], listLoaded: false, listError: false, current: null, showPhotos: false, editing: false };

  // ---- Image sizing -----------------------------------------------------
  // Claude shrinks photos past these limits, which would shift the picture positions it
  // returns. Sending exactly the size it works at keeps the positions correct.
  // https://platform.claude.com/docs/en/build-with-claude/vision-coordinates
  const EDGE = 2576, TOKENS = 4784;
  const fits = (w, h) => Math.ceil(w / 28) * 28 <= EDGE && Math.ceil(h / 28) * 28 <= EDGE && Math.ceil(w / 28) * Math.ceil(h / 28) <= TOKENS;
  function workingSize(w, h) {
    if (fits(w, h)) return [w, h];
    if (h > w) { const [a, b] = workingSize(h, w); return [b, a]; }
    let lo = 1, hi = w;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (fits(mid, Math.max(Math.round((mid * h) / w), 1))) lo = mid; else hi = mid;
    }
    return [lo, Math.max(Math.round((lo * h) / w), 1)];
  }

  function newCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    return [c, ctx];
  }
  function scaled(src, w, h) { const [c, ctx] = newCanvas(w, h); ctx.imageSmoothingQuality = "high"; ctx.drawImage(src, 0, 0, c.width, c.height); return c; }
  function rotated(src, deg) {
    const side = deg % 180 !== 0;
    const [c, ctx] = newCanvas(side ? src.height : src.width, side ? src.width : src.height);
    ctx.translate(c.width / 2, c.height / 2); ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }
  const toBlob = (c, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't process that photo."))), "image/jpeg", q));
  const toBase64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });

  // ---- Files to page images ---------------------------------------------
  async function canvasesFrom(file, room) {
    if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
      if (!window.pdfjsLib) throw new Error("The PDF reader didn't load. Refresh the page and try again.");
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.js";
      // isEvalSupported: false stops a booby-trapped PDF from running code as the student (CVE-2024-4367)
      const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
      const out = [];
      for (let i = 1; i <= Math.min(pdf.numPages, room); i++) {
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 2400 / Math.max(base.width, base.height) });
        const [c, ctx] = newCanvas(viewport.width, viewport.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        out.push(c);
      }
      return { canvases: out, skipped: Math.max(0, pdf.numPages - room) };
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error(`Your browser can't open ${file.name}. Save it as a JPG or PNG, or take a screenshot of it, and try again.`)); img.src = url; });
      const k = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight));
      return { canvases: [scaled(img, img.naturalWidth * k, img.naturalHeight * k)], skipped: 0 };
    } finally { URL.revokeObjectURL(url); }
  }

  // ---- Reading a page ---------------------------------------------------
  async function askAi(canvas) {
    const [w, h] = workingSize(canvas.width, canvas.height);
    const small = scaled(canvas, w, h);
    let blob = await toBlob(small, 0.88);
    if (blob.size > 3000000) blob = await toBlob(small, 0.7); // stay under the server's 4.5 MB request limit
    const resp = await aiFetch({ action: "read", image: await toBase64(blob), width: w, height: h });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(json.error || "This page couldn't be read. Try again.");
    return { json, w, h };
  }

  async function readPage(guide, page) {
    page.status = "reading"; page.error = null; paint(guide);
    try {
      let { json, w, h } = await askAi(page.canvas);
      if (json.rotate) {
        page.canvas = rotated(page.canvas, json.rotate);
        page.photo = URL.createObjectURL(await toBlob(page.canvas, 0.8));
        ({ json, w, h } = await askAi(page.canvas));
      }
      const kx = page.canvas.width / w, ky = page.canvas.height / h;
      const blocks = [];
      for (const b of json.blocks || []) {
        if (b.type !== "picture") { blocks.push(b); continue; }
        const pad = 0.008 * Math.max(w, h);
        const x1 = Math.max(0, b.box[0] - pad), y1 = Math.max(0, b.box[1] - pad);
        const x2 = Math.min(w, b.box[2] + pad), y2 = Math.min(h, b.box[3] + pad);
        if (x2 - x1 < 12 || y2 - y1 < 12) continue;
        const [c, ctx] = newCanvas((x2 - x1) * kx, (y2 - y1) * ky);
        ctx.drawImage(page.canvas, x1 * kx, y1 * ky, (x2 - x1) * kx, (y2 - y1) * ky, 0, 0, c.width, c.height);
        const blob = await toBlob(c, 0.88);
        blocks.push({ type: "picture", text: b.text, share: Math.min(1, (x2 - x1) / w), blob, src: URL.createObjectURL(blob) });
      }
      page.blocks = blocks;
      if (!guide.title && json.title) guide.title = json.title.slice(0, 120);
      page.status = blocks.length ? "done" : "error";
      if (!blocks.length) page.error = "No text or pictures were found on this page. Try a sharper photo with more light.";
    } catch (e) {
      page.status = "error"; page.error = e.message || "This page couldn't be read. Try again.";
    }
    paint(guide);
  }

  async function addFiles(files) {
    if (!files.length) return;
    const guide = { id: crypto.randomUUID(), title: "", pages: [], saved: false, saving: false, opening: true };
    g.current = guide; g.editing = false; g.showPhotos = false; pack.reset();
    state.view = "guide"; render();
    const problems = [];
    for (const file of files) {
      const room = MAX_PAGES - guide.pages.length;
      if (room <= 0) { problems.push(`A guide holds up to ${MAX_PAGES} pages, so the rest were left out.`); break; }
      try {
        const { canvases, skipped } = await canvasesFrom(file, room);
        for (const canvas of canvases) guide.pages.push({ canvas, status: "waiting", blocks: [], photo: URL.createObjectURL(await toBlob(canvas, 0.8)) });
        if (skipped) problems.push(`A guide holds up to ${MAX_PAGES} pages, so ${skipped} were left out.`);
      } catch (e) { problems.push(e.message); }
      paint(guide);
    }
    guide.opening = false;
    guide.problem = [...new Set(problems)].join(" ") || null;
    paint(guide);
    const queue = guide.pages.slice();
    await Promise.all([0, 1, 2].map(async () => { while (queue.length) await readPage(guide, queue.shift()); }));
    if (!guide.title) guide.title = "Study guide";
    await save(guide);
  }

  // ---- Saving -----------------------------------------------------------
  // Files live in a private bucket under the student's own folder; only they can open them.
  async function save(guide) {
    if (guide.saving || guide.deleted || !guide.pages.some((p) => p.status === "done")) { paint(guide); return; }
    guide.saving = true; guide.saveError = null; paint(guide);
    try {
      const dir = `${state.session.user.id}/${guide.id}`;
      const put = async (path, blob) => {
        const { error } = await sb.storage.from("guides").upload(path, blob, { contentType: "image/jpeg", upsert: true });
        if (error) throw error;
        return path;
      };
      const pages = [];
      for (const [i, p] of guide.pages.entries()) {
        if (p.status !== "done") continue;
        if (!p.photoPath) {
          const k = Math.min(1, 1500 / Math.max(p.canvas.width, p.canvas.height));
          p.photoPath = await put(`${dir}/page-${i}.jpg`, await toBlob(scaled(p.canvas, p.canvas.width * k, p.canvas.height * k), 0.72));
        }
        for (const [j, b] of p.blocks.entries()) if (b.blob && !b.path) b.path = await put(`${dir}/page-${i}-picture-${j}.jpg`, b.blob);
        pages.push({ photo: p.photoPath, blocks: p.blocks.map(({ blob, src, ...rest }) => rest) });
      }
      const { error } = await sb.from("guides").upsert({ id: guide.id, user_id: state.session.user.id, title: guide.title, page_count: pages.length, pages, pack: guide.pack || null });
      if (error) throw error;
      guide.saved = true;
    } catch (e) {
      console.error(e);
      guide.saveError = "This guide isn't saved yet. Print it or try saving again before you leave this page.";
    }
    guide.saving = false; paint(guide);
  }

  async function loadList() {
    const { data, error } = await sb.from("guides").select("id, title, page_count, created_at").order("created_at", { ascending: false });
    g.list = data || []; g.listLoaded = true; g.listError = !!error;
    if (state.view === "guides") render();
  }

  async function open(id) {
    g.current = { id, title: "", pages: [], opening: true, saved: true }; g.editing = false; g.showPhotos = false; pack.reset();
    state.view = "guide"; render();
    const guide = g.current;
    const { data, error } = await sb.from("guides").select("id, title, pages, pack").eq("id", id).maybeSingle();
    if (error || !data) { setToast("That guide couldn't be opened. Try again."); state.view = "guides"; render(); return; }
    const paths = data.pages.flatMap((p) => [p.photo, ...p.blocks.map((b) => b.path)]).filter(Boolean);
    const { data: signed } = paths.length ? await sb.storage.from("guides").createSignedUrls(paths, 21600) : { data: [] };
    const url = Object.fromEntries((signed || []).map((s) => [s.path, s.signedUrl]));
    guide.title = data.title; guide.pack = data.pack || null; guide.opening = false;
    guide.pages = data.pages.map((p) => ({ status: "done", photoPath: p.photo, photo: url[p.photo], blocks: p.blocks.map((b) => (b.path ? { ...b, src: url[b.path] } : b)) }));
    paint(guide);
  }

  async function remove() {
    const guide = g.current;
    if (!guide || !confirm("Delete this study guide and its photos? This can't be undone.")) return;
    const paths = guide.pages.flatMap((p) => [p.photoPath, ...p.blocks.map((b) => b.path)]).filter(Boolean);
    const { error } = await sb.from("guides").delete().eq("id", guide.id);
    if (error) { setToast("Couldn't delete that guide. Try again."); return; }
    guide.deleted = true;
    if (paths.length) await sb.storage.from("guides").remove(paths);
    setToast("Study guide deleted."); home();
  }

  async function saveEdits() {
    const guide = g.current;
    const title = document.getElementById("guide-title");
    if (title && title.value.trim()) guide.title = title.value.trim().slice(0, 120);
    document.querySelectorAll("[data-edit]").forEach((el) => {
      const [p, b] = el.dataset.edit.split("-").map(Number);
      guide.pages[p].blocks[b].text = typed(el);
    });
    document.querySelectorAll("[data-cell]").forEach((el) => {
      const [p, b, y, x] = el.dataset.cell.split("-").map(Number);
      guide.pages[p].blocks[b].rows[y][x] = typed(el);
    });
    g.editing = false; guide.saved = false;
    // Guides opened from the list have no canvases, only stored files, so just update the row
    if (guide.pages.every((p) => p.photoPath)) {
      guide.saving = true; paint(guide);
      const pages = guide.pages.filter((p) => p.status === "done").map((p) => ({ photo: p.photoPath, blocks: p.blocks.map(({ blob, src, ...rest }) => rest) }));
      const { error } = await sb.from("guides").update({ title: guide.title, pages }).eq("id", guide.id);
      guide.saving = false; guide.saved = !error;
      if (error) guide.saveError = "Your changes aren't saved yet. Try saving again.";
      paint(guide);
    } else save(guide);
  }

  // ---- Screens ----------------------------------------------------------
  function paint(guide) { if (state.view === "guide" && g.current === guide && !g.editing) render(); }
  function home() { state.view = "guides"; g.current = null; render(); loadList(); }

  // **bold** is the only formatting the AI may use; everything else is shown as typed
  const rich = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[unclear\]/g, '<mark title="PrepBank couldn\'t read this part">[unclear]</mark>');

  // Editing shows bold as bold. On save the box is read back as text, so pasted styling is dropped.
  const editBox = (kind, key, label, t) => `<div class="edit-box" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${label}" data-${kind}="${key}">${esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</div>`;
  function typed(box) {
    const read = (node, bold) => [...node.childNodes].map((n) => {
      if (n.nodeType === 3) return n.data;
      if (n.nodeType !== 1 || n.matches("script, style")) return "";
      if (n.tagName === "BR") return n.nextSibling ? "\n" : ""; // browsers leave a spare <br> at the end
      const strong = !bold && (/^(B|STRONG)$/.test(n.tagName) || Number(n.style.fontWeight) >= 600 || n.style.fontWeight === "bold");
      let t = read(n, bold || strong);
      if (strong) t = t.split("\n").map((line) => line.replace(/^(\s*)(.*?)(\s*)$/, (_, a, m, z) => (m ? `${a}**${m}**${z}` : a + z))).join("\n");
      return /^(DIV|P|LI)$/.test(n.tagName) && n.previousSibling ? "\n" + t : t;
    }).join("");
    return read(box, false).replace(/\u00a0/g, " ");
  }

  function blockHtml(b, p, i) {
    if (b.type === "picture") return b.src
      ? `<figure style="width:${Math.max(30, Math.round((b.share || 1) * 100))}%"><img src="${esc(b.src)}" alt="${esc(b.text || "Picture from the study guide")}" /></figure>`
      : `<p class="help">This picture couldn't be loaded.</p>`;
    if (b.type === "table") return `<div class="guide-table"><table>${(b.rows || []).map((r, y) => `<tr>${r.map((c, x) => `<td>${g.editing ? `${editBox("cell", `${p}-${i}-${y}-${x}`, "Table cell", c)}` : rich(c)}</td>`).join("")}</tr>`).join("")}</table></div>`;
    if (g.editing) return editBox("edit", `${p}-${i}`, "Text", b.text);
    if (b.type === "title") return `<h2>${rich(b.text)}</h2>`;
    if (b.type === "heading") return `<h3>${rich(b.text)}</h3>`;
    if (b.type === "item") return `<div class="guide-item" style="margin-left:${Math.min(4, b.level || 0) * 1.6}rem"><span>${esc(b.marker)}</span><p>${rich(b.text)}</p></div>`;
    return `<p class="${b.type === "handwriting" ? "guide-hand" : ""}">${rich(b.text)}</p>`;
  }

  function pageHtml(p, i, total) {
    const label = total > 1 ? `Page ${i + 1} of ${total}` : "Your page";
    let body;
    if (p.status === "done") body = p.blocks.map((b, j) => blockHtml(b, i, j)).join("");
    else if (p.status === "error") body = `<div class="guide-wait"><p>${esc(p.error)}</p><button class="btn" data-action="guide-retry" data-page="${i}">Read this page again</button></div>`;
    else body = `<div class="guide-wait"><span class="spinner"></span><p>${p.status === "waiting" ? "Waiting for its turn" : "Copying this page word for word"}</p></div>`;
    const photo = g.showPhotos || p.status !== "done";
    return `<section class="guide-page ${photo && p.photo ? "with-photo" : ""}" aria-label="${label}">
      ${photo && p.photo ? `<img class="guide-photo" src="${esc(p.photo)}" alt="Your photo of ${label.toLowerCase()}" />` : ""}
      <article class="sheet">${body}</article></section>`;
  }

  const pack = window.createPack({ sb, render, esc, icon, aiFetch, rich, blockHtml, guideNow: () => (state.view === "guide" ? g.current : null) });

  function guideView() {
    const c = g.current;
    if (!c) return homeView();
    const done = c.pages.filter((p) => p.status === "done").length, busy = c.opening || c.pages.some((p) => ["waiting", "reading"].includes(p.status));
    const copy = pack.ui.tab === "copy" || busy || !done;
    const status = c.opening ? "Opening" : busy ? `${done} of ${c.pages.length} pages ready` : c.saving ? "Saving" : c.saved ? "Saved" : "";
    return `<div class="guide">
      <div class="guide-bar">
        <button class="btn" data-action="nav-guides">${icon("back")}Study guides</button>
        <span class="guide-status" role="status">${status}</span>
        ${!busy && done && copy ? (g.editing
          ? `<button class="btn primary" data-action="guide-save-edits">Save changes</button><button class="btn" data-action="guide-cancel-edits">Cancel</button>`
          : `<button class="btn" data-action="guide-photos" aria-pressed="${g.showPhotos}">${g.showPhotos ? "Hide photos" : "Compare with photos"}</button>
             <button class="btn" data-action="guide-edit">Fix a mistake</button>
             <button class="btn primary" data-action="guide-print">Print</button>`) : ""}
      </div>
      ${c.problem ? `<div class="error-box">${esc(c.problem)}</div>` : ""}
      ${c.saveError ? `<div class="error-box">${esc(c.saveError)} <button class="btn small" data-action="guide-save">Save again</button></div>` : ""}
      ${g.editing ? `<label for="guide-title">Name of this guide</label><input id="guide-title" type="text" value="${esc(c.title)}" />` : `<h1>${esc(c.title || "Reading your photos")}</h1>`}
      ${!busy && done && !g.editing ? pack.tabs() : ""}
      ${copy ? c.pages.map((p, i) => pageHtml(p, i, c.pages.length)).join("") : pack.view(c)}
      ${!busy && c.saved && copy && !g.editing ? `<button class="btn danger" data-action="guide-delete">Delete this guide</button>` : ""}
    </div>`;
  }

  function homeView() {
    const items = g.list.map((x) => `<button class="guide-card" data-action="guide-open" data-id="${x.id}">
        <strong>${esc(x.title)}</strong><span>${x.page_count} ${x.page_count === 1 ? "page" : "pages"}, ${new Date(x.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span></button>`).join("");
    return `<div class="guides-home">
      <section class="drop-desk">
        <div class="drop-words">
          <h1>Snap your study guide. Get it back word for word.</h1>
          <p>Every line and every picture, copied exactly as it is on the page. Nothing gets summarized, and you can check it against your photo.</p>
        </div>
        <label class="drop-sheet" for="guide-files">
          <input type="file" id="guide-files" accept="image/jpeg,image/png,image/webp,application/pdf" multiple />
          ${icon("upload")}<strong>Add photos or a PDF</strong><span>Up to ${MAX_PAGES} pages. Lay the page flat with good light.</span>
        </label>
      </section>
      <section><h2>Your study guides</h2>
        ${!g.listLoaded ? `<div class="skeleton-list" role="status" aria-label="Loading your guides"><div class="skeleton"></div><div class="skeleton"></div></div>` : g.listError ? `<p class="help">Your saved guides couldn't be loaded. Refresh the page to try again.</p>` : items ? `<div class="guide-cards">${items}</div>` : `<p class="help">Guides you make are saved here. Only you can see them.</p>`}
      </section></div>`;
  }

  function bind() {
    const input = document.getElementById("guide-files");
    if (!input) return;
    input.addEventListener("change", (e) => addFiles([...e.target.files]));
    const sheet = input.closest(".drop-sheet");
    sheet.addEventListener("dragover", (e) => { e.preventDefault(); sheet.classList.add("over"); });
    sheet.addEventListener("dragleave", () => sheet.classList.remove("over"));
    sheet.addEventListener("drop", (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });
  }

  function action(name, el) {
    const c = g.current;
    switch (name) {
      case "nav-guides":
        if (c && !c.saved && c.pages.length && !confirm("This guide isn't saved yet. Leave anyway?")) return;
        home(); break;
      case "guide-open": open(el.dataset.id); break;
      case "guide-photos": g.showPhotos = !g.showPhotos; render(); break;
      case "guide-edit": g.editing = true; render(); break;
      case "guide-cancel-edits": g.editing = false; render(); break;
      case "guide-save-edits": saveEdits(); break;
      case "guide-save": save(c); break;
      case "guide-print": window.print(); break;
      case "guide-delete": remove(); break;
      case "guide-retry": c.pack = null; readPage(c, c.pages[Number(el.dataset.page)]).then(() => save(c)); break;
    }
  }

  return { homeView, guideView, bind, action, loadList };
};
