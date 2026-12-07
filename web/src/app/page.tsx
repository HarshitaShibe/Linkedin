import Link from "next/link";
import { Bookmark, FolderOpen, Layers, Lock, Search, StickyNote } from "lucide-react";
import { Brand } from "@/components/brand";
import { buttonClasses } from "@/components/ui/button";
import { APP_NAME, APP_TAGLINE } from "@/lib/site";

const FEATURES = [
  { icon: Bookmark, title: "Save from LinkedIn in a click", body: "Right-click a post with the browser extension, or paste its link. No LinkedIn login and no scraping." },
  { icon: Layers, title: "More than LinkedIn", body: "Articles, research papers, GitHub repositories and YouTube videos live in the same library, filterable by source." },
  { icon: FolderOpen, title: "Collections and tags", body: "File things into collections like “Hiring” or “Thesis”, tag across them, and pin the ones you use most." },
  { icon: Search, title: "Search your own words", body: "Find anything by its title, your notes, the author or the website, not by scrolling a feed." },
  { icon: StickyNote, title: "Your notes stay yours", body: "If a post is deleted later, the title, notes and tags you wrote are still here. We keep the link, not a copy of the post." },
  { icon: Lock, title: "Private by design", body: "We store links and what you write. Post text is never collected, and nothing is tracked." },
];

export default async function LandingPage({ searchParams }: PageProps<"/">) {
  const { account } = await searchParams;
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(50%_55%_at_50%_0%,var(--accent-soft),transparent)] opacity-70" />
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Brand />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonClasses("ghost")}>Sign in</Link>
          <Link href="/signup" className={buttonClasses("primary")}>Get started</Link>
        </nav>
      </header>

      <main>
        {account === "deleted" && (
          <p role="status" className="mx-auto mt-4 max-w-md rounded-lg border border-border bg-surface px-4 py-2.5 text-center text-sm text-muted shadow-sm">
            Your account and all of its data have been deleted.
          </p>
        )}
        <section className="mx-auto max-w-3xl px-6 pb-20 pt-16 text-center sm:pt-24">
          <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-success" /> Free during beta
          </p>
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">{APP_TAGLINE}</h1>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-lg text-muted">
            You find a brilliant LinkedIn post today. Three months later it&apos;s buried. Save it to Postshelf with your notes, alongside the articles, papers and videos worth keeping, and find it again in seconds.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/signup" className={buttonClasses("primary", "lg")}>Start your library</Link>
            <Link href="/login" className={buttonClasses("outline", "lg")}>I have an account</Link>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-24">
          <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-surface p-6">
                <Icon className="h-5 w-5 text-fg" strokeWidth={1.75} aria-hidden />
                <h2 className="mt-4 text-[15px] font-semibold tracking-tight">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-6 text-xs text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {APP_NAME}. Not affiliated with or endorsed by LinkedIn.</p>
          <nav className="flex gap-4">
            <Link href="/privacy" className="hover:text-fg">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
