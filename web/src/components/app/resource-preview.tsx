"use client";

/* eslint-disable @next/next/no-img-element -- remote preview images from arbitrary hosts; next/image would need every host allow-listed */

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatAuthors, hasPreviewContent, previewAspect, previewMeta, PREVIEW_TYPE_LABEL, type LinkPreview } from "@/lib/link-preview";
import { backfillPreviews, refreshPostPreview } from "@/lib/actions/posts";
import { useLibrary } from "./library-context";
import { cn, formatDate } from "@/lib/utils";

/**
 * A saved link's public preview (D-037), the same way everywhere: a thumbnail that keeps the
 * source's shape (16:9 for video, 1.91:1 for link images, cropped, never stretched), and the
 * type's short facts. Only what the page itself stated is shown; nothing is filled in.
 */

export function PreviewImage({ preview, className, sizes = "card" }: { preview: LinkPreview; className?: string; sizes?: "card" | "wide" }) {
  const [failed, setFailed] = useState(false);
  if (!preview.image || failed) return null;
  return (
    <div
      className={cn("relative shrink-0 overflow-hidden rounded-lg border border-border bg-surface-2", sizes === "card" ? "w-28" : "w-full", className)}
      style={{ aspectRatio: previewAspect(preview) }}
    >
      <img
        src={preview.image}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="absolute inset-0 h-full w-full object-cover"
      />
      {preview.type === "youtube" && preview.youtube?.durationSeconds ? (
        <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-px text-[10px] font-medium tabular-nums text-white">
          {previewMeta(preview, "").at(-1)}
        </span>
      ) : null}
    </div>
  );
}

/** "vercel/next.js · TypeScript · ★ 130k", "Rick Astley · 3:33", "Vaswani, Shazeer, Parmar et al. · NeurIPS · PDF". */
export function PreviewFacts({ preview, host, className }: { preview: LinkPreview; host: string; className?: string }) {
  let parts = previewMeta(preview, host);
  // The duration is already on the thumbnail.
  if (preview.type === "youtube" && preview.youtube?.durationSeconds && preview.image) parts = parts.slice(0, -1);
  if (!parts.length) return null;
  return <p className={cn("truncate text-xs text-muted", className)}>{parts.join(" · ")}</p>;
}

/** The detail page's preview: larger image, full facts, the page's own title and description. */
export function ResourcePreviewPanel({
  postId,
  preview: initial,
  fetchedAt,
  host,
  userTitle,
  isLinkedIn,
  canEdit,
}: {
  postId: string;
  preview: LinkPreview | null;
  fetchedAt: string | null;
  host: string;
  userTitle: string;
  isLinkedIn: boolean;
  canEdit: boolean;
}) {
  const [preview, setPreview] = useState(initial);
  const [tried, setTried] = useState(Boolean(fetchedAt));
  const [pending, start] = useTransition();

  const refresh = (quiet: boolean) =>
    start(async () => {
      const res = await refreshPostPreview(postId);
      setTried(true);
      if (!res.ok) {
        if (!quiet) toast.error(res.error);
        return;
      }
      setPreview(res.data?.preview ?? null);
      if (!quiet) toast.success(res.data?.preview ? "Preview updated" : "This page doesn't publish a preview.");
    });

  // Items saved before previews existed get one the first time they're opened.
  useEffect(() => {
    if (!isLinkedIn && canEdit && !tried) refresh(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per item
  }, [postId]);

  if (isLinkedIn) return null;
  if (!hasPreviewContent(preview)) {
    if (pending) return <div className="h-24 animate-pulse rounded-xl border border-border bg-surface-2/60" aria-label="Loading preview" />;
    return null;
  }

  const showTitle = preview.title && preview.title.trim().toLowerCase() !== userTitle.trim().toLowerCase();
  const authors = preview.authors?.length ? preview.authors : null;
  return (
    <section aria-label="Link preview" className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 shadow-sm sm:flex-row">
      {preview.image && <PreviewImage preview={preview} sizes="wide" className="self-start sm:w-56" />}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-faint">{PREVIEW_TYPE_LABEL[preview.type]}</p>
        {showTitle && <p className="text-[15px] font-medium leading-snug">{preview.title}</p>}
        <PreviewFacts preview={preview} host={host} className="whitespace-normal" />
        {authors && authors.length > 3 && <p className="text-xs text-muted">{formatAuthors(authors, 12)}</p>}
        {preview.description && <p className="line-clamp-4 text-[13.5px] leading-relaxed text-muted">{preview.description}</p>}
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-faint">
          {preview.published && !Number.isNaN(Date.parse(preview.published)) && <span>Published {formatDate(preview.published)}</span>}
          {preview.pdfUrl && (
            <a href={preview.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-fg hover:underline">
              <FileText className="h-3.5 w-3.5" aria-hidden /> PDF
            </a>
          )}
          {canEdit && (
            <button type="button" onClick={() => refresh(false)} disabled={pending} className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-surface-2 hover:text-fg disabled:opacity-50">
              <RefreshCw className={cn("h-3 w-3", pending && "animate-spin")} aria-hidden /> Refresh preview
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

type BackfillItem = { id: string; source: string | null; preview_fetched_at: string | null };

/**
 * Items saved before previews existed get one in the background, a few at a time, while they're
 * on screen in a list. Each item is tried once; the page refreshes once at the end if any preview
 * was found. LinkedIn items are never sent.
 */
export function PreviewBackfill({ posts }: { posts: BackfillItem[] }) {
  const router = useRouter();
  const { space } = useLibrary();
  const tried = useRef(new Set<string>());

  useEffect(() => {
    if (!space.canEdit) return;
    const pending = posts.filter((p) => !p.preview_fetched_at && p.source !== "linkedin" && !tried.current.has(p.id)).map((p) => p.id);
    if (!pending.length) return;
    pending.forEach((id) => tried.current.add(id));
    (async () => {
      let updated = 0;
      for (let i = 0; i < pending.length; i += 6) {
        const res = await backfillPreviews(pending.slice(i, i + 6));
        if (!res.ok) break;
        updated += res.data?.updated ?? 0;
      }
      if (updated) router.refresh();
    })();
  }, [posts, space.canEdit, router]);

  return null;
}
