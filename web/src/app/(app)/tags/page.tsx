import type { Metadata } from "next";
import { listTags } from "@/server/queries";
import { PageHeader } from "@/components/ui/misc";
import { TagsManager } from "@/components/app/tags-manager";

export const metadata: Metadata = { title: "Tags" };

export default async function TagsPage() {
  const tags = await listTags();
  return (
    <>
      <PageHeader title="Tags" description="Label posts across collections. Click a tag to see its posts." />
      <TagsManager tags={tags} />
    </>
  );
}
