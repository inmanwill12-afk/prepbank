# Security checklist

The 16 checks from [a reel will picked](https://www.instagram.com/reel/DhjVEyFJ8yq/), and where PrepBank stands. Update a line when you change what it describes.

| Check | PrepBank |
|---|---|
| Hide API keys | Secret keys live only in Vercel. `config.js` holds two public values. |
| Passwords off GitHub | None in the code or its history (searched 2026-12-31). |
| Lock the admin page | The page hides itself, and the database refuses admin changes from anyone else. |
| Proper login | Supabase accounts with confirmed emails. |
| Users see only their own data | Row level security on every table. `npm run test:db` acts as a nosy student. |
| Check every form for bad input | Limits in `api/ai.js` and the database. Text is escaped before it reaches the page. |
| Stop bots spamming the login | Supabase's built-in limits only. CAPTCHA needs a new account, so it's off. |
| HTTPS everywhere | Vercel and Supabase do this. |
| Hash passwords | Supabase does this. PrepBank never stores one. |
| Lock down the database | `supabase/011_close_gaps.sql`. Runs at go-live. |
| Back up every day | **Not done.** Supabase's free plan [has no automatic backups](https://supabase.com/docs/guides/platform/backups). |
| Turn off debug mode | Nothing to turn off. |
| Hide error messages | `plainError()` in `app.js`, and plain messages from `api/`. Details go to the server log. |
| Update old packages | `vendor/` holds the two libraries. pdf.js is old, so PDFs open with `isEvalSupported: false`, which closes [its known hole](https://github.com/advisories/GHSA-wgrm-67xf-hhpq). |
| Delete unused code | Old PrepBank+ styles are gone. The Stripe files stay until Stripe shows no subscriptions. |
| Full security check | `npm test`, `npm run test:db`, and Supabase's security advisor. |

`vercel.json` also tells browsers to run scripts only from PrepBank itself. A new outside service has to be added there.
