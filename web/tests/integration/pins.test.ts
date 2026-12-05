/**
 * Pinned collections: pins are personal, limited to collections you can see,
 * and never reveal or change anyone else's view.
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
type U = { id: string; email: string; c: SupabaseClient<Database> };
const u: Record<string, U> = {};
let admin: SupabaseClient;

async function user(name: string) {
  const email = `pins-${name}-${run}@example.test`;
  const password = `pw-${run}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient<Database>(URL!, PUB!, opts);
  await c.auth.signInWithPassword({ email, password });
  u[name] = { id: data.user.id, email, c };
}

const collection = async (who: string, name: string, workspace_id: string | null = null) =>
  (await u[who].c.from("collections").insert({ user_id: u[who].id, name, workspace_id }).select("id").single()).data!.id;

d("collection pins", () => {
  let mine: string;
  let theirs: string;
  let team: string;
  let ws: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    await user("me");
    await user("other");
    mine = await collection("me", "Mine");
    theirs = await collection("other", "Theirs");
    ws = (await u.other.c.rpc("create_workspace", { p_name: `Pins ws ${run}` })).data!;
    team = await collection("other", "Team shelf", ws);
    await u.other.c.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: u.me.email, p_role: "viewer" });
    const invite = (await u.me.c.rpc("my_workspace_invites")).data!.find((i) => i.workspace_id === ws)!;
    await u.me.c.rpc("respond_workspace_invite", { p_invite_id: invite.id, p_accept: true });
  });

  afterAll(async () => {
    for (const x of Object.values(u)) await admin.auth.admin.deleteUser(x.id);
  });

  it("you can pin and unpin your own collection", async () => {
    expect((await u.me.c.from("collection_pins").insert({ collection_id: mine })).error).toBeNull();
    const pins = await u.me.c.from("collection_pins").select("collection_id,user_id");
    expect(pins.data).toEqual([{ collection_id: mine, user_id: u.me.id }]);
    await u.me.c.from("collection_pins").delete().eq("collection_id", mine);
    expect((await u.me.c.from("collection_pins").select("collection_id")).data).toEqual([]);
  });

  it("you can't pin a collection you can't see, or pin on someone else's behalf", async () => {
    expect((await u.me.c.from("collection_pins").insert({ collection_id: theirs })).error?.code).toBe("42501");
    expect((await u.me.c.from("collection_pins").insert({ collection_id: mine, user_id: u.other.id })).error?.code).toBe("42501");
  });

  it("a workspace viewer can pin a team collection; pins stay personal", async () => {
    expect((await u.me.c.from("collection_pins").insert({ collection_id: team })).error).toBeNull();
    // The owner sees none of my pins, and nothing changes for them.
    expect((await u.other.c.from("collection_pins").select("collection_id")).data).toEqual([]);
    // They can't remove my pin either.
    await u.other.c.from("collection_pins").delete().eq("collection_id", team);
    expect((await u.me.c.from("collection_pins").select("collection_id").eq("collection_id", team)).data).toHaveLength(1);
  });

  it("deleting the collection removes its pins", async () => {
    const temp = await collection("me", "Temporary");
    await u.me.c.from("collection_pins").insert({ collection_id: temp });
    await u.me.c.from("collections").delete().eq("id", temp);
    expect((await u.me.c.from("collection_pins").select("collection_id").eq("collection_id", temp)).data).toEqual([]);
  });

  it("at most 50 pins", async () => {
    const ids = (await u.me.c.from("collections").insert(Array.from({ length: 50 }, (_, i) => ({ user_id: u.me.id, name: `Bulk ${i}` }))).select("id")).data!.map((r) => r.id);
    // One pin (the team one) already exists, so 49 more fit and the 50th extra fails.
    for (const id of ids.slice(0, 49)) expect((await u.me.c.from("collection_pins").insert({ collection_id: id })).error).toBeNull();
    expect((await u.me.c.from("collection_pins").insert({ collection_id: ids[49] })).error?.code).toBe("23514");
  });
});
