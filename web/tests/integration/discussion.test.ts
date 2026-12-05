/**
 * Private notes and workspace discussion: who can read, write, edit and delete.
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
  const email = `disc-${name}-${run}@example.test`;
  const password = `pw-${run}-Secure!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient<Database>(URL!, PUB!, opts);
  await c.auth.signInWithPassword({ email, password });
  u[name] = { id: data.user.id, email, c };
}

async function join(ws: string, name: string, role: "admin" | "editor" | "viewer") {
  expect((await u.owner.c.rpc("invite_to_workspace", { p_workspace_id: ws, p_email: u[name].email, p_role: role })).error).toBeNull();
  const invite = (await u[name].c.rpc("my_workspace_invites")).data!.find((i) => i.workspace_id === ws)!;
  expect((await u[name].c.rpc("respond_workspace_invite", { p_invite_id: invite.id, p_accept: true })).error).toBeNull();
}

d("private notes and discussion", () => {
  let ws: string;
  let otherWs: string;
  let post: string;
  let personalPost: string;

  beforeAll(async () => {
    admin = createClient(URL!, SERVICE!, opts);
    for (const n of ["owner", "editor", "viewer", "outsider"]) await user(n);
    ws = (await u.owner.c.rpc("create_workspace", { p_name: `Disc ${run}` })).data!;
    otherWs = (await u.outsider.c.rpc("create_workspace", { p_name: `Other ${run}` })).data!;
    await join(ws, "editor", "editor");
    await join(ws, "viewer", "viewer");
    post = (
      await u.owner.c
        .from("saved_posts")
        .insert({ user_id: u.owner.id, workspace_id: ws, url: `https://example.com/disc-${run}`, canonical_key: `disc-${run}`, title: "Team paper" })
        .select("id")
        .single()
    ).data!.id;
    personalPost = (
      await u.owner.c.from("saved_posts").insert({ user_id: u.owner.id, url: `https://example.com/mine-${run}`, canonical_key: `mine-${run}`, title: "Mine" }).select("id").single()
    ).data!.id;
  });

  afterAll(async () => {
    for (const x of Object.values(u)) await admin.auth.admin.deleteUser(x.id);
  });

  describe("private notes", () => {
    it("each member keeps their own; nobody else can read them", async () => {
      expect((await u.viewer.c.from("post_private_notes").insert({ post_id: post, body: "viewer's thought" })).error).toBeNull();
      expect((await u.editor.c.from("post_private_notes").insert({ post_id: post, body: "editor's thought" })).error).toBeNull();
      expect((await u.viewer.c.from("post_private_notes").select("body")).data).toEqual([{ body: "viewer's thought" }]);
      expect((await u.owner.c.from("post_private_notes").select("body")).data).toEqual([]);
      expect((await u.outsider.c.from("post_private_notes").select("body")).data).toEqual([]);
    });

    it("can't be written for someone else, on a post you can't see, or on a personal post", async () => {
      expect((await u.viewer.c.from("post_private_notes").insert({ post_id: post, body: "x", user_id: u.editor.id })).error?.code).toBe("42501");
      expect((await u.outsider.c.from("post_private_notes").insert({ post_id: post, body: "x" })).error?.code).toBe("42501");
      expect((await u.owner.c.from("post_private_notes").insert({ post_id: personalPost, body: "x" })).error?.code).toBe("42501");
    });

    it("others can't change or delete yours", async () => {
      await u.editor.c.from("post_private_notes").update({ body: "hijacked" }).eq("post_id", post).eq("user_id", u.viewer.id);
      await u.owner.c.from("post_private_notes").delete().eq("post_id", post);
      expect((await u.viewer.c.from("post_private_notes").select("body")).data).toEqual([{ body: "viewer's thought" }]);
    });
  });

  describe("discussion", () => {
    let editorComment: string;

    it("editors comment; author and workspace come from the database", async () => {
      const res = await u.editor.c
        .from("post_comments")
        .insert({ post_id: post, body: "Worth discussing on Friday", workspace_id: otherWs, author_id: u.owner.id })
        .select("id,author_id,workspace_id")
        .single();
      expect(res.error).toBeNull();
      expect(res.data).toMatchObject({ author_id: u.editor.id, workspace_id: ws });
      editorComment = res.data!.id;
    });

    it("every member reads it; outsiders don't", async () => {
      for (const n of ["owner", "editor", "viewer"]) {
        expect((await u[n].c.from("post_comments").select("body").eq("post_id", post)).data).toEqual([{ body: "Worth discussing on Friday" }]);
      }
      expect((await u.outsider.c.from("post_comments").select("body").eq("post_id", post)).data).toEqual([]);
    });

    it("viewers and outsiders can't comment; nobody can comment on a personal post", async () => {
      expect((await u.viewer.c.from("post_comments").insert({ post_id: post, body: "hi", workspace_id: ws })).error?.code).toBe("42501");
      expect((await u.outsider.c.from("post_comments").insert({ post_id: post, body: "hi", workspace_id: ws })).error).not.toBeNull();
      expect((await u.owner.c.from("post_comments").insert({ post_id: personalPost, body: "hi", workspace_id: ws })).error?.code).toBe("23514");
    });

    it("only the author edits (edited time is set); other fields are frozen", async () => {
      await u.owner.c.from("post_comments").update({ body: "owner rewrote it" }).eq("id", editorComment);
      expect((await u.editor.c.from("post_comments").select("body,edited_at").eq("id", editorComment).single()).data).toEqual({ body: "Worth discussing on Friday", edited_at: null });
      expect((await u.editor.c.from("post_comments").update({ body: "Worth discussing on Monday" }).eq("id", editorComment)).error).toBeNull();
      const after = (await u.editor.c.from("post_comments").select("body,edited_at,author_id").eq("id", editorComment).single()).data!;
      expect(after.body).toBe("Worth discussing on Monday");
      expect(after.edited_at).not.toBeNull();
      expect(after.author_id).toBe(u.editor.id);
      // Only the text column can be updated at all.
      expect((await u.editor.c.from("post_comments").update({ author_id: u.owner.id } as never).eq("id", editorComment)).error?.code).toBe("42501");
    });

    it("a viewer can't delete it; the owner (admin) can", async () => {
      await u.viewer.c.from("post_comments").delete().eq("id", editorComment);
      expect((await u.owner.c.from("post_comments").select("id").eq("id", editorComment)).data).toHaveLength(1);
      const del = await u.owner.c.from("post_comments").delete().eq("id", editorComment).select("id");
      expect(del.data).toHaveLength(1);
    });

    it("authors can delete their own comment", async () => {
      const c = (await u.editor.c.from("post_comments").insert({ post_id: post, body: "temp", workspace_id: ws }).select("id").single()).data!;
      expect((await u.editor.c.from("post_comments").delete().eq("id", c.id).select("id")).data).toHaveLength(1);
    });

    it("blank comments are refused", async () => {
      expect((await u.editor.c.from("post_comments").insert({ post_id: post, body: "   ", workspace_id: ws })).error?.code).toBe("23514");
    });
  });

  it("leaving the workspace removes your private notes there and your access to the discussion", async () => {
    await u.editor.c.from("post_comments").insert({ post_id: post, body: "before leaving", workspace_id: ws });
    const remove = await u.owner.c.rpc("remove_workspace_member", { p_workspace_id: ws, p_user_id: u.editor.id });
    expect(remove.error).toBeNull();
    expect((await u.editor.c.from("post_private_notes").select("body")).data).toEqual([]);
    expect((await u.editor.c.from("post_comments").select("id").eq("post_id", post)).data).toEqual([]);
    // The comment stays with the team's discussion.
    expect((await u.owner.c.from("post_comments").select("body").eq("post_id", post)).data).toEqual([{ body: "before leaving" }]);
  });
});
