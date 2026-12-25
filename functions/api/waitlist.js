// Cloudflare Pages Function: POST /api/waitlist
// Saves early-access sign-ups for Ardivo into the D1 database bound as DB.
// Setup: Workers & Pages > heravaai-landing > Settings > Bindings > add D1 database, variable name "DB".

const INTERESTS = new Set(["offers", "quotes", "disclosures", "receipts", "decisions", "other"]);
const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const clean = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: "The waitlist isn't connected yet. Please email komail@heravaai.com." }, 503);

  let data;
  try {
    const type = request.headers.get("content-type") || "";
    data = type.includes("application/json") ? await request.json() : Object.fromEntries(await request.formData());
  } catch {
    return json({ ok: false, error: "Please try again." }, 400);
  }

  // Bots fill the hidden "website" field; people never see it. Pretend it worked.
  if (clean(data.website, 200)) return json({ ok: true });

  const email = clean(data.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return json({ ok: false, error: "Please enter a valid email address." }, 400);

  const name = clean(data.name, 120);
  const company = clean(data.company, 160);
  const interest = INTERESTS.has(data.interest) ? data.interest : "";
  const source = clean(data.source, 300);
  const country = (request.cf && request.cf.country) || "";

  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS waitlist (
       email TEXT PRIMARY KEY, name TEXT, company TEXT, interest TEXT,
       source TEXT, country TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
  ).run();

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO waitlist (email, name, company, interest, source, country, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
     ON CONFLICT(email) DO UPDATE SET
       name = COALESCE(NULLIF(excluded.name, ''), waitlist.name),
       company = COALESCE(NULLIF(excluded.company, ''), waitlist.company),
       interest = COALESCE(NULLIF(excluded.interest, ''), waitlist.interest),
       updated_at = excluded.updated_at`
  ).bind(email, name, company, interest, source, country, now).run();

  return json({ ok: true });
}

export function onRequest() {
  return json({ ok: false, error: "Method not allowed" }, 405);
}
