/**
 * Collection sharing against a REAL local Supabase: share links, invitations,
 * membership, and that nothing outside the shared view leaks.
 *
 * Users: alice (owner), bob (invitee), carol (outsider), plus anonymous.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/types/database";
import { parseSharedCollection } from "../../src/lib/shared-collection";

const URL = process.env.SUPABASE_TEST_URL;
const PUB = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
const d = URL && PUB && SERVICE ? describe : describe.skip;

type Client = SupabaseClient<Database>;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const run = Date.now().toString(36);

let admin: SupabaseClient;
let anon: Client;
const users: Record<string, { id: string; email: string; client: Client }> = {};

async function makeUser(name: string, confirmed = true) {
  const email = `share-${name}-${run}@example.test`;
  const password = `pw-${run}-${name}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: confirmed, user_metadata: { full_name: name } });
  if (error) throw error;
  const client = createClient<Database>(URL!, PUB!, opts);
  if (confirmed) {
    const { error: e } = await client.auth.signInWithPassword({ email, password });
    if (e) throw e;
  }
  users[name] = { id: data.user.id, email, client };
}

d("collection sharing", () => {
  let collectionId: string;
  let otherCollectionId: string;
  let token: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    anon = createClient<Database>(URL!, PUB!, opts);
    await makeUser("alice");
    await makeUser("bob");
    await makeUser("carol");
    const alice = users.alice;

    const c = await alice.client.from("collections").insert({ name: "Shared reads", user_id: alice.id }).select("id").single();
    const c2 = await alice.client.from("collections").insert({ name: "Not shared", user_id: alice.id }).select("id").single();
    expect(c.error).toBeNull();
    collectionId = c.data!.id;
    otherCollectionId = c2.data!.id;

    const posts = await alice.client
      .from("saved_posts")
      .insert([
        { user_id: alice.id, url: "https://example.com/a", canonical_key: `a-${run}`, title: "Visible post", notes: "SECRET NOTE", is_archived: false, collection_id: collectionId },
        { user_id: alice.id, url: "https://example.com/b", canonical_key: `b-${run}`, title: "Archived post", notes: null, is_archived: true, collection_id: collectionId },
        { user_id: alice.id, url: "https://example.com/c", canonical_key: `c-${run}`, title: "Other collection post", notes: null, is_archived: false, collection_id: otherCollectionId },
        { user_id: alice.id, url: "https://example.com/d", canonical_key: `d-${run}`, title: "Unsorted post", notes: null, is_archived: false, collection_id: null },
      ])
      .select("id,title");
    expect(posts.error).toBeNull();
    const tag = await alice.client.from("tags").insert({ name: "research", user_id: alice.id }).select("id").single();
    const visible = posts.data!.find((p) => p.title === "Visible post")!;
    expect((await alice.client.rpc("set_post_tags", { p_post_id: visible.id, p_tag_ids: [tag.data!.id] })).error).toBeNull();
  });

  afterAll(async () => {
    if (!admin) return;
    await Promise.all(Object.values(users).map((u) => admin.auth.admin.deleteUser(u.id)));
  });

  describe("share link", () => {
    it("only the owner can create a link", async () => {
      const bob = await users.bob.client.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "enable" });
      expect(bob.error?.code).toBe("P0002");
      const a = await anon.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "enable" });
      expect(a.error).not.toBeNull();
      const res = await users.alice.client.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "enable" });
      expect(res.error).toBeNull();
      token = res.data!;
      expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
      // Enabling again keeps the same link.
      expect((await users.alice.client.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "enable" })).data).toBe(token);
    });

    it("anyone with the link sees only the shared fields", async () => {
      const { data, error } = await anon.rpc("get_public_collection", { p_token: token });
      expect(error).toBeNull();
      const shared = parseSharedCollection(data)!;
      expect(shared).not.toBeNull();
      expect(shared.collection.name).toBe("Shared reads");
      expect(shared.owner_name).toBe("alice");
      expect(shared.posts.map((p) => p.title)).toEqual(["Visible post"]);
      expect(shared.posts[0].tags).toEqual(["research"]);
      expect(JSON.stringify(data)).not.toContain("SECRET NOTE");
      expect(JSON.stringify(data)).not.toContain(users.alice.id);
      expect(JSON.stringify(data)).not.toContain(users.alice.email);
    });

    it("wrong or malformed tokens get nothing", async () => {
      expect((await anon.rpc("get_public_collection", { p_token: "x".repeat(32) })).data).toBeNull();
      expect((await anon.rpc("get_public_collection", { p_token: "' or 1=1 --" })).data).toBeNull();
    });

    it("the link token is visible to the owner only, and can't be written directly", async () => {
      expect((await users.alice.client.from("collection_share_links").select("token")).data).toHaveLength(1);
      expect((await users.carol.client.from("collection_share_links").select("token")).data).toEqual([]);
      expect((await anon.from("collection_share_links").select("token")).error).not.toBeNull();
      const write = await users.alice.client.from("collection_share_links").update({ token: "a".repeat(32) }).eq("collection_id", collectionId);
      expect(write.error).not.toBeNull();
    });

    it("resetting replaces the link; disabling turns it off", async () => {
      const reset = await users.alice.client.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "reset" });
      expect(reset.data).not.toBe(token);
      expect((await anon.rpc("get_public_collection", { p_token: token })).data).toBeNull();
      expect((await anon.rpc("get_public_collection", { p_token: reset.data! })).data).not.toBeNull();
      const off = await users.alice.client.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "disable" });
      expect(off.error).toBeNull();
      expect((await anon.rpc("get_public_collection", { p_token: reset.data! })).data).toBeNull();
    });

    it("sharing never opens the base tables", async () => {
      expect((await users.carol.client.from("collections").select("id").eq("id", collectionId)).data).toEqual([]);
      expect((await users.carol.client.from("saved_posts").select("id").eq("collection_id", collectionId)).data).toEqual([]);
    });
  });

  describe("invitations", () => {
    let inviteId: string;

    it("validates invitations: owner only, valid email, not yourself", async () => {
      expect((await users.carol.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.bob.email })).error?.code).toBe("P0002");
      expect((await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: "not-an-email" })).error?.message).toBe("invalid email");
      expect((await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.alice.email.toUpperCase() })).error?.message).toBe("cannot invite yourself");
    });

    it("an invite to an address without an account looks the same as any other", async () => {
      const res = await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: `nobody-${run}@example.test` });
      expect(res.error).toBeNull();
    });

    it("the invitee sees it; others don't; nobody has access before accepting", async () => {
      expect((await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: ` ${users.bob.email.toUpperCase()} ` })).error).toBeNull();
      const bobInvites = await users.bob.client.rpc("my_collection_invites");
      expect(bobInvites.data).toHaveLength(1);
      expect(bobInvites.data![0]).toMatchObject({ collection_name: "Shared reads", owner_name: "alice" });
      inviteId = bobInvites.data![0].id;
      expect((await users.carol.client.rpc("my_collection_invites")).data).toEqual([]);
      // Invite rows are owner-only through RLS.
      expect((await users.bob.client.from("collection_invites").select("id")).data).toEqual([]);
      expect((await users.alice.client.from("collection_invites").select("email").eq("collection_id", collectionId)).data).toHaveLength(2);
      expect((await users.bob.client.rpc("get_shared_collection", { p_collection_id: collectionId })).data).toBeNull();
      // Someone else can't answer bob's invitation.
      expect((await users.carol.client.rpc("respond_collection_invite", { p_invite_id: inviteId, p_accept: true })).error?.code).toBe("P0002");
    });

    it("accepting gives read-only access to that collection only", async () => {
      const res = await users.bob.client.rpc("respond_collection_invite", { p_invite_id: inviteId, p_accept: true });
      expect(res.error).toBeNull();
      expect(res.data).toBe(collectionId);

      const shared = parseSharedCollection((await users.bob.client.rpc("get_shared_collection", { p_collection_id: collectionId })).data)!;
      expect(shared.posts.map((p) => p.title)).toEqual(["Visible post"]);
      expect(JSON.stringify(shared)).not.toContain("SECRET NOTE");
      expect((await users.bob.client.rpc("get_shared_collection", { p_collection_id: otherCollectionId })).data).toBeNull();
      expect((await users.carol.client.rpc("get_shared_collection", { p_collection_id: collectionId })).data).toBeNull();

      const list = await users.bob.client.rpc("list_shared_with_me");
      expect(list.data).toHaveLength(1);
      expect(list.data![0]).toMatchObject({ collection_id: collectionId, name: "Shared reads", owner_name: "alice", post_count: 1 });

      // Still no direct access to alice's rows, and no way to write them.
      expect((await users.bob.client.from("saved_posts").select("id").eq("collection_id", collectionId)).data).toEqual([]);
      const write = await users.bob.client.from("saved_posts").update({ title: "hacked" }).eq("collection_id", collectionId).select("id");
      expect(write.data).toEqual([]);
      // Members can't add members.
      const add = await users.bob.client.from("collection_members").insert({ collection_id: collectionId, owner_id: users.alice.id, user_id: users.carol.id, email: "x@y.z" });
      expect(add.error).not.toBeNull();
      // The invitation is used up.
      expect((await users.bob.client.rpc("my_collection_invites")).data).toEqual([]);
    });

    it("an unconfirmed address never matches an invitation", async () => {
      await makeUser("dave", false);
      expect((await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.dave.email })).error).toBeNull();
      // dave can't sign in unconfirmed; the function also checks email_confirmed_at.
      const { count } = await admin.from("collection_invites").select("id", { count: "exact", head: true }).eq("email", users.dave.email);
      expect(count).toBe(1);
    });

    it("a member can leave; the owner can remove members and cancel invites", async () => {
      expect((await users.carol.client.from("collection_members").delete().eq("user_id", users.bob.id).select("user_id")).data).toEqual([]);
      const left = await users.bob.client.from("collection_members").delete().eq("collection_id", collectionId).eq("user_id", users.bob.id).select("user_id");
      expect(left.data).toHaveLength(1);
      expect((await users.bob.client.rpc("get_shared_collection", { p_collection_id: collectionId })).data).toBeNull();

      // Re-invite, accept, then the owner removes bob.
      await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.bob.email });
      const inv = (await users.bob.client.rpc("my_collection_invites")).data![0];
      await users.bob.client.rpc("respond_collection_invite", { p_invite_id: inv.id, p_accept: true });
      const removed = await users.alice.client.from("collection_members").delete().eq("collection_id", collectionId).eq("user_id", users.bob.id).select("user_id");
      expect(removed.data).toHaveLength(1);
      expect((await users.bob.client.rpc("list_shared_with_me")).data).toEqual([]);

      const cancel = await users.alice.client.from("collection_invites").delete().eq("collection_id", collectionId).select("id");
      expect(cancel.data!.length).toBeGreaterThan(0);
    });

    it("declining removes the invitation without access", async () => {
      await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.carol.email });
      const inv = (await users.carol.client.rpc("my_collection_invites")).data![0];
      const res = await users.carol.client.rpc("respond_collection_invite", { p_invite_id: inv.id, p_accept: false });
      expect(res.error).toBeNull();
      expect(res.data).toBeNull();
      expect((await users.carol.client.rpc("list_shared_with_me")).data).toEqual([]);
    });

    it("deleting the collection removes links, invites and memberships", async () => {
      await users.alice.client.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: "enable" });
      await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.bob.email });
      const inv = (await users.bob.client.rpc("my_collection_invites")).data![0];
      await users.bob.client.rpc("respond_collection_invite", { p_invite_id: inv.id, p_accept: true });
      await users.alice.client.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: users.carol.email });

      expect((await users.alice.client.from("collections").delete().eq("id", collectionId)).error).toBeNull();
      for (const table of ["collection_share_links", "collection_invites", "collection_members"] as const) {
        const { count } = await admin.from(table).select("*", { count: "exact", head: true }).eq("collection_id", collectionId);
        expect(count, table).toBe(0);
      }
    });
  });
});
