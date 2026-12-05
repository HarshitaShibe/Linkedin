import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { getInbox } from "@/server/queries";
import { InboxList } from "@/components/app/inbox-list";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage() {
  const { items, total } = await getInbox();
  return (
    <>
      <PageHeader
        title="Inbox"
        description="Newly saved posts that aren't in a collection yet. Suggestions come from how you've organised similar posts: same author, same website, or matching words."
        icon={<Inbox className="h-5 w-5" />}
      />
      <InboxList items={items} total={total} />
    </>
  );
}
