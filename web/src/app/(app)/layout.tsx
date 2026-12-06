import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { getProfile, inboxCount, listCollections, listTags } from "@/server/queries";
import { LibraryProvider } from "@/components/app/library-context";
import { AppShell } from "@/components/app/app-shell";
import { getCurrentSpace, listMyWorkspaces } from "@/server/workspace";
import type { ClientSpace } from "@/components/app/library-context";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [collections, tags, profile, current, workspaces, inbox] = await Promise.all([listCollections(), listTags(), getProfile(user.id), getCurrentSpace(), listMyWorkspaces(), inboxCount()]);
  // A valid sign-in token for an account that was deleted (tokens live up to an hour): end the session.
  if (!profile) redirect("/auth/session-ended");
  const space: ClientSpace =
    current.type === "personal"
      ? { id: null, name: "Personal", kind: "personal", role: "owner", canEdit: true, canManage: true }
      : { id: current.id, name: current.name, kind: current.kind, role: current.role, canEdit: current.canEdit, canManage: current.canManage };
  return (
    <LibraryProvider
      collections={collections.map(({ id, name, color, icon, post_count, pinned_at }) => ({ id, name, color, icon, post_count, pinned: Boolean(pinned_at) }))}
      tags={tags.map(({ id, name, color }) => ({ id, name, color }))}
      space={space}
      workspaces={workspaces}
      inboxCount={inbox}
    >
      <AppShell user={{ email: user.email, displayName: profile?.display_name ?? null, avatarUrl: profile?.avatar_url ?? null }}>{children}</AppShell>
    </LibraryProvider>
  );
}
