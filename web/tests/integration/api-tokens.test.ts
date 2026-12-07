/**
 * Personal API tokens + token-authenticated functions used by the extension.
 * Real local Supabase, real users.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/types/database";

const URL = process.env.SUPABASE_TEST_URL;
const PUB = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
const d = URL && PUB && SERVICE ? describe : describe.skip;

type Client = SupabaseClient<Database>;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const run = Date.now().toString(36);
const KEY = (n: number) => `urn:li:activity:8${String(n).padStart(18, "0")}`;
const LINK = (n: number) => `https://www.linkedin.com/feed/update/${KEY(n)}/`;

let admin: SupabaseClient;
let anon: Client;
const users: { id: string; client: Client }[] = [];

async function makeUser(name: string) {
  const email = `tok-${name}-${run}@example.test`;
  const password = `pw-${run}-${name}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient<Database>(URL!, PUB!, opts);
  await client.auth.signInWithPassword({ email, password });
  const u = { id: data.user.id, client };
  users.push(u);
  return u;
}

d("api tokens", () => {
  let alice: { id: string; client: Client };
  let bob: { id: string; client: Client };
  let aliceToken: string;
  let aliceCollection: string;
  let bobCollection: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    anon = createClient<Database>(URL!, PUB!, opts);
    alice = await makeUser("alice");
    bob = await makeUser("bob");
    const t = await alice.client.rpc("create_api_token", { p_name: "Laptop" });
    expect(t.error).toBeNull();
    aliceToken = t.data!;
    aliceCollection = (await alice.client.from("collections").insert({ name: "Ideas", user_id: alice.id }).select("id").single()).data!.id;
    bobCollection = (await bob.client.from("collections").insert({ name: "Bob's", user_id: bob.id }).select("id").single()).data!.id;
  });

  afterAll(async () => {
    await Promise.all(users.map((u) => admin?.auth.admin.deleteUser(u.id)));
  });

  it("creates a token that's shown once and stored only as a hash", async () => {
    expect(aliceToken).toMatch(/^psk_[0-9a-f]{48}$/);
    const { data } = await alice.client.from("api_tokens").select("id,name,token_prefix,last_used_at");
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ name: "Laptop", token_prefix: aliceToken.slice(0, 12), last_used_at: null });
    // The hash column is not readable by clients.
    const hash = await alice.client.from("api_tokens").select("token_hash");
    expect(hash.error).not.toBeNull();
    const { data: stored } = await admin.from("api_tokens").select("token_hash").eq("user_id", alice.id).single();
    expect(stored!.token_hash).not.toContain(aliceToken.slice(4));
  });

  it("users can't see, create for, or revoke other users' tokens", async () => {
    expect((await bob.client.from("api_tokens").select("id")).data).toEqual([]);
    const ins = await bob.client.from("api_tokens").insert({ user_id: alice.id, name: "x", token_hash: "h", token_prefix: "p" } as never);
    expect(ins.error).not.toBeNull();
    const del = await bob.client.from("api_tokens").delete().eq("user_id", alice.id).select("id");
    expect(del.data ?? []).toEqual([]);
    expect((await anon.rpc("create_api_token", { p_name: "x" })).error).not.toBeNull();
  });

  it("api_library returns only the token owner's collections and tags", async () => {
    const { data, error } = await anon.rpc("api_library", { p_token: aliceToken });
    expect(error).toBeNull();
    const lib = data as { collections: { id: string }[]; tags: unknown[]; user: { email: string } };
    expect(lib.collections.map((c) => c.id)).toEqual([aliceCollection]);
    expect(lib.user.email).toBe(`tok-alice-${run}@example.test`);
    const { data: row } = await alice.client.from("api_tokens").select("last_used_at").single();
    expect(row!.last_used_at).not.toBeNull();
  });

  it("rejects malformed, unknown and revoked tokens", async () => {
    for (const bad of ["", "nope", "psk_" + "0".repeat(48), aliceToken.toUpperCase()]) {
      const r = await anon.rpc("api_library", { p_token: bad });
      expect(r.error?.code).toBe("28000");
    }
    const tmp = (await alice.client.rpc("create_api_token", { p_name: "temp" })).data!;
    expect((await anon.rpc("api_library", { p_token: tmp })).error).toBeNull();
    await alice.client.from("api_tokens").delete().eq("name", "temp");
    expect((await anon.rpc("api_library", { p_token: tmp })).error?.code).toBe("28000");
  });

  it("api_save_post saves into the owner's library, creates tags, and detects duplicates", async () => {
    const save = await anon.rpc("api_save_post", {
      p_token: aliceToken,
      p_url: LINK(1),
      p_canonical_key: KEY(1),
      p_title: "From the extension",
      p_notes: "quick note",
      p_collection_id: aliceCollection,
      p_tag_names: ["#AI", "ai", "growth"],
    });
    expect(save.error).toBeNull();
    const result = save.data as { id: string; duplicate: boolean };
    expect(result.duplicate).toBe(false);

    const { data: post } = await alice.client.from("saved_posts").select("title,notes,collection_id,user_id,post_tags(tag:tags(name))").eq("id", result.id).single();
    expect(post).toMatchObject({ title: "From the extension", notes: "quick note", collection_id: aliceCollection, user_id: alice.id });
    expect((post!.post_tags as { tag: { name: string } }[]).map((t) => t.tag.name).sort()).toEqual(["AI", "growth"]);

    const again = await anon.rpc("api_save_post", { p_token: aliceToken, p_url: LINK(1), p_canonical_key: KEY(1), p_title: "dup" });
    expect(again.data).toEqual({ id: result.id, duplicate: true });

    const found = await anon.rpc("api_find_post", { p_token: aliceToken, p_canonical_key: KEY(1) });
    expect(found.data).toEqual({ id: result.id, title: "From the extension" });
    // Bob's view: nothing.
    expect((await bob.client.from("saved_posts").select("id")).data).toEqual([]);
  });

  it("a token can't write into another user's collection", async () => {
    const r = await anon.rpc("api_save_post", { p_token: aliceToken, p_url: LINK(2), p_canonical_key: KEY(2), p_title: "x", p_collection_id: bobCollection });
    expect(r.error?.code).toBe("23503");
  });

  it("database constraints still apply through the API", async () => {
    const r = await anon.rpc("api_save_post", { p_token: aliceToken, p_url: "javascript:alert(1)", p_canonical_key: "k-evil", p_title: "x" });
    expect(r.error?.code).toBe("23514");
  });

  it("saves links from any website, keeping the short link they came from", async () => {
    const r = await anon.rpc("api_save_post", {
      p_token: aliceToken,
      p_url: "https://example.com/article",
      p_original_url: "https://bit.ly/abc",
      p_canonical_key: `link:example.com/article-${run}`,
      p_title: "An article",
    });
    expect(r.error).toBeNull();
    const id = (r.data as { id: string }).id;
    const { data } = await alice.client.from("saved_posts").select("url,original_url,search_text").eq("id", id).single();
    expect(data).toMatchObject({ url: "https://example.com/article", original_url: "https://bit.ly/abc" });
    expect(data!.search_text).toContain("example.com"); // searchable by site
    // original_url equal to url is not stored twice.
    const same = await anon.rpc("api_save_post", { p_token: aliceToken, p_url: "https://example.com/b", p_original_url: "https://example.com/b", p_canonical_key: `link:b-${run}`, p_title: "B" });
    const { data: b } = await alice.client.from("saved_posts").select("original_url").eq("id", (same.data as { id: string }).id).single();
    expect(b!.original_url).toBeNull();
  });

  it("rate-limits link resolution per token owner", async () => {
    const action = `api.test.${run.replace(/[^a-z]/g, "")}`;
    const call = () => anon.rpc("api_consume_rate_limit", { p_token: aliceToken, p_action: action, p_limit: 2, p_window_seconds: 60 });
    expect((await call()).data).toBe(true);
    expect((await call()).data).toBe(true);
    expect((await call()).data).toBe(false);
    expect((await anon.rpc("api_consume_rate_limit", { p_token: "psk_" + "0".repeat(48), p_action: "api.x", p_limit: 1, p_window_seconds: 1 })).error?.code).toBe("28000");
    expect((await anon.rpc("api_consume_rate_limit", { p_token: aliceToken, p_action: "post.create", p_limit: 1, p_window_seconds: 1 })).error?.code).toBe("22023");
  });

  it("api_create_collection adds to the owner's personal library and reuses an existing name", async () => {
    const made = await anon.rpc("api_create_collection", { p_token: aliceToken, p_name: "  Reading list  ", p_color: "teal" });
    expect(made.error).toBeNull();
    const c = made.data as { id: string; name: string; color: string; existing: boolean };
    expect(c).toMatchObject({ name: "Reading list", color: "teal", existing: false });
    const { data: row } = await admin.from("collections").select("user_id, workspace_id, position").eq("id", c.id).single();
    expect(row).toMatchObject({ user_id: alice.id, workspace_id: null });
    expect(row!.position).toBeGreaterThan(0);

    const again = await anon.rpc("api_create_collection", { p_token: aliceToken, p_name: "READING LIST" });
    expect(again.data).toMatchObject({ id: c.id, existing: true });
    const { count } = await admin.from("collections").select("id", { count: "exact", head: true }).eq("user_id", alice.id).ilike("name", "reading list");
    expect(count).toBe(1);

    // Bob's same-named collection is a different one; the existing check never crosses users.
    await bob.client.from("collections").insert({ name: "Shared name", user_id: bob.id });
    const mine = await anon.rpc("api_create_collection", { p_token: aliceToken, p_name: "Shared name" });
    expect(mine.data).toMatchObject({ existing: false });
    const { data: bobs } = await bob.client.from("collections").select("id").eq("name", "Shared name");
    expect(bobs!.map((b) => b.id)).not.toContain((mine.data as { id: string }).id);
  });

  it("api_create_collection rejects bad names, colours and tokens", async () => {
    for (const name of ["", "   ", "x".repeat(61)]) {
      expect((await anon.rpc("api_create_collection", { p_token: aliceToken, p_name: name })).error?.code).toBe("22023");
    }
    expect((await anon.rpc("api_create_collection", { p_token: aliceToken, p_name: "Neon", p_color: "neon" })).error).not.toBeNull();
    expect((await anon.rpc("api_create_collection", { p_token: "nope", p_name: "Nope" })).error?.code).toBe("28000");
  });

  it("internal helpers are not callable by clients", async () => {
    expect((await anon.rpc("_api_user" as never, { p_token: aliceToken } as never)).error).not.toBeNull();
    expect((await alice.client.rpc("_consume_rate_limit" as never, { p_uid: alice.id, p_action: "x", p_limit: 1, p_window_seconds: 1 } as never)).error).not.toBeNull();
  });

  it("caps tokens at 10 per user", async () => {
    const u = await makeUser("many");
    for (let i = 0; i < 10; i++) expect((await u.client.rpc("create_api_token", { p_name: `t${i}` })).error).toBeNull();
    const eleventh = await u.client.rpc("create_api_token", { p_name: "t10" });
    expect(eleventh.error?.message).toMatch(/token limit/);
  });
});
