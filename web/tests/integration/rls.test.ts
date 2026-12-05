/**
 * Row Level Security + schema integrity tests against a REAL local Supabase
 * (`supabase start`). Two real users are created; every assertion goes through
 * PostgREST with that user's JWT, exactly like the app does.
 *
 * Requires web/.env.test.local (see README → Testing).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/types/database";

const URL = process.env.SUPABASE_TEST_URL;
const PUB = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;

const enabled = Boolean(URL && PUB && SERVICE);
const d = enabled ? describe : describe.skip;

type Client = SupabaseClient<Database>;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

let admin: SupabaseClient;
let alice: Client;
let bob: Client;
let anon: Client;
let aliceId: string;
let bobId: string;
const run = Date.now().toString(36);

async function makeUser(name: string) {
  const email = `rls-${name}-${run}@example.test`;
  const password = `pw-${run}-${name}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  const client = createClient<Database>(URL!, PUB!, opts);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, client };
}

const ACT = (n: number) => `urn:li:activity:7${String(n).padStart(18, "0")}`;
const URL_FOR = (n: number) => `https://www.linkedin.com/feed/update/${ACT(n)}/`;

d("row level security & data isolation", () => {
  let aliceCollection: string;
  let alicePost: string;
  let aliceTag: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    anon = createClient<Database>(URL!, PUB!, opts);
    ({ id: aliceId, client: alice } = await makeUser("alice"));
    ({ id: bobId, client: bob } = await makeUser("bob"));

    const c = await alice.from("collections").insert({ name: "Alice private", user_id: aliceId }).select("id").single();
    expect(c.error).toBeNull();
    aliceCollection = c.data!.id;

    const p = await alice
      .from("saved_posts")
      .insert({ user_id: aliceId, url: URL_FOR(1), canonical_key: ACT(1), title: "Alice secret post", notes: "private notes", collection_id: aliceCollection })
      .select("id")
      .single();
    expect(p.error).toBeNull();
    alicePost = p.data!.id;

    const t = await alice.from("tags").insert({ name: "secret", user_id: aliceId }).select("id").single();
    expect(t.error).toBeNull();
    aliceTag = t.data!.id;

    const pt = await alice.rpc("set_post_tags", { p_post_id: alicePost, p_tag_ids: [aliceTag] });
    expect(pt.error).toBeNull();
  });

  afterAll(async () => {
    if (!admin) return;
    await Promise.all([aliceId && admin.auth.admin.deleteUser(aliceId), bobId && admin.auth.admin.deleteUser(bobId)]);
  });

  it("creates a profile automatically on sign-up", async () => {
    const { data } = await alice.from("profiles").select("id, display_name").single();
    expect(data).toEqual({ id: aliceId, display_name: "alice" });
  });

  it("owner can read their own data with relations", async () => {
    const { data, error } = await alice.from("saved_posts").select("title, collection:collections(name), post_tags(tag:tags(name))").eq("id", alicePost).single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ title: "Alice secret post", collection: { name: "Alice private" }, post_tags: [{ tag: { name: "secret" } }] });
  });

  it("another user cannot read anything belonging to the owner", async () => {
    for (const table of ["saved_posts", "collections", "tags", "post_tags", "profiles"] as const) {
      const { data, error } = await bob.from(table).select("*");
      expect(error).toBeNull();
      expect(data!.filter((r) => JSON.stringify(r).includes(aliceId))).toEqual([]);
    }
    const byId = await bob.from("saved_posts").select("id").eq("id", alicePost);
    expect(byId.data).toEqual([]);
  });

  it("anonymous requests can't read or write any table", async () => {
    for (const table of ["saved_posts", "collections", "tags", "post_tags", "profiles"] as const) {
      const { data, error } = await anon.from(table).select("*");
      // Grants are revoked for anon: either a permission error or no rows — never data.
      expect(error ? [] : data).toEqual([]);
    }
    const ins = await anon.from("saved_posts").insert({ user_id: aliceId, url: URL_FOR(99), canonical_key: ACT(99), title: "x" });
    expect(ins.error).not.toBeNull();
  });

  it("another user cannot update or delete the owner's rows", async () => {
    const upd = await bob.from("saved_posts").update({ title: "pwned" }).eq("id", alicePost).select("id");
    expect(upd.data).toEqual([]);
    const del = await bob.from("collections").delete().eq("id", aliceCollection).select("id");
    expect(del.data).toEqual([]);
    const delTag = await bob.from("tags").delete().eq("id", aliceTag).select("id");
    expect(delTag.data).toEqual([]);

    const still = await alice.from("saved_posts").select("title").eq("id", alicePost).single();
    expect(still.data!.title).toBe("Alice secret post");
  });

  it("a user cannot insert rows owned by someone else", async () => {
    const r = await bob.from("saved_posts").insert({ user_id: aliceId, url: URL_FOR(2), canonical_key: ACT(2), title: "spoof" });
    expect(r.error?.code).toBe("42501");
    const c = await bob.from("collections").insert({ user_id: aliceId, name: "spoof" });
    expect(c.error?.code).toBe("42501");
  });

  it("a user cannot move a row to another owner", async () => {
    const own = await bob.from("collections").insert({ name: "Bob c", user_id: bobId }).select("id").single();
    const upd = await bob.from("collections").update({ user_id: aliceId }).eq("id", own.data!.id).select("id");
    expect(upd.error?.code).toBe("42501");
  });

  it("composite foreign keys block cross-user references", async () => {
    // Bob tries to file his post into Alice's collection.
    const p = await bob.from("saved_posts").insert({ user_id: bobId, url: URL_FOR(3), canonical_key: ACT(3), title: "bob", collection_id: aliceCollection });
    expect(p.error?.code).toBe("23503");

    // Bob tries to attach Alice's tag to his own post.
    const own = await bob.from("saved_posts").insert({ user_id: bobId, url: URL_FOR(4), canonical_key: ACT(4), title: "bob 2" }).select("id").single();
    expect(own.error).toBeNull();
    const pt = await bob.from("post_tags").insert({ post_id: own.data!.id, tag_id: aliceTag, user_id: bobId });
    expect(pt.error).not.toBeNull();
    const rpc = await bob.rpc("set_post_tags", { p_post_id: own.data!.id, p_tag_ids: [aliceTag] });
    expect(rpc.error).not.toBeNull();
  });

  it("set_post_tags refuses to touch another user's post", async () => {
    const r = await bob.rpc("set_post_tags", { p_post_id: alicePost, p_tag_ids: [] });
    expect(r.error?.message).toMatch(/post not found/);
    const tags = await alice.from("post_tags").select("tag_id").eq("post_id", alicePost);
    expect(tags.data).toHaveLength(1);
  });

  it("duplicate detection is per user", async () => {
    const dup = await alice.from("saved_posts").insert({ user_id: aliceId, url: URL_FOR(1), canonical_key: ACT(1), title: "dup" });
    expect(dup.error?.code).toBe("23505");
    // Bob saving the same LinkedIn post is fine.
    const bobs = await bob.from("saved_posts").insert({ user_id: bobId, url: URL_FOR(1), canonical_key: ACT(1), title: "bob's copy" });
    expect(bobs.error).toBeNull();
  });

  it("collection and tag names are unique per user, case-insensitively", async () => {
    const c = await alice.from("collections").insert({ user_id: aliceId, name: "  alice PRIVATE " });
    expect(c.error?.code).toBe("23505");
    const t = await alice.from("tags").insert({ user_id: aliceId, name: "SECRET" });
    expect(t.error?.code).toBe("23505");
    const bobSame = await bob.from("collections").insert({ user_id: bobId, name: "Alice private" });
    expect(bobSame.error).toBeNull();
  });

  it("rejects non-web URLs and invalid values at the database level", async () => {
    for (const url of ["javascript:alert(1)", "ftp://example.com/x", "https://user:pw@example.com/", "https://exa mple.com/", "data:text/html,x"]) {
      const bad = await alice.from("saved_posts").insert({ user_id: aliceId, url, canonical_key: `k-${url}`, title: "x" });
      expect(bad.error?.code, url).toBe("23514");
    }
    const badOriginal = await alice.from("saved_posts").insert({ user_id: aliceId, url: "https://example.com/ok", original_url: "javascript:x", canonical_key: "k-orig", title: "x" });
    expect(badOriginal.error?.code).toBe("23514");
    const empty = await alice.from("saved_posts").insert({ user_id: aliceId, url: URL_FOR(5), canonical_key: ACT(5), title: "   " });
    expect(empty.error?.code).toBe("23514");
    const color = await alice.from("tags").insert({ user_id: aliceId, name: "c", color: "chartreuse" });
    expect(color.error?.code).toBe("23514");
  });

  it("dashboard_stats only counts the caller's data", async () => {
    const a = await alice.rpc("dashboard_stats");
    const b = await bob.rpc("dashboard_stats");
    expect(a.data![0]).toMatchObject({ total_posts: 1, total_collections: 1, total_tags: 1 });
    expect(b.data![0].total_tags).toBe(0);
  });

  it("search_text is generated from title, notes and author", async () => {
    const { data } = await alice.from("saved_posts").select("id").ilike("search_text", "%private notes%");
    expect(data!.map((r) => r.id)).toEqual([alicePost]);
    const none = await bob.from("saved_posts").select("id").ilike("search_text", "%private notes%");
    expect(none.data).toEqual([]);
  });

  it("deleting a collection keeps its posts (collection_id set null, owner unchanged)", async () => {
    const c = await alice.from("collections").insert({ name: "temp", user_id: aliceId }).select("id").single();
    const p = await alice.from("saved_posts").insert({ user_id: aliceId, url: URL_FOR(6), canonical_key: ACT(6), title: "keep me", collection_id: c.data!.id }).select("id").single();
    await alice.from("collections").delete().eq("id", c.data!.id);
    const after = await alice.from("saved_posts").select("collection_id, user_id").eq("id", p.data!.id).single();
    expect(after.data).toEqual({ collection_id: null, user_id: aliceId });
  });

  it("rate limiter allows up to the limit, then blocks, per user", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const { data } = await alice.rpc("consume_rate_limit", { p_action: `test-${run}`, p_limit: 3, p_window_seconds: 60 });
      results.push(data as boolean);
    }
    expect(results).toEqual([true, true, true, false]);
    const bobs = await bob.rpc("consume_rate_limit", { p_action: `test-${run}`, p_limit: 3, p_window_seconds: 60 });
    expect(bobs.data).toBe(true);
    const anonCall = await anon.rpc("consume_rate_limit", { p_action: "x", p_limit: 3, p_window_seconds: 60 });
    expect(anonCall.error).not.toBeNull();
  });

  it("rate_limits table is not directly accessible", async () => {
    const r = await alice.from("rate_limits" as never).select("*");
    expect(r.error).not.toBeNull();
  });

  it("delete_my_account deletes only the caller, with all their data", async () => {
    const tmp = await makeUser("selfdelete");
    await tmp.client.from("collections").insert({ name: "c", user_id: tmp.id });
    await tmp.client.from("saved_posts").insert({ user_id: tmp.id, url: URL_FOR(8), canonical_key: ACT(8), title: "x" });
    const r = await tmp.client.rpc("delete_my_account");
    expect(r.error).toBeNull();
    const { data: user } = await admin.auth.admin.getUserById(tmp.id);
    expect(user.user).toBeNull();
    const left = await admin.from("saved_posts").select("id").eq("user_id", tmp.id);
    expect(left.data).toEqual([]);
    // Alice is unaffected.
    const alicePosts = await alice.from("saved_posts").select("id").eq("id", alicePost);
    expect(alicePosts.data).toHaveLength(1);
  });

  it("anonymous callers cannot call delete_my_account", async () => {
    const r = await anon.rpc("delete_my_account");
    expect(r.error).not.toBeNull();
  });

  it("deleting a user cascades all of their data", async () => {
    const tmp = await makeUser("tmp");
    await tmp.client.from("saved_posts").insert({ user_id: tmp.id, url: URL_FOR(7), canonical_key: ACT(7), title: "bye" });
    await admin.auth.admin.deleteUser(tmp.id);
    const { data } = await admin.from("saved_posts").select("id").eq("user_id", tmp.id);
    expect(data).toEqual([]);
  });
});

if (!enabled) {
  describe("row level security", () => {
    it.skip("skipped: set SUPABASE_TEST_* in web/.env.test.local and run `supabase start`", () => {});
  });
}
