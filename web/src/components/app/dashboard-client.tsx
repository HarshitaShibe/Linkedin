"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Link2, Plus, Puzzle } from "lucide-react";
import { toast } from "sonner";
import { useLibrary } from "./library-context";
import { Kbd } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";

/** The Overview's main action: paste a link, then finish in the save dialog. */
export function QuickSave() {
  const { openNewPost, space } = useLibrary();
  const [value, setValue] = useState("");
  if (!space.canEdit) return null;

  function open(url: string) {
    openNewPost({ url: url.trim() });
    setValue("");
  }

  return (
    <section aria-labelledby="quick-save-heading" className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <h2 id="quick-save-heading" className="text-[15px] font-semibold tracking-tight">
        Save something worth keeping
      </h2>
      <p className="mt-0.5 text-[13px] text-muted">A LinkedIn post, article, paper, repository or video. Paste its link.</p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          open(value);
        }}
      >
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="url"
            inputMode="url"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text").trim();
              if (/^https?:\/\/\S+$/i.test(text)) {
                e.preventDefault();
                open(text);
              }
            }}
            placeholder="https://www.linkedin.com/posts/…"
            aria-label="Link to save"
            className="h-11 w-full rounded-xl border border-border-strong bg-bg pl-9 pr-3 text-[15px] shadow-sm placeholder:text-faint transition-colors focus:border-accent focus:bg-surface focus:outline-none focus:ring-3 focus:ring-[var(--ring)]"
          />
        </div>
        <Button type="submit" size="lg" aria-keyshortcuts="n">
          <Plus className="h-4 w-4" aria-hidden /> Save
        </Button>
      </form>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
        <span className="inline-flex items-center gap-1.5">
          Press <Kbd>N</Kbd> anywhere to save
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>/</Kbd> to search
        </span>
        <Link href="/settings#extension" className="inline-flex items-center gap-1 hover:text-fg">
          <Puzzle className="h-3 w-3" aria-hidden /> Save from LinkedIn with the browser extension
        </Link>
      </p>
    </section>
  );
}

export function PasswordUpdatedToast() {
  const router = useRouter();
  useEffect(() => {
    toast.success("Password updated", { id: "password-updated" });
    router.replace("/dashboard");
  }, [router]);
  return null;
}

const noopSubscribe = () => () => {};

/** Uses the viewer's local clock (the server runs in UTC). Renders "Welcome back" on the server. */
export function Greeting() {
  const text = useSyncExternalStore(
    noopSubscribe,
    () => {
      const h = new Date().getHours();
      return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    },
    () => "Welcome back",
  );
  return <>{text}</>;
}
