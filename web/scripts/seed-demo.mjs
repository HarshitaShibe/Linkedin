// Local-only demo library, for UX audits and manual testing.
//
//   node scripts/seed-demo.mjs        (re)creates the demo account below
//
// Reads SUPABASE_TEST_URL / SUPABASE_TEST_SERVICE_KEY from .env.test.local and
// refuses to run against anything but a local Supabase. Never use in production.
//
// Demo sign-in (local only):  demo@postshelf.test  /  Demo-postshelf-2026!
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const EMAIL = "demo@postshelf.test";
const PASSWORD = "Demo-postshelf-2026!";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.test.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const url = env.SUPABASE_TEST_URL;
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) throw new Error(`Refusing to seed a non-local Supabase (${host}).`);

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, env.SUPABASE_TEST_SERVICE_KEY, opts);

const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
const old = list.users.find((u) => u.email === EMAIL);
if (old) await admin.auth.admin.deleteUser(old.id);
const { data: created, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: "Demo User" } });
if (error) throw error;
const uid = created.user.id;

const one = async (q) => {
  const { data, error } = await q;
  if (error) throw error;
  return data;
};

const cols = await one(
  admin.from("collections").insert([
    { user_id: uid, name: "AI & ML", description: "Papers, threads and tutorials worth rereading", color: "green", position: 0 },
    { user_id: uid, name: "Career", description: "Interview prep, resumes, negotiation", color: "blue", position: 1 },
    { user_id: uid, name: "Founder notes", description: "Fundraising, pricing and growth lessons", color: "amber", position: 2 },
  ]).select("id,name"),
);
const col = Object.fromEntries(cols.map((c) => [c.name, c.id]));
const tags = await one(
  admin.from("tags").insert(["llm", "python", "interview", "pricing", "research", "productivity"].map((name) => ({ user_id: uid, name }))).select("id,name"),
);
const tag = Object.fromEntries(tags.map((t) => [t.name, t.id]));

const day = 86_400_000;
const li = (id) => ({ url: `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`, canonical_key: `urn:li:activity:${id}` });
const web = (u) => ({ url: u, canonical_key: `url:${u.toLowerCase()}` });
const posts = [
  { ...li("7390000000000000001"), title: "A practical guide to evaluating LLM apps", author_name: "Priya Raman", description: "Offline evals, golden sets and when to trust LLM-as-judge.", notes: "Use the golden-set idea for my capstone project.", collection: "AI & ML", tags: ["llm", "research"], fav: true, ago: 1 },
  { ...li("7390000000000000002"), title: "Fine-tuning vs RAG: what we learned shipping both", author_name: "Marco Bellini", description: "Cost, latency and accuracy trade-offs from production.", collection: "AI & ML", tags: ["llm"], ago: 3 },
  { ...web("https://arxiv.org/abs/2401.00001"), title: "Scaling laws for retrieval-augmented models", author_name: null, description: "Paper shared in a LinkedIn thread.", notes: "Section 4 has the useful plots.", collection: "AI & ML", tags: ["research"], ago: 8 },
  { ...li("7390000000000000003"), title: "10 Python tricks I wish I knew earlier", author_name: "Aisha Khan", description: null, collection: "AI & ML", tags: ["python"], ago: 12, opened: 2 },
  { ...li("7390000000000000004"), title: "How I prepared for system design interviews in 6 weeks", author_name: "Rahul Verma", description: "Week-by-week plan with resources.", notes: "Start with the caching chapter.", collection: "Career", tags: ["interview"], fav: true, ago: 5, opened: 1 },
  { ...li("7390000000000000005"), title: "Negotiating your first offer", author_name: "Emily Chen", description: "Scripts that worked for new grads.", collection: "Career", tags: [], ago: 20 },
  { ...li("7390000000000000006"), title: "Why we raised prices 3x and churn went down", author_name: "Tom Becker", description: "Value metric, packaging and how we told customers.", collection: "Founder notes", tags: ["pricing"], ago: 2 },
  { ...web("https://www.ycombinator.com/library/example-pricing"), title: "Pricing your first B2B product", author_name: null, description: null, collection: "Founder notes", tags: ["pricing"], ago: 30 },
  { ...li("7390000000000000007"), title: "My deep work routine as a PhD student", author_name: "Lena Fischer", description: "Time blocks, reading lists and saying no.", tags: ["productivity", "research"], ago: 0 },
  { ...li("7390000000000000008"), title: "Open-source datasets for Indian languages", author_name: "Karthik S", description: null, tags: [], ago: 0 },
  { ...web("https://github.com/example/awesome-agents"), title: "Awesome agents: a curated list", author_name: null, description: "Frameworks and papers on LLM agents.", tags: ["llm"], ago: 1 },
  { ...li("7390000000000000009"), title: "Old hiring post", author_name: "Recruiter Co", description: null, archived: true, ago: 60 },
];

const now = Date.now();
for (const [i, p] of posts.entries()) {
  const row = await one(
    admin.from("saved_posts").insert({
      user_id: uid,
      url: p.url,
      canonical_key: p.canonical_key,
      title: p.title,
      author_name: p.author_name,
      description: p.description,
      notes: p.notes ?? null,
      collection_id: p.collection ? col[p.collection] : null,
      is_favorite: Boolean(p.fav),
      is_archived: Boolean(p.archived),
      position: i,
      created_at: new Date(now - p.ago * day - i * 60_000).toISOString(),
      last_opened_at: p.opened != null ? new Date(now - p.opened * day).toISOString() : null,
    }).select("id").single(),
  );
  if (p.tags?.length) await one(admin.from("post_tags").insert(p.tags.map((t) => ({ post_id: row.id, tag_id: tag[t], user_id: uid }))));
}
console.log(`Demo library ready: ${posts.length} posts. Sign in at /login as ${EMAIL}.`);
