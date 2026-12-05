import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getSharedCollection } from "@/server/sharing";
import { SharedCollectionView } from "@/components/shared-collection-view";
import { LeaveCollectionButton } from "@/components/app/shared-client";

export async function generateMetadata({ params }: PageProps<"/shared/[id]">): Promise<Metadata> {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return { title: "Shared collection" };
  const data = await getSharedCollection(id);
  return { title: data?.collection.name ?? "Shared collection" };
}

export default async function SharedCollectionPage({ params }: PageProps<"/shared/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await getSharedCollection(id);
  if (!data) notFound();
  return <SharedCollectionView data={data} actions={<LeaveCollectionButton collectionId={id} name={data.collection.name} />} />;
}
