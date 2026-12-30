---
name: review-design
description: Compare PrepBank's screens with its design rules and fix what falls short. Use when changing how the site looks, adding a screen, or when asked if the design is good.
---
1. Read `docs/design-rules.md`.
2. `cd tests && npm run audit`. "MUST FIX" lines break a rule. Fix all of them.
3. Open the pictures in `tests/out/audit/`, phone ones first, and go through the "By eye" rules. Name the screen and the rule for each problem.
4. Fix the shared color, size or class in `style.css` before patching a single screen.
5. Run the audit again and compare the before and after pictures.
6. When will points at an app they like, work out why it works and add one checkable rule with a link. Don't copy its look.
