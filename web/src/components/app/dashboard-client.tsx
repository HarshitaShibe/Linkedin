"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FolderPlus, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useLibrary } from "./library-context";
import { CollectionFormDialog } from "./collection-form-dialog";
import { Kbd } from "@/components/ui/misc";

export function DashboardQuickActions() {
  const { openNewPost } = useLibrary();
  const [newCollection, setNewCollection] = useState(false);
  const actions = [
    { label: "Save a post", hint: "Paste a LinkedIn or web link", icon: Plus, kbd: "N", onClick: () => openNewPost() },
    { label: "New collection", hint: "Group related posts", icon: FolderPlus, onClick: () => setNewCollection(true) },
    { label: "Search library", hint: "Titles, notes, authors", icon: Search, kbd: "/", onClick: () => document.getElementById("global-search")?.focus() },
  ];
  return (
    <section aria-label="Quick actions" className="grid gap-3 sm:grid-cols-3">
      {actions.map(({ label, hint, icon: Icon, kbd, onClick }) => (
        <button key={label} onClick={onClick} className="group flex items-center gap-3 rounded-xl border border-dashed border-border-strong p-3.5 text-left transition-colors hover:border-solid hover:bg-surface">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-2 text-muted transition-colors group-hover:bg-fg group-hover:text-bg">
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-medium">{label}</span>
            <span className="block text-xs text-faint">{hint}</span>
          </span>
          {kbd && <span className="hidden sm:inline-flex"><Kbd>{kbd}</Kbd></span>}
        </button>
      ))}
      <CollectionFormDialog open={newCollection} onClose={() => setNewCollection(false)} />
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
