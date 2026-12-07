import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { getNotes } from "@/server/queries";
import { getCurrentSpace } from "@/server/workspace";
import { NotesView } from "@/components/app/notes-view";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "My Notes" };

export default async function NotesPage({ searchParams }: PageProps<"/notes">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  const q = one(sp.q)?.slice(0, 200);
  const rawKind = one(sp.kind);
  const kind = rawKind === "private" || rawKind === "notes" ? rawKind : undefined;
  const space = await getCurrentSpace();
  const { notes, capped } = await getNotes({ q, kind: space.id ? kind : undefined });

  return (
    <>
      <PageHeader
        title="My Notes"
        description={
          space.type === "workspace"
            ? `Your private notes and the team's notes in ${space.name}, newest first.`
            : "Everything you've written about what you saved, newest first."
        }
        icon={<NotebookPen className="h-5 w-5 text-faint" />}
      />
      <NotesView notes={notes} capped={capped} q={q ?? ""} kind={kind ?? null} inWorkspace={space.type === "workspace"} />
    </>
  );
}
