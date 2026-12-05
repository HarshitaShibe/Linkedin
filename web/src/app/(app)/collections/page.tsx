import type { Metadata } from "next";
import { listCollections } from "@/server/queries";
import { PageHeader } from "@/components/ui/misc";
import { CollectionsGrid, NewCollectionButton } from "@/components/app/collections-client";

export const metadata: Metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const collections = await listCollections();
  return (
    <>
      <PageHeader title="Collections" description="Group related posts so they're easy to come back to." actions={<NewCollectionButton />} />
      <CollectionsGrid collections={collections} />
    </>
  );
}
