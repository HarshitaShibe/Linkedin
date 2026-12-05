"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { CollectionWithCount, PostWithRelations, Tag } from "@/server/queries";
import { PostFormDialog } from "./post-form-dialog";

export type CollectionOption = Pick<CollectionWithCount, "id" | "name" | "color" | "icon" | "post_count">;

interface LibraryContextValue {
  collections: CollectionOption[];
  tags: Tag[];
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

export function LibraryProvider({ collections, tags, children }: { collections: CollectionOption[]; tags: Tag[]; children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState>({ mode: "closed" });

  const openNewPost = useCallback((defaults?: { collectionId?: string | null; url?: string }) => {
    setDialog({ mode: "new", collectionId: defaults?.collectionId ?? null, url: defaults?.url ?? "", key: Date.now() });
  }, []);
  const openEditPost = useCallback((post: PostWithRelations) => setDialog({ mode: "edit", post, key: Date.now() }), []);

  const value = useMemo(() => ({ collections, tags, openNewPost, openEditPost }), [collections, tags, openNewPost, openEditPost]);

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
      />
    </LibraryContext.Provider>
  );
}
