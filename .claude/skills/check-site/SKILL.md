---
name: check-site
description: Click through PrepBank on a phone and a laptop to find bugs. Use after changing the site, before a pull request, or when someone reports something broken.
---
1. `cd tests && npm install` (once), then `npm test`. It serves the real site with a pretend database and AI, so it is free and can't touch live data.
2. For one area, add words from the check's name: `npm test -- phone guide`. After a failure, re-run only what failed.
3. Look at the pictures in `tests/out/checks/`, even for checks that pass.
4. When you find a bug, add a check to `CHECKS` in `tests/run.mjs` that fails first, then fix the site. Never loosen a check to make it pass.
5. `npm run demo` opens the pretend site at localhost:4173 to click around by hand.

6. After changing sign-in, uploads, `api/`, `supabase/` or `vercel.json`, go through `docs/security-checklist.md`.

This can't tell you how well the real AI copies a real photo, or whether the live database rules are right. Check those separately and say so.
