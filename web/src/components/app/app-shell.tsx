"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, FolderPlus, NotebookPen, Hash, Inbox, LayoutGrid, Library, LogOut, Menu, Pin, Plus, Search, Settings, Star, Users, UsersRound, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { ColorDot, Kbd } from "@/components/ui/misc";
import { ThemeToggle } from "./theme-toggle";
import { useLibrary } from "./library-context";
import { CollectionFormDialog } from "./collection-form-dialog";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { signOutAction } from "@/server/actions/auth";
import { cn } from "@/lib/utils";

interface ShellUser {
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

/** Shown while the browser reports no connection; actions fail safely meanwhile. */
function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="border-b border-border bg-amber-50 px-4 py-2 text-center text-[13px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      You&apos;re offline. You can keep browsing what&apos;s loaded; changes will need a connection.
    </div>
  );
}

function isTypingTarget(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return Boolean(t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)));
}

export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const { openNewPost, space } = useLibrary();

  // Close the mobile drawer on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMobileOpen(false);
  }

  // Global shortcuts: "n" = save a post, "/" = search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || document.querySelector("dialog[open]")) return;
      if (e.key === "n") {
        e.preventDefault();
        openNewPost();
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openNewPost]);

  const sidebar = <Sidebar user={user} />;

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-surface/60 lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40 animate-fade-in" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border bg-surface shadow-md animate-pop-in">
            <button className="absolute right-3 top-4 rounded-md p-1 text-muted hover:bg-surface-2" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/80 px-4 backdrop-blur-md sm:px-6">
          <button className="-ml-1 rounded-md p-1.5 text-muted hover:bg-surface-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu className="h-5 w-5" />
          </button>
          <Suspense fallback={<div className="h-9 max-w-md flex-1" />}>
            <GlobalSearch />
          </Suspense>
          {space.canEdit ? (
            <Button onClick={() => openNewPost()} className="ml-auto" aria-keyshortcuts="n">
              <Plus className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Save post</span>
            </Button>
          ) : (
            <span className="ml-auto rounded-md bg-surface-2 px-2 py-1 text-[12px] text-muted">View only</span>
          )}
        </header>
        <OfflineBanner />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const inCollection = pathname.startsWith("/collections/");
  const onPostsPage = pathname === "/posts" || inCollection;
  const current = onPostsPage ? sp.get("q") ?? "" : "";
  const [value, setValue] = useState(current);
  const [synced, setSynced] = useState(current);
  if (synced !== current) {
    setSynced(current);
    setValue(current);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams(onPostsPage ? sp.toString() : "");
    if (value.trim()) params.set("q", value.trim());
    else params.delete("q");
    params.delete("page");
    router.push(`${onPostsPage ? pathname : "/posts"}?${params.toString()}`);
  }

  return (
    <form onSubmit={submit} role="search" className="relative max-w-md flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
      <input
        id="global-search"
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={inCollection ? "Search in this collection…" : "Search titles, notes, authors, links…"}
        aria-label={inCollection ? "Search this collection" : "Search your library"}
        aria-keyshortcuts="/"
        maxLength={500}
        className="h-9 w-full rounded-lg border border-transparent bg-surface-2 pl-9 pr-10 text-sm placeholder:text-faint focus:border-border-strong focus:bg-surface focus:outline-none focus:ring-3 focus:ring-[var(--ring)]"
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:block">
        <Kbd>/</Kbd>
      </span>
    </form>
  );
}

function NavLink({ href, icon, label, count, active, pinned }: { href: string; icon: ReactNode; label: string; count?: number; active: boolean; pinned?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-muted transition-colors hover:bg-surface-2 hover:text-fg",
        active && "bg-surface-2 font-medium text-fg",
      )}
    >
      <span className={cn("text-faint group-hover:text-muted", active && "text-fg")}>{icon}</span>
      <span className="truncate">{label}</span>
      {pinned && (
        <>
          <Pin className="h-3 w-3 shrink-0 rotate-45 text-faint" aria-hidden />
          <span className="sr-only">(pinned)</span>
        </>
      )}
      {count !== undefined && count > 0 && <span className="ml-auto text-xs tabular-nums text-faint">{count}</span>}
    </Link>
  );
}

function Sidebar({ user }: { user: ShellUser }) {
  return (
    <Suspense fallback={null}>
      <SidebarInner user={user} />
    </Suspense>
  );
}

function SidebarInner({ user }: { user: ShellUser }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const { collections, space, inboxCount } = useLibrary();
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const isPosts = pathname === "/posts";
  const fav = sp.get("favorites") === "1";
  const arch = sp.get("archived") === "1";
  const unsorted = sp.get("collection") === "none";

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-2 pt-4">
        <Brand href="/dashboard" />
        <div className="mt-4">
          <WorkspaceSwitcher />
        </div>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-3" aria-label="Main">
        <div className="space-y-0.5">
          <NavLink href="/dashboard" icon={<LayoutGrid className="h-4 w-4" />} label="Overview" active={pathname === "/dashboard"} />
          <NavLink href="/inbox" icon={<Inbox className="h-4 w-4" />} label="Inbox" count={inboxCount} active={pathname === "/inbox"} />
          <NavLink href="/posts" icon={<Library className="h-4 w-4" />} label="Library" active={isPosts && !fav && !arch && !unsorted} />
          <NavLink href="/notes" icon={<NotebookPen className="h-4 w-4" />} label="My Notes" active={pathname === "/notes"} />
          <NavLink href="/posts?favorites=1" icon={<Star className="h-4 w-4" />} label="Favorites" active={isPosts && fav} />
          <NavLink href="/posts?archived=1" icon={<Archive className="h-4 w-4" />} label="Archive" active={isPosts && arch} />
          <NavLink href="/tags" icon={<Hash className="h-4 w-4" />} label="Tags" active={pathname === "/tags"} />
          {space.id ? (
            <NavLink href="/workspace" icon={<UsersRound className="h-4 w-4" />} label="Members & settings" active={pathname === "/workspace"} />
          ) : (
            <NavLink href="/shared" icon={<Users className="h-4 w-4" />} label="Shared with you" active={pathname.startsWith("/shared")} />
          )}
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between px-2.5">
            <Link href="/collections" className="text-[11px] font-semibold uppercase tracking-wider text-faint hover:text-muted">
              Collections
            </Link>
            {space.canEdit && <button
              onClick={() => setNewCollectionOpen(true)}
              className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-fg"
              aria-label="New collection"
              title="New collection"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>}
          </div>
          <div className="space-y-0.5">
            {collections.map((c) => (
              <NavLink
                key={c.id}
                href={`/collections/${c.id}`}
                icon={c.icon ? <span className="inline-flex w-4 justify-center text-[13px] leading-none">{c.icon}</span> : <span className="inline-flex w-4 justify-center"><ColorDot color={c.color} /></span>}
                label={c.name}
                count={c.post_count}
                pinned={c.pinned}
                active={pathname === `/collections/${c.id}`}
              />
            ))}
            <NavLink href="/posts?collection=none" icon={<span className="inline-flex w-4 justify-center"><span className="h-2 w-2 rounded-full border border-faint" /></span>} label="Unsorted" active={isPosts && unsorted} />
            {collections.length === 0 && space.canEdit && (
              <button onClick={() => setNewCollectionOpen(true)} className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-faint hover:bg-surface-2 hover:text-fg">
                <Plus className="h-4 w-4" /> Create a collection
              </button>
            )}
          </div>
        </div>
      </nav>

      <div className="border-t border-border p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
          <Avatar user={user} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{user.displayName || user.email?.split("@")[0] || "You"}</p>
            <p className="truncate text-xs text-faint">{user.email}</p>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 px-1">
          <ThemeToggle />
          <div className="flex items-center gap-0.5">
            <Link href="/settings" aria-label="Settings" title="Settings" className={cn("rounded-md p-1.5 text-faint hover:bg-surface-2 hover:text-fg", pathname === "/settings" && "text-fg")}>
              <Settings className="h-4 w-4" />
            </Link>
            <form action={signOutAction}>
              <button type="submit" aria-label="Sign out" title="Sign out" className="rounded-md p-1.5 text-faint hover:bg-surface-2 hover:text-fg">
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
      <CollectionFormDialog open={newCollectionOpen} onClose={() => setNewCollectionOpen(false)} />
    </div>
  );
}

function Avatar({ user }: { user: ShellUser }) {
  const initial = (user.displayName || user.email || "?").trim().charAt(0).toUpperCase();
  if (user.avatarUrl && /^https:\/\//.test(user.avatarUrl)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-7 w-7 shrink-0 rounded-full border border-border object-cover" />;
  }
  return <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{initial}</span>;
}
