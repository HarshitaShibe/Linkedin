import type { ReactNode } from "react";
import { requireUser } from "@/server/auth";
import { getProfile, listCollections, listTags } from "@/server/queries";
import { LibraryProvider } from "@/components/app/library-context";
import { AppShell } from "@/components/app/app-shell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [collections, tags, profile] = await Promise.all([listCollections(), listTags(), getProfile(user.id)]);
  return (
    <LibraryProvider
      collections={collections.map(({ id, name, color, icon, post_count }) => ({ id, name, color, icon, post_count }))}
      tags={tags.map(({ id, name, color }) => ({ id, name, color }))}
    >
      <AppShell user={{ email: user.email, displayName: profile?.display_name ?? null, avatarUrl: profile?.avatar_url ?? null }}>{children}</AppShell>
    </LibraryProvider>
  );
}
