import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { listMyInvites, listSharedWithMe } from "@/server/sharing";
import { InviteActions } from "@/components/app/shared-client";
import { ColorDot, EmptyState, PageHeader } from "@/components/ui/misc";
import { pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Shared with you" };

export default async function SharedPage() {
  const [invites, shared] = await Promise.all([listMyInvites(), listSharedWithMe()]);
  return (
    <>
      <PageHeader title="Shared with you" description="Collections other people have shared with you. You can view them; only the owner can change them." icon={<Users className="h-5 w-5" />} />

      {invites.length > 0 && (
        <section aria-labelledby="invites-heading" className="mb-8">
          <h2 id="invites-heading" className="mb-3 text-sm font-medium">
            Invitations
          </h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-sm">
                  <span className="font-medium">{i.owner_name}</span> invited you to view <span className="font-medium">“{i.collection_name}”</span>
                  <span className="ml-2 text-[12px] text-faint" suppressHydrationWarning>
                    {timeAgo(i.created_at)}
                  </span>
                </div>
                <InviteActions inviteId={i.id} name={i.collection_name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {shared.length === 0 ? (
        invites.length === 0 && (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Nothing shared with you yet"
            description="When someone invites your email address to a collection, the invitation shows up here."
          />
        )
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Shared collections">
          {shared.map((c) => (
            <li key={c.collection_id}>
              <Link href={`/shared/${c.collection_id}`} className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm hover:border-border-strong">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-lg">{c.icon || <ColorDot color={c.color} className="h-2.5 w-2.5" />}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block text-[13px] text-muted">
                    {c.owner_name} · {pluralize(Number(c.post_count), "post")}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
