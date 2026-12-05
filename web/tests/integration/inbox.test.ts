/**
 * Smart Inbox state in the database: which saves land in the inbox and what
 * takes them out, for the web app, the extension API and workspaces alike.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/types/database";

const URL = process.env.SUPABASE_TEST_URL;
const PUB = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
const d = URL && PUB && SERVICE ? describe : describe.skip;

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const run = Date.now().toString(36);
let admin: SupabaseClient;
let me: { id: string; c: SupabaseClient<Database> };
let n = 0;
const fresh = () => ({ url: `https://example.com/inbox-${run}-${++n}`, canonical_key: `inbox-${run}-${n}`, title: `Inbox post ${n}` });

d("smart inbox state", () => {
  let collection: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    const email = `inbox-${run}@example.test`;
    const password = `pw-${run}-Secure!`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    const c = createClient<Database>(URL!, PUB!, opts);
    await c.auth.signInWithPassword({ email, password });
    me = { id: data.user.id, c };
    collection = (await c.from("collections").insert({ name: "Filed", user_id: me.id }).select("id").single()).data!.id;
  });

  afterAll(async () => {
    if (me) await admin.auth.admin.deleteUser(me.id);
  });

  const insert = async (extra: Partial<Database["public"]["Tables"]["saved_posts"]["Insert"]> = {}) =>
    (await me.c.from("saved_posts").insert({ user_id: me.id, ...fresh(), ...extra }).select("id,in_inbox").single()).data!;

  it("a post saved without a collection lands in the inbox; with one, it doesn't", async () => {
    expect((await insert()).in_inbox).toBe(true);
    expect((await insert({ collection_id: collection })).in_inbox).toBe(false);
    expect((await insert({ is_archived: true })).in_inbox).toBe(false);
  });

  it("the client can't force a new post out of the inbox, or a filed one into it, on insert", async () => {
    expect((await insert({ in_inbox: false })).in_inbox).toBe(true);
    expect((await insert({ collection_id: collection, in_inbox: true })).in_inbox).toBe(false);
  });

  it("filing into a collection or archiving takes it out; done and undo work", async () => {
    const a = await insert();
    await me.c.from("saved_posts").update({ collection_id: collection }).eq("id", a.id);
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", a.id).single()).data!.in_inbox).toBe(false);

    const b = await insert();
    await me.c.from("saved_posts").update({ is_archived: true }).eq("id", b.id);
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", b.id).single()).data!.in_inbox).toBe(false);

    const c = await insert();
    await me.c.from("saved_posts").update({ in_inbox: false }).eq("id", c.id);
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", c.id).single()).data!.in_inbox).toBe(false);
    await me.c.from("saved_posts").update({ in_inbox: true }).eq("id", c.id);
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", c.id).single()).data!.in_inbox).toBe(true);

    // Changing other fields leaves the inbox state alone.
    await me.c.from("saved_posts").update({ title: "Renamed", is_favorite: true }).eq("id", c.id);
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", c.id).single()).data!.in_inbox).toBe(true);
  });

  it("posts saved from the extension API follow the same rules", async () => {
    const { data: token } = await me.c.rpc("create_api_token", { p_name: "inbox test" });
    const saved = await admin.rpc("api_save_post", { p_token: token, p_url: `https://example.com/api-${run}`, p_canonical_key: `api-${run}`, p_title: "From extension" });
    expect(saved.error).toBeNull();
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", saved.data.id).single()).data!.in_inbox).toBe(true);
    const filed = await admin.rpc("api_save_post", { p_token: token, p_url: `https://example.com/api2-${run}`, p_canonical_key: `api2-${run}`, p_title: "Filed", p_collection_id: collection });
    expect((await me.c.from("saved_posts").select("in_inbox").eq("id", filed.data.id).single()).data!.in_inbox).toBe(false);
  });

  it("each workspace has its own inbox", async () => {
    const ws = (await me.c.rpc("create_workspace", { p_name: `Inbox ws ${run}` })).data!;
    const p = (await me.c.from("saved_posts").insert({ user_id: me.id, workspace_id: ws, ...fresh() }).select("id,in_inbox").single()).data!;
    expect(p.in_inbox).toBe(true);
    const personal = await me.c.from("saved_posts").select("id", { count: "exact", head: true }).is("workspace_id", null).eq("in_inbox", true);
    const team = await me.c.from("saved_posts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("in_inbox", true);
    expect(team.count).toBe(1);
    expect(personal.count).toBeGreaterThan(0);
  });
});
