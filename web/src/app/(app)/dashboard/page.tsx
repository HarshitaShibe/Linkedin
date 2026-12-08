import type { Metadata } from "next";
import { getCurrentSpace } from "@/server/workspace";
import Link from "next/link";
import { ArrowRight, Archive, BookOpen, Inbox, Pin, Star } from "lucide-react";
import { getDashboardData } from "@/server/queries";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/queries";
import { PostCard } from "@/components/app/post-card";
import { PreviewBackfill } from "@/components/app/resource-preview";
import { PostsEmptyState } from "@/components/app/post-list";
import { Greeting, PasswordUpdatedToast, QuickSave } from "@/components/app/dashboard-client";
import { SourceIcon } from "@/components/app/source-badge";
import { sourceOfUrl } from "@/lib/source";
import { ColorDot } from "@/components/ui/misc";
import { pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const [{ stats, recent, favorites, collections, pinned, continueReading, inboxCount, inboxPreview }, profile, sp, space] = await Promise.all([getDashboardData(), getProfile(user.id), searchParams, getCurrentSpace()]);
  const firstName = profile?.display_name?.split(" ")[0];

  const summary = [
    { label: pluralize(stats.totalPosts, "item") + " saved", href: "/posts" },
    stats.totalCollections ? { label: pluralize(stats.totalCollections, "collection"), href: "/collections" } : null,
    stats.favoritePosts ? { label: pluralize(stats.favoritePosts, "favorite"), href: "/posts?favorites=1" } : null,
  ].filter((x): x is { label: string; href: string } => Boolean(x));

  return (
    <div className="space-y-10">
      {sp.password === "updated" && <PasswordUpdatedToast />}
      <section>
        <h1 className="text-[26px] font-semibold tracking-tight">
          <Greeting />
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {stats.totalPosts === 0 ? (
            space.type === "workspace" ? `${space.name} is empty. Save the first thing worth keeping.` : "Start with one LinkedIn post you don't want to lose."
          ) : (
            <>
              {space.type === "workspace" ? `${space.name}: ` : ""}
              {summary.map((x, i) => (
                <span key={x.href}>
                  {i > 0 && <span aria-hidden className="px-1.5 text-faint">·</span>}
                  <Link href={x.href} className="hover:text-fg">
                    {x.label}
                  </Link>
                </span>
              ))}
            </>
          )}
        </p>
      </section>

      <QuickSave />

      {inboxCount > 0 && (
        <section aria-labelledby="inbox-heading">
          <SectionHeader id="inbox-heading" title={`Inbox · ${inboxCount}`} href="/inbox" linkLabel="Organise" />
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {inboxPreview.map((p) => (
              <li key={p.id}>
                <Link href={`/posts/${p.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
                  <SourceIcon source={sourceOfUrl(p.url)} className="text-faint" />
                  <span className="min-w-0 flex-1 truncate text-[13.5px]">{p.title}</span>
                  <span className="shrink-0 text-xs text-faint" suppressHydrationWarning>
                    {timeAgo(p.created_at)}
                  </span>
                </Link>
              </li>
            ))}
            {inboxCount > inboxPreview.length && (
              <li>
                <Link href="/inbox" className="flex items-center gap-1.5 px-4 py-2.5 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-fg">
                  <Inbox className="h-3.5 w-3.5" aria-hidden /> {pluralize(inboxCount - inboxPreview.length, "more item")} waiting, each with suggested collections and tags
                </Link>
              </li>
            )}
          </ul>
        </section>
      )}

      {pinned.length > 0 && (
        <section aria-labelledby="pinned-heading">
          <SectionHeader id="pinned-heading" title="Pinned collections" href="/collections" />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pinned.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/collections/${c.id}`}
                  className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-sm transition-colors hover:border-border-strong"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-base">
                    {c.icon || <ColorDot color={c.color} className="h-2.5 w-2.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{c.name}</span>
                    <span className="block text-xs text-faint">{pluralize(c.post_count, "item")}</span>
                  </span>
                  <Pin className="h-3.5 w-3.5 shrink-0 rotate-45 text-faint" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_300px]">
        <section aria-labelledby="recent-heading">
          <SectionHeader id="recent-heading" title="Recently saved" href="/posts" />
          {recent.length === 0 ? (
            <PostsEmptyState filtered={false} />
          ) : (
            <div className="grid gap-3">
              {recent.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
              <PreviewBackfill posts={recent} />
            </div>
          )}
        </section>

        <div className="space-y-10">
          {continueReading.length > 0 && (
            <section aria-labelledby="continue-heading">
              <SectionHeader id="continue-heading" title="Continue reading" href="/posts?sort=recently_opened" />
              <ul className="space-y-1">
                {continueReading.map((p) => (
                  <li key={p.id}>
                    <Link href={`/posts/${p.id}`} className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-surface-2">
                      <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" aria-hidden />
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-[13.5px]">{p.title}</span>
                        <span className="block text-xs text-faint" suppressHydrationWarning>
                          opened {timeAgo(p.last_opened_at)}
                          {p.author_name ? ` · ${p.author_name}` : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="collections-heading">
            <SectionHeader id="collections-heading" title="Recent collections" href="/collections" />
            {collections.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong p-4 text-[13px] text-muted">
                {pinned.length ? "All your collections are pinned above." : "Collections group related posts. Create one from the sidebar."}
              </p>
            ) : (
              <ul className="space-y-1">
                {collections.map((c) => (
                  <li key={c.id}>
                    <Link href={`/collections/${c.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-sm">{c.icon || <ColorDot color={c.color} className="h-2.5 w-2.5" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{c.name}</span>
                        <span className="block text-xs text-faint">
                          {pluralize(c.post_count, "item")}
                          {c.last_accessed_at ? ` · opened ${timeAgo(c.last_accessed_at)}` : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {pinned.length === 0 && collections.length > 0 && (
              <p className="mt-2 px-2 text-xs text-faint">Tip: pin a collection from its page to keep it at the top.</p>
            )}
          </section>

          <section aria-labelledby="favorites-heading">
            <SectionHeader id="favorites-heading" title="Favorites" href="/posts?favorites=1" />
            {favorites.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong p-4 text-[13px] text-muted">Star a post to pin it here.</p>
            ) : (
              <ul className="space-y-1">
                {favorites.map((p) => (
                  <li key={p.id}>
                    <Link href={`/posts/${p.id}`} className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-surface-2">
                      <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" aria-hidden />
                      <span className="line-clamp-2 text-[13.5px]">{p.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {stats.archivedPosts > 0 && (
            <Link href="/posts?archived=1" className="flex items-center gap-2 text-[13px] text-muted hover:text-fg">
              <Archive className="h-3.5 w-3.5" aria-hidden /> {pluralize(stats.archivedPosts, "archived post")}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionHeader({ id, title, href, linkLabel = "View all" }: { id: string; title: string; href: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 id={id} className="text-[15px] font-semibold tracking-tight">
        {title}
      </h2>
      <Link href={href} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
        {linkLabel} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </div>
  );
}
