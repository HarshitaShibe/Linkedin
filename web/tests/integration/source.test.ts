/**
 * Post source against a REAL local Supabase: the generated saved_posts.source
 * column (public.link_source) agrees with lib/source.ts, and both the plain
 * list filter and search_posts(p_sources) narrow by it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/types/database";
import { PAPER_HOSTS, sourceOfUrl } from "../../src/lib/source";

const URL = process.env.SUPABASE_TEST_URL;
const PUB = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
const d = URL && PUB && SERVICE ? describe : describe.skip;

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const run = Date.now().toString(36);
let admin: SupabaseClient;
let me: { id: string; c: SupabaseClient<Database> };

const URLS = [
  "https://www.linkedin.com/posts/jane_x-activity-1",
  "https://in.linkedin.com/pulse/x",
  "https://youtu.be/abc",
  "https://m.youtube.com/watch?v=abc",
  "https://github.com/org/repo",
  "https://gist.github.com/u/1",
  "https://example.com/blog",
  "https://notlinkedin.com/x",
  "https://linkedin.com.evil.test/x",
  "https://Example.ORG:8443/path?q=1",
  ...PAPER_HOSTS.map((h) => `https://${h}/x`),
  "https://www.nature.com/articles/x",
  "https://export.arxiv.org/abs/1",
];

d("post source", () => {
  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    const email = `source-${run}@example.test`;
    const password = `pw-${run}-Secure!`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    const c = createClient<Database>(URL!, PUB!, opts);
    await c.auth.signInWithPassword({ email, password });
    me = { id: data.user.id, c };
    const { error: insertError } = await c
      .from("saved_posts")
      .insert(URLS.map((url, i) => ({ user_id: me.id, canonical_key: `src-${i}-${run}`, url, title: `Item ${i}` })));
    if (insertError) throw insertError;
  });

  afterAll(async () => {
    if (admin && me) await admin.auth.admin.deleteUser(me.id);
  });

  it("matches lib/source.ts for every URL", async () => {
    const { data, error } = await me.c.from("saved_posts").select("url,source");
    expect(error).toBeNull();
    for (const row of data ?? []) expect([row.url, row.source]).toEqual([row.url, sourceOfUrl(row.url)]);
    expect(data).toHaveLength(URLS.length);
  });

  it("filters the list and search by source", async () => {
    const list = await me.c.from("saved_posts").select("url").eq("source", "github");
    expect(list.data?.map((r) => r.url).sort()).toEqual(["https://gist.github.com/u/1", "https://github.com/org/repo"]);

    const { data, error } = await me.c.rpc("search_posts", { p_sources: ["youtube", "linkedin"], p_limit: 100 });
    expect(error).toBeNull();
    expect(data).toHaveLength(4);
    const words = await me.c.rpc("search_posts", { p_words: ["item"], p_sources: ["paper"], p_limit: 100 });
    expect(words.data).toHaveLength(PAPER_HOSTS.length + 2);
  });

  it("cannot be written directly", async () => {
    const { error } = await me.c.from("saved_posts").update({ source: "paper" } as never).eq("user_id", me.id);
    expect(error).not.toBeNull();
  });
});
