/**
 * Workspaces against a REAL local Supabase: roles, isolation from personal
 * libraries and from other workspaces, invitations, and integrity rules.
 *
 * owner, admin, editor, viewer are members; outsider is not.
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
const u: Record<string, { id: string; email: string; c: Client }> = {};

async function makeUser(name: string) {
  const email = `ws-${name}-${run}@example.test`;
  const password = `pw-${run}-${name}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  const c = createClient<Database>(URL!, PUB!, opts);
  const { error: e } = await c.auth.signInWithPassword({ email, password });
  if (e) throw e;
  u[name] = { id: data.user.id, email, c };
}

async function join(ws: string, name: string, role: "admin" | "editor" | "viewer", by = "owner") {
  const inv = await u[by].c.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: u[name].email, p_role: role });
  expect(inv.error).toBeNull();
  const mine = await u[name].c.rpc("my_workspace_invites");
  const invite = mine.data!.find((i) => i.workspace_id === ws)!;
  const res = await u[name].c.rpc("respond_workspace_invite", { p_invite_id: invite.id, p_accept: true });
  expect(res.error).toBeNull();
}

const post = (n: number, extra: Record<string, unknown> = {}) => ({
  url: `https://example.com/ws-${run}-${n}`,
  canonical_key: `ws-${run}-${n}`,
  title: `Post ${n}`,
  ...extra,
});

d("workspaces", () => {
  let ws: string;
  let otherWs: string;
  let wsCollection: string;
  let wsPost: string;
  let ownerPersonalCollection: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    for (const n of ["owner", "admin", "editor", "viewer", "outsider"]) await makeUser(n);
    const created = await u.owner.c.rpc("create_workspace", { p_name: "Research team", p_kind: "research" });
    expect(created.error).toBeNull();
    ws = created.data!;
    otherWs = (await u.outsider.c.rpc("create_workspace", { p_name: "Outsider ws" })).data!;
    await join(ws, "admin", "admin");
    await join(ws, "editor", "editor", "admin");
    await join(ws, "viewer", "viewer", "admin");
    ownerPersonalCollection = (await u.owner.c.from("collections").insert({ name: "Owner personal", user_id: u.owner.id }).select("id").single()).data!.id;
    await u.owner.c.from("saved_posts").insert({ user_id: u.owner.id, ...post(1, { notes: "owner private" }) });
  });

  afterAll(async () => {
    if (!admin) return;
    await Promise.all(Object.values(u).map((x) => admin.auth.admin.deleteUser(x.id)));
  });

  it("creates the workspace with the creator as owner", async () => {
    expect((await u.owner.c.rpc("workspace_role", { p_workspace_id: ws })).data).toBe("owner");
    const members = await u.viewer.c.from("workspace_members").select("role").eq("workspace_id", ws);
    expect(members.data!.map((m) => m.role).sort()).toEqual(["admin", "editor", "owner", "viewer"]);
    expect((await u.outsider.c.from("workspaces").select("id").eq("id", ws)).data).toEqual([]);
    expect((await u.outsider.c.from("workspace_members").select("user_id").eq("workspace_id", ws)).data).toEqual([]);
  });

  it("editors add content; it's owned by the workspace owner and records who added it", async () => {
    const c = await u.editor.c.from("collections").insert({ name: "Shared reading", user_id: u.editor.id, workspace_id: ws }).select("id,user_id,created_by").single();
    expect(c.error).toBeNull();
    expect(c.data).toMatchObject({ user_id: u.owner.id, created_by: u.editor.id });
    wsCollection = c.data!.id;
    const p = await u.editor.c
      .from("saved_posts")
      .insert({ user_id: u.editor.id, workspace_id: ws, collection_id: wsCollection, ...post(1, { notes: "team note" }) })
      .select("id,user_id")
      .single();
    // Same link as the owner's personal post: duplicates are per library.
    expect(p.error).toBeNull();
    wsPost = p.data!.id;
    const t = await u.editor.c.from("tags").insert({ name: "ml", user_id: u.editor.id, workspace_id: ws }).select("id").single();
    expect(t.error).toBeNull();
    expect((await u.editor.c.rpc("set_post_tags", { p_post_id: wsPost, p_tag_ids: [t.data!.id] })).error).toBeNull();
    // Duplicate within the workspace is refused.
    const dup = await u.admin.c.from("saved_posts").insert({ user_id: u.admin.id, workspace_id: ws, ...post(1) });
    expect(dup.error?.code).toBe("23505");
  });

  it("every member reads workspace content; outsiders see nothing", async () => {
    for (const n of ["owner", "admin", "editor", "viewer"]) {
      const { data } = await u[n].c.from("saved_posts").select("id,notes").eq("workspace_id", ws);
      expect(data, n).toEqual([{ id: wsPost, notes: "team note" }]);
    }
    expect((await u.outsider.c.from("saved_posts").select("id").eq("id", wsPost)).data).toEqual([]);
    expect((await u.outsider.c.from("collections").select("id").eq("id", wsCollection)).data).toEqual([]);
  });

  it("viewers can't change anything", async () => {
    const v = u.viewer.c;
    expect((await v.from("saved_posts").insert({ user_id: u.viewer.id, workspace_id: ws, ...post(2) })).error).not.toBeNull();
    expect((await v.from("saved_posts").update({ title: "hacked" }).eq("id", wsPost).select("id")).data).toEqual([]);
    expect((await v.from("saved_posts").delete().eq("id", wsPost).select("id")).data).toEqual([]);
    expect((await v.from("collections").insert({ name: "x", user_id: u.viewer.id, workspace_id: ws })).error).not.toBeNull();
    expect((await v.from("tags").insert({ name: "x", user_id: u.viewer.id, workspace_id: ws })).error).not.toBeNull();
    expect((await v.from("workspaces").update({ name: "hacked" }).eq("id", ws).select("id")).data).toEqual([]);
    expect((await v.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: "x@example.test", p_role: "viewer" })).error?.code).toBe("P0002");
  });

  it("outsiders can't write into a workspace", async () => {
    const o = u.outsider.c;
    expect((await o.from("saved_posts").insert({ user_id: u.outsider.id, workspace_id: ws, ...post(3) })).error).not.toBeNull();
    expect((await o.from("saved_posts").update({ title: "hacked" }).eq("id", wsPost).select("id")).data).toEqual([]);
  });

  it("personal libraries stay private, even from workspace co-members", async () => {
    // Only personal rows come back for a personal query, and nobody else sees them.
    const own = await u.owner.c.from("saved_posts").select("notes").is("workspace_id", null);
    expect(own.data).toEqual([{ notes: "owner private" }]);
    for (const n of ["admin", "editor", "viewer"]) {
      expect((await u[n].c.from("collections").select("id").eq("id", ownerPersonalCollection)).data, n).toEqual([]);
      expect((await u[n].c.from("saved_posts").select("id").eq("user_id", u.owner.id).is("workspace_id", null)).data, n).toEqual([]);
    }
    // The owner owns workspace rows, but still can't sneak them into the personal library.
    expect((await u.owner.c.from("saved_posts").update({ workspace_id: null }).eq("id", wsPost)).error).not.toBeNull();
  });

  it("references never cross libraries", async () => {
    // A workspace post can't go into the owner's personal collection, and vice versa.
    const a = await u.owner.c.from("saved_posts").insert({ user_id: u.owner.id, workspace_id: ws, collection_id: ownerPersonalCollection, ...post(4) });
    expect(a.error?.code).toBe("23503");
    const b = await u.owner.c.from("saved_posts").insert({ user_id: u.owner.id, collection_id: wsCollection, ...post(5) });
    expect(b.error).not.toBeNull();
    // Another workspace's rows are out of reach.
    expect((await u.editor.c.from("saved_posts").insert({ user_id: u.editor.id, workspace_id: otherWs, ...post(6) })).error).not.toBeNull();
  });

  it("dashboard_stats counts one library at a time", async () => {
    const personal = (await u.owner.c.rpc("dashboard_stats")).data![0];
    const team = (await u.owner.c.rpc("dashboard_stats", { p_workspace_id: ws })).data![0];
    expect(Number(personal.total_posts)).toBe(1);
    expect(Number(team.total_posts)).toBe(1);
    expect(Number(team.total_collections)).toBe(1);
    expect(Number((await u.viewer.c.rpc("dashboard_stats")).data![0].total_posts)).toBe(0);
  });

  it("role rules: admins manage editors and viewers, only the owner manages admins", async () => {
    expect((await u.admin.c.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: "a2@example.test", p_role: "admin" })).error?.message).toBe("only the owner can add admins");
    expect((await u.admin.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.viewer.id, p_role: "editor" })).error).toBeNull();
    expect((await u.admin.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.viewer.id, p_role: "viewer" })).error).toBeNull();
    expect((await u.admin.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.viewer.id, p_role: "admin" })).error?.message).toBe("not allowed");
    expect((await u.admin.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.owner.id, p_role: "viewer" })).error?.message).toBe("not allowed");
    expect((await u.editor.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.viewer.id, p_role: "editor" })).error?.code).toBe("P0002");
    expect((await u.owner.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.admin.id, p_role: "editor" })).error).toBeNull();
    expect((await u.owner.c.rpc("set_workspace_member_role", { p_workspace_id: ws, p_user_id: u.admin.id, p_role: "admin" })).error).toBeNull();
    // Members can't be added or promoted by writing the table directly.
    expect((await u.admin.c.from("workspace_members").insert({ workspace_id: ws, user_id: u.outsider.id, email: "x@y.z", role: "owner" })).error).not.toBeNull();
    expect((await u.viewer.c.from("workspace_members").update({ role: "owner" }).eq("user_id", u.viewer.id).select("role")).error).not.toBeNull();
  });

  it("invitations: only the invited (confirmed) email sees them; a wrong account can't accept", async () => {
    await u.owner.c.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: u.outsider.email.toUpperCase(), p_role: "viewer" });
    expect((await u.editor.c.rpc("my_workspace_invites")).data).toEqual([]);
    const inv = (await u.outsider.c.rpc("my_workspace_invites")).data!;
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ workspace_name: "Research team", role: "viewer", kind: "research" });
    expect((await u.editor.c.rpc("respond_workspace_invite", { p_invite_id: inv[0].id, p_accept: true })).error?.code).toBe("P0002");
    expect((await u.viewer.c.from("workspace_invites").select("id").eq("workspace_id", ws)).data).toEqual([]);
    expect((await u.admin.c.from("workspace_invites").select("id").eq("workspace_id", ws)).data).toHaveLength(1);
    // Declining gives no access.
    expect((await u.outsider.c.rpc("respond_workspace_invite", { p_invite_id: inv[0].id, p_accept: false })).data).toBeNull();
    expect((await u.outsider.c.rpc("workspace_role", { p_workspace_id: ws })).data).toBeNull();
    // Inviting an existing member is reported.
    expect((await u.owner.c.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: u.editor.email, p_role: "viewer" })).error?.message).toBe("already a member");
  });

  it("removing, leaving, and the owner staying", async () => {
    expect((await u.editor.c.rpc("remove_workspace_member", { p_workspace_id: ws, p_user_id: u.viewer.id })).error?.message).toBe("not allowed");
    expect((await u.admin.c.rpc("remove_workspace_member", { p_workspace_id: ws, p_user_id: u.owner.id })).error?.message).toContain("owner");
    expect((await u.owner.c.rpc("remove_workspace_member", { p_workspace_id: ws, p_user_id: u.owner.id })).error?.message).toContain("owner");
    expect((await u.viewer.c.rpc("remove_workspace_member", { p_workspace_id: ws, p_user_id: u.viewer.id })).error).toBeNull();
    expect((await u.viewer.c.from("saved_posts").select("id").eq("id", wsPost)).data).toEqual([]);
    expect((await u.admin.c.rpc("remove_workspace_member", { p_workspace_id: ws, p_user_id: u.editor.id })).error).toBeNull();
    expect((await u.editor.c.from("saved_posts").select("id").eq("id", wsPost)).data).toEqual([]);
  });

  it("content added by a member who deletes their account stays in the workspace", async () => {
    await join(ws, "editor", "editor");
    const p = await u.editor.c.from("saved_posts").insert({ user_id: u.editor.id, workspace_id: ws, ...post(7) }).select("id").single();
    expect(p.error).toBeNull();
    expect((await u.editor.c.rpc("delete_my_account")).error).toBeNull();
    const kept = await u.owner.c.from("saved_posts").select("id,created_by").eq("id", p.data!.id).single();
    expect(kept.data).toEqual({ id: p.data!.id, created_by: null });
    delete u.editor;
  });

  it("only the owner can delete the workspace, which removes all its content", async () => {
    expect((await u.admin.c.from("workspaces").delete().eq("id", ws).select("id")).data).toEqual([]);
    expect((await u.owner.c.from("workspaces").delete().eq("id", ws).select("id")).data).toHaveLength(1);
    for (const table of ["saved_posts", "collections", "tags", "post_tags", "workspace_members", "workspace_invites"] as const) {
      const { count } = await admin.from(table).select("*", { count: "exact", head: true }).eq("workspace_id", ws);
      expect(count, table).toBe(0);
    }
    // The owner's personal library is untouched.
    expect((await u.owner.c.from("saved_posts").select("id").is("workspace_id", null)).data).toHaveLength(1);
  });
});
