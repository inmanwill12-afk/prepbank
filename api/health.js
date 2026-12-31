// Says whether the site can reach its database and has its keys. .github/workflows/watch-site.yml
// asks this a few times a day, so a problem is noticed before a student reports it.
// It never says what a key is, only which part needs a look.
const { adminDb } = require("./_lib.js");

module.exports = async (req, res) => {
  const problems = [];
  if (!process.env.ANTHROPIC_API_KEY) problems.push("ANTHROPIC_API_KEY is missing in Vercel");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) problems.push("SUPABASE_SERVICE_ROLE_KEY is missing in Vercel");
  else {
    try { await adminDb("ai_usage?select=day&limit=1", { signal: AbortSignal.timeout(10000) }); } catch (e) {
      console.error("Health check:", e.message);
      problems.push("The database didn't answer, or its key is wrong");
    }
  }
  // Remembered for a minute, so nobody can hammer the database through this page
  res.setHeader("Cache-Control", "public, s-maxage=60");
  res.status(200).json({ ok: !problems.length, problems });
};
