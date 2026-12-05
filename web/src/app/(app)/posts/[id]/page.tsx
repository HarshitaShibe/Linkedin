import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getPost } from "@/server/queries";
import { PostDetail } from "@/components/app/post-detail";
import { getWorkspaceSpace } from "@/server/workspace";

export const metadata: Metadata = { title: "Post" };

export default async function PostPage({ params }: PageProps<"/posts/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const post = await getPost(id);
  if (!post) notFound();
  // Personal posts are only visible to their owner; workspace posts need an editor role.
  const canEdit = post.workspace_id === null || Boolean((await getWorkspaceSpace(post.workspace_id))?.canEdit);
  return <PostDetail post={post} canEdit={canEdit} />;
}
