"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { CollectionWithCount, PostWithRelations, Tag } from "@/server/queries";
import { toast } from "sonner";
import { PostFormDialog } from "./post-form-dialog";
import type { WorkspaceKind, WorkspaceRole } from "@/lib/workspaces";

/** The library being shown: personal (id null) or a workspace, with the user's role in it. */
export interface ClientSpace {
  id: string | null;
  name: string;
  kind: WorkspaceKind | "personal";
  role: WorkspaceRole;
  canEdit: boolean;
  canManage: boolean;
}
export interface WorkspaceOption {
  id: string;
  name: string;
  kind: WorkspaceKind;
  role: WorkspaceRole;
}

export type CollectionOption = Pick<CollectionWithCount, "id" | "name" | "color" | "icon" | "post_count"> & { pinned?: boolean };

interface LibraryContextValue {
  collections: CollectionOption[];
  tags: Tag[];
  space: ClientSpace;
  workspaces: WorkspaceOption[];
  inboxCount: number;
  openNewPost: (defaults?: { collectionId?: string | null; url?: string }) => void;
  openEditPost: (post: PostWithRelations) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used inside <LibraryProvider>");
  return ctx;
}

type DialogState =
  | { mode: "closed" }
  | { mode: "new"; collectionId: string | null; url: string; key: number }
  | { mode: "edit"; post: PostWithRelations; key: number };

const VIEW_ONLY = "You have view-only access to this workspace.";

export function LibraryProvider({
  collections,
  tags,
  space,
  workspaces,
  inboxCount = 0,
  children,
}: {
  collections: CollectionOption[];
  tags: Tag[];
  space: ClientSpace;
  workspaces: WorkspaceOption[];
  inboxCount?: number;
  children: ReactNode;
}) {
  const [dialog, setDialog] = useState<DialogState>({ mode: "closed" });
  const canEdit = space.canEdit;

  const openNewPost = useCallback(
    (defaults?: { collectionId?: string | null; url?: string }) => {
      if (!canEdit) return void toast.error(VIEW_ONLY);
      setDialog({ mode: "new", collectionId: defaults?.collectionId ?? null, url: defaults?.url ?? "", key: Date.now() });
    },
    [canEdit],
  );
  const openEditPost = useCallback((post: PostWithRelations) => setDialog({ mode: "edit", post, key: Date.now() }), []);

  const value = useMemo(
    () => ({ collections, tags, space, workspaces, inboxCount, openNewPost, openEditPost }),
    [collections, tags, space, workspaces, inboxCount, openNewPost, openEditPost],
  );

  return (
    <LibraryContext.Provider value={value}>
      {children}
      <PostFormDialog
        key={dialog.mode === "closed" ? "closed" : dialog.key}
        open={dialog.mode !== "closed"}
        onClose={() => setDialog({ mode: "closed" })}
        post={dialog.mode === "edit" ? dialog.post : null}
        defaultCollectionId={dialog.mode === "new" ? dialog.collectionId : null}
        defaultUrl={dialog.mode === "new" ? dialog.url : ""}
        collections={collections}
        tags={tags}
        inWorkspace={space.id !== null}
      />
    </LibraryContext.Provider>
  );
}
