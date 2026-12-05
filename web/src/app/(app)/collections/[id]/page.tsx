import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getCollection, listPosts } from "@/server/queries";
import { touchCollection } from "@/server/actions/collections";
import { parsePostFilters } from "@/lib/validation";
import { FilterBar, PostGrid, PostsEmptyState } from "@/components/app/post-list";
import { CollectionHeader } from "@/components/app/collections-client";

export async function generateMetadata({ params }: PageProps<"/collections/[id]">): Promise<Metadata> {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return { title: "Collection" };
  const c = await getCollection(id);
  return { title: c?.name ?? "Collection" };
}

export default async function CollectionPage({ params, searchParams }: PageProps<"/collections/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const collection = await getCollection(id);
  if (!collection) notFound();

  const filters = { ...parsePostFilters(await searchParams), collection: id };
  const [{ posts, total, page, pageCount }] = await Promise.all([listPosts(filters), touchCollection(id)]);
  const filtered = Boolean(filters.q || filters.tag?.length || filters.favorites);

  return (
    <>
      <CollectionHeader collection={collection} total={total} />
      <FilterBar total={total} hideCollectionFilter />
      <PostGrid posts={posts} page={page} pageCount={pageCount} showCollection={false} emptyState={<PostsEmptyState filtered={filtered} collectionId={id} />} />
    </>
  );
}
