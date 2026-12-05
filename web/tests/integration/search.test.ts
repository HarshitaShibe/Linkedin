/**
 * Advanced search (search_posts) against a REAL local Supabase: ranking,
 * stemming, every operator, library scoping, and RLS.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/types/database";

const URL = process.env.SUPABASE_TEST_URL;
const PUB = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
const d = URL && PUB && SERVICE ? describe : describe.skip;

type Client = SupabaseClient<Database>;
type Args = Database["public"]["Functions"]["search_posts"]["Args"];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const run = Date.now().toString(36);
let admin: SupabaseClient;
const users: Record<string, { id: string; c: Client }> = {};
const ids: Record<string, string> = {};

async function makeUser(name: string) {
  const email = `search-${name}-${run}@example.test`;
  const password = `pw-${run}-${name}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient<Database>(URL!, PUB!, opts);
  await c.auth.signInWithPassword({ email, password });
  users[name] = { id: data.user.id, c };
}

async function search(args: Partial<Args>, who = "me") {
  const { data, error } = await users[who].c.rpc("search_posts", args as Args);
  if (error) throw error;
  const byId = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
  return (data ?? []).map((r) => byId[r.id] ?? r.id);
}

d("advanced search", () => {
  let ws: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    await makeUser("me");
    await makeUser("other");
    const me = users.me;
    const growth = (await me.c.from("collections").insert({ name: "Growth ideas", user_id: me.id }).select("id").single()).data!.id;
    const ai = (await me.c.from("tags").insert({ name: "AI", user_id: me.id }).select("id").single()).data!.id;
    const add = async (key: string, row: Partial<Database["public"]["Tables"]["saved_posts"]["Insert"]>, tagIds: string[] = []) => {
      const { data, error } = await me.c
        .from("saved_posts")
        .insert({ user_id: me.id, canonical_key: `${key}-${run}`, url: `https://example.com/${key}`, title: key, ...row })
        .select("id")
        .single();
      if (error) throw error;
      ids[key] = data.id;
      if (tagIds.length) await me.c.rpc("set_post_tags", { p_post_id: data.id, p_tag_ids: tagIds });
    };
    await add("pricing", { title: "Pricing experiments that worked", description: "Five tests", author_name: "Jane Doe", collection_id: growth, is_favorite: true });
    await add("notes", { title: "Weekly links", notes: "Great idea about pricing pages", url: "https://arxiv.org/abs/123" }, [ai]);
    await add("archived", { title: "Old pricing memo", is_archived: true });
    await add("email", { title: "Cold email templates", description: "Outreach for hiring", url: "https://blog.github.com/x", original_url: "https://bit.ly/abc", author_name: "Sam" });
    await add("model", { title: "Large language models", author_name: "Jane Doe" }, [ai]);
    await admin.from("saved_posts").update({ created_at: "2026-01-15T10:00:00Z" }).eq("id", ids.email);
    ws = (await me.c.rpc("create_workspace", { p_name: `Search ws ${run}` })).data!;
    await me.c.from("saved_posts").insert({ user_id: me.id, workspace_id: ws, canonical_key: `ws-${run}`, url: "https://example.com/ws", title: "Pricing in the workspace" });
    await users.other.c.from("saved_posts").insert({ user_id: users.other.id, canonical_key: `o-${run}`, url: "https://example.com/o", title: "Other user's pricing" });
  });

  afterAll(async () => {
    if (!admin) return;
    await Promise.all(Object.values(users).map((u) => admin.auth.admin.deleteUser(u.id)));
  });

  it("finds words anywhere, by stem, and ranks title matches first", async () => {
    expect(await search({ p_words: ["pricing"] })).toEqual(["pricing", "notes"]);
    expect(await search({ p_words: ["experiment"] })).toEqual(["pricing"]); // stem: experiments
    expect(await search({ p_words: ["pric"] })).toEqual(["pricing", "notes"]); // partial word
    expect(await search({ p_words: ["arxiv"] })).toEqual(["notes"]); // link
    expect(await search({ p_words: ["pricing", "idea"] })).toEqual(["notes"]); // all words
  });

  it("phrases, exclusions, title and notes", async () => {
    expect(await search({ p_phrases: ["cold email"] })).toEqual(["email"]);
    expect(await search({ p_phrases: ["email cold"] })).toEqual([]);
    expect(await search({ p_words: ["pricing"], p_exclude: ["idea"] })).toEqual(["pricing"]);
    expect(await search({ p_title: ["pricing"] })).toEqual(["pricing"]);
    expect(await search({ p_notes: ["pricing"] })).toEqual(["notes"]);
  });

  it("authors, sites, tags and collections", async () => {
    expect((await search({ p_authors: ["jane"] })).sort()).toEqual(["model", "pricing"]);
    expect(await search({ p_sites: ["github.com"] })).toEqual(["email"]); // subdomain
    expect(await search({ p_sites: ["hub.com"] })).toEqual([]);
    expect((await search({ p_tag_names: ["ai"] })).sort()).toEqual(["model", "notes"]);
    expect(await search({ p_tag_names: ["ai"], p_words: ["models"] })).toEqual(["model"]);
    expect(await search({ p_collection_names: ["growth ideas"] })).toEqual(["pricing"]);
    expect((await search({ p_unsorted: true })).length).toBe(3);
  });

  it("is:, has:, dates and archive scope", async () => {
    expect(await search({ p_favorite: true })).toEqual(["pricing"]);
    expect(await search({ p_words: ["pricing"], p_archived: "only" })).toEqual(["archived"]);
    expect((await search({ p_words: ["pricing"], p_archived: "include" })).sort()).toEqual(["archived", "notes", "pricing"]);
    expect(await search({ p_has: ["notes"] })).toEqual(["notes"]);
    expect(await search({ p_has: ["shortlink"] })).toEqual(["email"]);
    expect((await search({ p_has: ["tags"] })).sort()).toEqual(["model", "notes"]);
    expect(await search({ p_before: "2026-01-15" })).toEqual(["email"]); // inclusive day
    expect(await search({ p_after: "2026-01-16", p_words: ["email"] })).toEqual([]);
  });

  it("sorting and paging, with the total", async () => {
    const { data } = await users.me.c.rpc("search_posts", { p_sort: "title", p_limit: 2 } as Args);
    expect(data!.map((r) => r.id)).toEqual([ids.email, ids.model]);
    expect(Number(data![0].total)).toBe(4);
    const page2 = await users.me.c.rpc("search_posts", { p_sort: "title", p_limit: 2, p_offset: 2 } as Args);
    expect(page2.data!.map((r) => r.id)).toEqual([ids.pricing, ids.notes]);
  });

  it("searches one library, and never other people's posts", async () => {
    expect(await search({ p_words: ["workspace"] })).toEqual([]);
    expect((await search({ p_workspace_id: ws, p_words: ["pricing"] })).length).toBe(1);
    expect(await search({ p_words: ["other"] })).toEqual([]);
    expect(await search({ p_words: ["pricing"] }, "other")).toHaveLength(1); // only their own
    expect((await createClient<Database>(URL!, PUB!, opts).rpc("search_posts", { p_words: ["pricing"] } as Args)).error).not.toBeNull();
  });

  it("treats LIKE wildcards in input as text", async () => {
    expect(await search({ p_words: ["%"] })).toEqual([]);
    expect(await search({ p_words: ["_"] })).toEqual([]);
  });
});
