import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { listMyInvites, listSharedWithMe } from "@/server/sharing";
import { InviteActions, WorkspaceInviteActions } from "@/components/app/shared-client";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL, ROLE_LABEL, type WorkspaceKind, type WorkspaceRole } from "@/lib/workspaces";
import { ColorDot, EmptyState, PageHeader } from "@/components/ui/misc";
import { pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Shared with you" };

export default async function SharedPage() {
  const supabase = await createClient();
  const [invites, shared, wsInvites] = await Promise.all([listMyInvites(), listSharedWithMe(), supabase.rpc("my_workspace_invites").then((r) => r.data ?? [])]);
  return (
    <>
      <PageHeader title="Shared with you" description="Invitations to workspaces, and collections other people have shared with you." icon={<Users className="h-5 w-5" />} />

      {wsInvites.length > 0 && (
        <section aria-labelledby="ws-invites-heading" className="mb-8">
          <h2 id="ws-invites-heading" className="mb-3 text-sm font-medium">
            Workspace invitations
          </h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {wsInvites.map((i) => (
              <li key={i.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-sm">
                  <span className="font-medium">{i.invited_by_name}</span> invited you to the {KIND_LABEL[i.kind as WorkspaceKind].toLowerCase()} workspace{" "}
                  <span className="font-medium">“{i.workspace_name}”</span> as {ROLE_LABEL[i.role as WorkspaceRole].toLowerCase()}
                </div>
                <WorkspaceInviteActions inviteId={i.id} name={i.workspace_name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {invites.length > 0 && (
        <section aria-labelledby="invites-heading" className="mb-8">
          <h2 id="invites-heading" className="mb-3 text-sm font-medium">
            Collection invitations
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
        invites.length === 0 && wsInvites.length === 0 && (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Nothing shared with you yet"
            description="When someone invites your email address to a workspace or a collection, the invitation shows up here."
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
