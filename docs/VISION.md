# What PrepBank should be

> From Will (owner), Dec 30, 2026. **Read this before building new features.**

## The idea in one sentence

**A student uploads their stuff (photos of review packets, study guides, notes, PDFs) and PrepBank gives them back everything they need to study it, just like the semester-exam study session in [`examples/semester-exam-study-chat.md`](examples/semester-exam-study-chat.md).**

That example is the target. It came from one long study chat for HPISD semester exams (AP Human Geography, Chemistry 1, Algebra 2, AP World History, English). Everything in it is what a student should get from PrepBank automatically after uploading their own material.

## What a student uploads

- **Phone photos of review packets and worksheets.** This is the most common case. Photos can be tilted or blurry, can have pencil marks and a hand in the frame, and some pages may be photographed twice.
- PDFs, including scanned ones with no selectable text
- Pasted text, typed notes, study guides and answer keys

## What PrepBank gives back

1. **An interactive practice test built from their own packet**
   - The questions are **word for word and in the same order** as the photos. Don't rewrite them.
   - Diagrams, maps, graphs and tables from the packet are cropped in next to the questions that use them.
   - Pencil marks and circled answers are ignored. Students' circled answers are often wrong.
   - If an answer key was uploaded, use it but **double-check it** and flag answers that look wrong. If there's no key, write the answers.
   - Every answer gets a short **"why"**, so students learn the idea and not just the letter.
   - Multiple choice gets instant right/wrong. Free-response math gets a "Show answer" button and an "I got it / I missed it" self-check.
   - At the end: a score, a **score broken down by unit or period**, and "Retry the ones I missed."
2. **A cheat sheet / key ideas for each unit**: the 4–6 big ideas per unit, like the WHAP period summaries in the example.
3. **A formula sheet for math and science classes**, written as short rules with worked examples, like the Algebra 2 section.
4. **Step-by-step help on any question without giving the answer away**: short steps with line breaks, never a wall of text.
5. **Study videos**: the best real-teacher videos for the units (for example, Heimler's History for AP history). Always use the **newest version** of each video, and **no AI-made videos**.
6. **A "what's missing" note**: question numbers that were missing from the photos, duplicate pages, and blurry text that was guessed.
7. **An export**: everything as one Markdown file the student can keep in Obsidian or Notes.

## Rules that already exist (keep them)

- HPISD classes are preloaded. Students search for a class and add to it; they can't create classes.
- Admin (Will) uploads should look different from other students' uploads.
- 45 questions max per test (WHAP Unit 1 may go up to 50).
- Official tests only include material already covered in class.
- There's a separate TAG tab where TAG sections teach different material.
- PrepBank is free.

## What the site does today vs. what's needed

| Today | Needed |
|---|---|
| Upload .txt or text-PDF only; scanned PDFs fail | **Photo and scanned-PDF upload**, read with Claude vision |
| AI writes new questions *from* the material | Option to **rebuild the packet's own questions word for word, in order** |
| MC, short answer and flashcards | Add **free-response math with "Show answer"**, diagrams cropped from photos, and a "why" on every answer |
| One test per upload | **A full study pack per upload**: test, key ideas, formula sheet, videos and export |
| No answer-key checking | Flag answer-key answers that look wrong |

## Build order suggestion

1. Image upload: send the photos to Claude vision in `api/ai.js`, return questions in order, and keep the image crops for figures.
2. Add "why" explanations and per-unit scoring to every test.
3. Generate the key-ideas sheet and formula sheet alongside the test.
4. Add the Markdown export.
5. Add video recommendations, since links go stale and need checking.
