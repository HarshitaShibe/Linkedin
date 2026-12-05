import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getPost } from "@/server/queries";
import { PostDetail } from "@/components/app/post-detail";

export const metadata: Metadata = { title: "Post" };

export default async function PostPage({ params }: PageProps<"/posts/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const post = await getPost(id);
  if (!post) notFound();
  return <PostDetail post={post} />;
}
