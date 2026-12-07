/**
 * Link previews (D-037): saved_posts.preview, written with the saver's own access
 * (RLS in the web app, api_set_post_preview for the extension's token).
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

let admin: SupabaseClient;
let anon: Client;
const users: { id: string; c: Client }[] = [];

async function makeUser(name: string) {
  const email = `lp-${name}-${run}@example.test`;
  const password = `pw-${run}-${name}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient<Database>(URL!, PUB!, opts);
  await c.auth.signInWithPassword({ email, password });
  const u = { id: data.user.id, c };
  users.push(u);
  return u;
}

const PREVIEW = { type: "github", title: "vercel/next.js", github: { owner: "vercel", repo: "next.js", stars: 1 } };

d("link previews", () => {
  let alice: { id: string; c: Client };
  let bob: { id: string; c: Client };
  let aliceToken: string;
  let n = 0;
  const insert = async (who: { id: string; c: Client }) =>
    (await who.c.from("saved_posts").insert({ user_id: who.id, url: `https://example.com/lp-${run}-${++n}`, canonical_key: `lp-${run}-${n}`, title: `Item ${n}` }).select("id,updated_at").single()).data!;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    anon = createClient<Database>(URL!, PUB!, opts);
    alice = await makeUser("alice");
    bob = await makeUser("bob");
    aliceToken = (await alice.c.rpc("create_api_token", { p_name: "Laptop" })).data!;
  });

  afterAll(async () => {
    await Promise.all(users.map((u) => admin?.auth.admin.deleteUser(u.id)));
  });

  it("the owner stores a preview; it isn't an edit (updated_at unchanged)", async () => {
    const p = await insert(alice);
    const { error } = await alice.c.from("saved_posts").update({ preview: PREVIEW, preview_fetched_at: new Date().toISOString() }).eq("id", p.id);
    expect(error).toBeNull();
    const { data } = await alice.c.from("saved_posts").select("preview,preview_fetched_at,updated_at").eq("id", p.id).single();
    expect(data!.preview).toEqual(PREVIEW);
    expect(data!.preview_fetched_at).not.toBeNull();
    expect(data!.updated_at).toBe(p.updated_at);
  });

  it("other users can't write or read someone's preview", async () => {
    const p = await insert(alice);
    await bob.c.from("saved_posts").update({ preview: { type: "website", title: "pwned" } }).eq("id", p.id);
    const { data } = await alice.c.from("saved_posts").select("preview").eq("id", p.id).single();
    expect(data!.preview).toBeNull();
    expect((await bob.c.from("saved_posts").select("preview").eq("id", p.id)).data).toEqual([]);
  });

  it("api_set_post_preview: the token owner's personal items only", async () => {
    const mine = await insert(alice);
    const ok = await anon.rpc("api_set_post_preview", { p_token: aliceToken, p_post_id: mine.id, p_preview: PREVIEW });
    expect(ok.error).toBeNull();
    expect(ok.data).toBe(true);
    const { data } = await alice.c.from("saved_posts").select("preview,updated_at").eq("id", mine.id).single();
    expect(data).toMatchObject({ preview: PREVIEW, updated_at: mine.updated_at });

    const bobs = await insert(bob);
    const denied = await anon.rpc("api_set_post_preview", { p_token: aliceToken, p_post_id: bobs.id, p_preview: PREVIEW });
    expect(denied.data).toBe(false);
    expect((await bob.c.from("saved_posts").select("preview").eq("id", bobs.id).single()).data!.preview).toBeNull();

    expect((await anon.rpc("api_set_post_preview", { p_token: "nope", p_post_id: mine.id, p_preview: PREVIEW })).error?.code).toBe("28000");
  });

  it("a nothing-found result is recorded, so it isn't fetched again on every visit", async () => {
    const p = await insert(alice);
    expect((await anon.rpc("api_set_post_preview", { p_token: aliceToken, p_post_id: p.id, p_preview: null as never })).data).toBe(true);
    const { data } = await alice.c.from("saved_posts").select("preview,preview_fetched_at").eq("id", p.id).single();
    expect(data!.preview).toBeNull();
    expect(data!.preview_fetched_at).not.toBeNull();
  });

  it("only objects of a bounded size are accepted", async () => {
    const p = await insert(alice);
    expect((await alice.c.from("saved_posts").update({ preview: ["not", "an", "object"] }).eq("id", p.id)).error?.code).toBe("23514");
    const huge = { type: "website", description: "x".repeat(40_000) };
    expect((await alice.c.from("saved_posts").update({ preview: huge }).eq("id", p.id)).error?.code).toBe("23514");
  });
});
