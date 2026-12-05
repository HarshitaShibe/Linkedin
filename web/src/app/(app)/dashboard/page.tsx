import type { Metadata } from "next";
import { getCurrentSpace } from "@/server/workspace";
import Link from "next/link";
import { ArrowRight, Archive, BookOpen, Folder, Hash, Inbox, Pin, Star } from "lucide-react";
import { getDashboardData } from "@/server/queries";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/queries";
import { PostCard } from "@/components/app/post-card";
import { PostsEmptyState } from "@/components/app/post-list";
import { DashboardQuickActions, Greeting, PasswordUpdatedToast } from "@/components/app/dashboard-client";
import { ColorDot } from "@/components/ui/misc";
import { pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const [{ stats, recent, favorites, collections, pinned, continueReading, inboxCount }, profile, sp, space] = await Promise.all([getDashboardData(), getProfile(user.id), searchParams, getCurrentSpace()]);
  const firstName = profile?.display_name?.split(" ")[0];

  const statCards = [
    { label: "Saved posts", value: stats.totalPosts, href: "/posts", icon: Inbox },
    { label: "Collections", value: stats.totalCollections, href: "/collections", icon: Folder },
    { label: "Favorites", value: stats.favoritePosts, href: "/posts?favorites=1", icon: Star },
    { label: "Tags", value: stats.totalTags, href: "/tags", icon: Hash },
  ];

  return (
    <div className="space-y-10">
      {sp.password === "updated" && <PasswordUpdatedToast />}
      <section>
        <h1 className="text-[22px] font-semibold tracking-tight">
          <Greeting />
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {space.type === "workspace"
            ? `${space.name}: ${stats.totalPosts === 0 ? "nothing saved yet." : `${pluralize(stats.totalPosts, "post")} saved together.`}`
            : stats.totalPosts === 0
              ? "Let's start building your library."
              : `You've kept ${pluralize(stats.totalPosts, "post")} worth coming back to.`}
        </p>
      </section>

      <section aria-label="Overview" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map(({ label, value, href, icon: Icon }) => (
          <Link key={label} href={href} className="group rounded-xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-border-strong">
            <div className="flex items-center justify-between text-[13px] text-muted">
              {label}
              <Icon className="h-4 w-4 text-faint transition-colors group-hover:text-fg" aria-hidden />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value.toLocaleString("en-US")}</p>
          </Link>
        ))}
      </section>

      <DashboardQuickActions />

      {inboxCount > 0 && (
        <Link
          href="/inbox"
          className="group -mt-4 flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-sm transition-colors hover:border-border-strong"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Inbox className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-[13.5px]">
            <span className="font-medium">{pluralize(inboxCount, "new post")} to organise</span>
            <span className="block text-xs text-faint">Your Inbox suggests a collection and tags for each one.</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[13px] text-muted group-hover:text-fg">
            Open Inbox <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        </Link>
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
                    <span className="block text-xs text-faint">{pluralize(c.post_count, "post")}</span>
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
                          {pluralize(c.post_count, "post")}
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

function SectionHeader({ id, title, href }: { id: string; title: string; href: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 id={id} className="text-[13px] font-semibold uppercase tracking-wider text-faint">
        {title}
      </h2>
      <Link href={href} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
        View all <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </div>
  );
}
