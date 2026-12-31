# PrepBank

Free study site for HPHS students: photos of a study guide in, the same guide back word for word with its pictures. Practice tests by class are the second feature. Plain HTML, CSS and JavaScript with no build step, Supabase for accounts and data, one Vercel function for AI.

- `app.js` draws every screen except study guides, which are in `guides.js`. `api/ai.js` is the only code that talks to Claude.
- Merging to `main` changes the live site. Work on a branch and open a pull request.
- Run `supabase/NNN_*.sql` files by hand, in order, and only with will's OK. Write new ones so they are safe to run twice.
- Never copy real student data, names or guides into tests, screenshots or videos. The stand-in in `tests/` has pretend ones.
- Never put a secret key in anything the browser loads. The two values in `config.js` are public on purpose.
- Text on screen is short and plain. Say what happened and what to do next.

Before a pull request that touches the site: `cd tests && npm install && npm test && npm run audit`, plus `npm run test:db` if you touched `supabase/`. Add a check for every bug you fix.

Playbooks: `.claude/skills/check-site`, `review-design`, `make-video`.
