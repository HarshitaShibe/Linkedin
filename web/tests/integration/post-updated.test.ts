/**
 * "Last edited" only moves when content changes, and search can sort by it.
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

d("post updated_at", () => {
  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    const email = `updated-${run}@example.test`;
    const password = `pw-${run}-Secure!`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    const c = createClient<Database>(URL!, PUB!, opts);
    await c.auth.signInWithPassword({ email, password });
    me = { id: data.user.id, c };
  });

  afterAll(async () => {
    if (me) await admin.auth.admin.deleteUser(me.id);
  });

  const insert = async (title: string) =>
    (await me.c.from("saved_posts").insert({ user_id: me.id, url: `https://example.com/upd-${run}-${++n}`, canonical_key: `upd-${run}-${n}`, title }).select("id,updated_at").single()).data!;
  const updatedAt = async (id: string) => (await me.c.from("saved_posts").select("updated_at").eq("id", id).single()).data!.updated_at;

  it("opening, reordering and clearing from the inbox don't count as edits", async () => {
    const p = await insert("Bookkeeping only");
    await sleep(20);
    await me.c.from("saved_posts").update({ last_opened_at: new Date().toISOString() }).eq("id", p.id);
    await me.c.from("saved_posts").update({ position: 42 }).eq("id", p.id);
    await me.c.from("saved_posts").update({ in_inbox: false }).eq("id", p.id);
    expect(await updatedAt(p.id)).toBe(p.updated_at);
  });

  it("editing notes, title, favorite or archive does", async () => {
    for (const patch of [{ notes: "a takeaway" }, { title: "Renamed" }, { is_favorite: true }, { is_archived: true }]) {
      const p = await insert("Edited");
      await sleep(20);
      await me.c.from("saved_posts").update(patch).eq("id", p.id);
      expect(new Date(await updatedAt(p.id)).getTime()).toBeGreaterThan(new Date(p.updated_at).getTime());
    }
  });

  it("search can sort by recently updated", async () => {
    const older = await insert(`zebra sorting ${run} one`);
    const newer = await insert(`zebra sorting ${run} two`);
    await sleep(20);
    await me.c.from("saved_posts").update({ notes: "touched" }).eq("id", older.id);
    const { data, error } = await me.c.rpc("search_posts", { p_words: [`zebra`, run], p_sort: "updated" });
    expect(error).toBeNull();
    expect(data!.map((r) => r.id)).toEqual([older.id, newer.id]);
  });
});
