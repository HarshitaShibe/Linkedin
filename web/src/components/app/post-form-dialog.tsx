"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label, Select, Textarea } from "@/components/ui/input";
import { TagPicker } from "./tag-picker";
import { checkPostUrl, createPost, updatePost, type DuplicateInfo, type UrlCheck } from "@/lib/actions/posts";
import { parseSaveUrl, suggestAuthor, suggestTitle } from "@/lib/save-url";
import type { PostWithRelations, Tag } from "@/server/queries";
import type { CollectionOption } from "./library-context";
import { cn } from "@/lib/utils";

type UrlStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "invalid"; message: string }
  | { state: "duplicate"; dup: DuplicateInfo }
  | { state: "ok"; check: UrlCheck };

interface Props {
  open: boolean;
  onClose: () => void;
  post: PostWithRelations | null;
  defaultCollectionId: string | null;
  defaultUrl: string;
  collections: CollectionOption[];
  tags: Tag[];
  /** New posts go into a workspace, where notes are visible to all members. */
  inWorkspace?: boolean;
}

export function PostFormDialog({ open, onClose, post, defaultCollectionId, defaultUrl, collections, tags, inWorkspace = false }: Props) {
  const notesShared = post ? post.workspace_id !== null : inWorkspace;
  const isEdit = Boolean(post);
  const [url, setUrl] = useState(post?.url ?? defaultUrl);
  const [title, setTitle] = useState(post?.title ?? "");
  const [titleTouched, setTitleTouched] = useState(isEdit);
  const [authorName, setAuthorName] = useState(post?.author_name ?? "");
  const [description, setDescription] = useState(post?.description ?? "");
  const [notes, setNotes] = useState(post?.notes ?? "");
  const [collectionId, setCollectionId] = useState<string>(post ? post.collection_id ?? "" : defaultCollectionId ?? "");
  const [tagIds, setTagIds] = useState<string[]>(post?.tags.map((t) => t.id) ?? []);
  const [createdTags, setCreatedTags] = useState<Tag[]>([]);
  const [isFavorite, setIsFavorite] = useState(post?.is_favorite ?? false);
  // Optional fields stay tucked away for a quick save; open when there's something in them.
  const [moreOpen, setMoreOpen] = useState(Boolean(post?.author_name || post?.description || post?.notes));
  const [remote, setRemote] = useState<{ url: string; status: UrlStatus } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [pending, startTransition] = useTransition();
  const checkSeq = useRef(0);

  // Server tags + any created in this dialog that the server list doesn't include yet.
  const allTags = useMemo(() => {
    const ids = new Set(tags.map((t) => t.id));
    return [...tags, ...createdTags.filter((t) => !ids.has(t.id))];
  }, [tags, createdTags]);

  // Synchronous validation is derived during render; only the duplicate lookup is async.
  const trimmedUrl = url.trim();
  const localParse = useMemo(() => (trimmedUrl ? parseSaveUrl(trimmedUrl) : null), [trimmedUrl]);
  const urlStatus: UrlStatus = !localParse
    ? { state: "idle" }
    : !localParse.ok
      ? { state: "invalid", message: localParse.error }
      : remote?.url === trimmedUrl
        ? remote.status
        : { state: "checking" };

  useEffect(() => {
    if (!open || !localParse?.ok) return;
    const seq = ++checkSeq.current;
    const value = trimmedUrl;
    const t = setTimeout(async () => {
      const res = await checkPostUrl(value, post?.id);
      if (seq !== checkSeq.current) return;
      const status: UrlStatus = !res.ok
        ? { state: "invalid", message: res.error }
        : res.data.duplicate
          ? { state: "duplicate", dup: res.data.duplicate }
          : { state: "ok", check: res.data };
      setRemote({ url: value, status });
      // A resolved short link has a better title suggestion than the short link itself.
      if (res.ok && !titleTouched && res.data.resolution.status === "resolved" && res.data.suggestedTitle) {
        setTitle(res.data.suggestedTitle);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [trimmedUrl, localParse, open, post?.id, titleTouched]);

  function onUrlChange(value: string) {
    setUrl(value);
    if (titleTouched) return;
    const parsed = parseSaveUrl(value);
    if (parsed.ok) {
      const suggestion = suggestTitle(parsed.value);
      if (suggestion) setTitle(suggestion);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseSaveUrl(url);
    const errs: Record<string, string> = {};
    if (!parsed.ok) errs.url = parsed.error;
    if (!title.trim()) errs.title = "Add a title.";
    if (Object.keys(errs).length) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    const handle = parsed.ok ? suggestAuthor(parsed.value) : null;
    const input = {
      url,
      // Editing without changing the link keeps the short link it was saved from.
      originalUrl: post && url.trim() === post.url ? post.original_url : null,
      title,
      description,
      notes,
      authorName: authorName || (isEdit ? "" : handle ?? ""),
      collectionId: collectionId || null,
      tagIds,
      isFavorite,
    };
    startTransition(async () => {
      const res = post ? await updatePost({ ...input, id: post.id }) : await createPost(input);
      if (!res.ok) {
        setFieldErrors(res.fieldErrors ?? {});
        if (res.fieldErrors?.description || res.fieldErrors?.notes || res.fieldErrors?.authorName) setMoreOpen(true);
        if (res.code === "duplicate" && res.meta?.postId) {
          setRemote({ url: url.trim(), status: { state: "duplicate", dup: { id: res.meta.postId, title: res.meta.title ?? "" } } });
        }
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Saved");
      onClose();
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit post" : "Save a post or link"}
      description={isEdit ? undefined : "Only the link and your own notes are stored — never the page's content."}
      className="max-w-xl"
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="post-url">Link</Label>
          <div className="relative">
            <Input
              id="post-url"
              type="url"
              inputMode="url"
              data-autofocus={isEdit ? undefined : true}
              placeholder="https://www.linkedin.com/posts/… or any link"
              value={url}
              onChange={(e) => onUrlChange(e.target.value)}
              aria-invalid={Boolean(fieldErrors.url) || urlStatus.state === "invalid"}
              aria-describedby="post-url-status"
              className="pr-9 font-mono text-[13px]"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
              {urlStatus.state === "checking" && <Loader2 className="h-4 w-4 animate-spin text-faint" aria-hidden />}
              {urlStatus.state === "ok" && <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />}
              {(urlStatus.state === "invalid" || urlStatus.state === "duplicate") && <AlertCircle className="h-4 w-4 text-danger" aria-hidden />}
            </span>
          </div>
          <div id="post-url-status" aria-live="polite">
            {urlStatus.state === "invalid" && <FieldError>{urlStatus.message}</FieldError>}
            {urlStatus.state === "duplicate" && (
              <p role="alert" className="mt-1.5 text-[13px] text-danger">
                Already saved as{" "}
                <Link href={`/posts/${urlStatus.dup.id}`} onClick={onClose} className="font-medium underline underline-offset-2">
                  “{urlStatus.dup.title}”
                </Link>
                .
              </p>
            )}
            {urlStatus.state !== "invalid" && urlStatus.state !== "duplicate" && <FieldError>{fieldErrors.url}</FieldError>}
            {urlStatus.state === "ok" && urlStatus.check.resolution.status === "resolved" && (
              <FieldHint>
                Short link → <span className="break-all font-mono text-[12px]">{urlStatus.check.url}</span>
              </FieldHint>
            )}
            {urlStatus.state === "ok" && urlStatus.check.resolution.status === "failed" && (
              <p className="mt-1.5 text-[13px] text-warning">
                Couldn&apos;t check where this short link leads. {urlStatus.check.resolution.message} You can still save the short link.
              </p>
            )}
            {urlStatus.state === "idle" && !fieldErrors.url && (
              <FieldHint>A LinkedIn post (••• → Copy link to post) or any web link. Short links like bit.ly are followed for you.</FieldHint>
            )}
          </div>
        </div>

        <div>
          <Label htmlFor="post-title">Title</Label>
          <Input
            id="post-title"
            value={title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              setTitleTouched(true);
            }}
            placeholder="What is this post about?"
            aria-invalid={Boolean(fieldErrors.title)}
          />
          <FieldError>{fieldErrors.title}</FieldError>
        </div>

        <div>
          <Label htmlFor="post-collection">Collection</Label>
          <Select id="post-collection" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
            <option value="">Unsorted</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon ? `${c.icon} ` : ""}
                {c.name}
              </option>
            ))}
          </Select>
          <FieldError>{fieldErrors.collectionId}</FieldError>
        </div>

        <div>
          <Label>Tags</Label>
          <TagPicker
            allTags={allTags}
            value={tagIds}
            onChange={setTagIds}
            onTagCreated={(t) => setCreatedTags((prev) => (prev.some((p) => p.id === t.id) ? prev : [...prev, t]))}
          />
          <FieldError>{fieldErrors.tagIds}</FieldError>
        </div>

        {!moreOpen && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={false}
            aria-controls="post-more"
            className="text-[13px] font-medium text-muted hover:text-fg"
          >
            + More details{" "}
            <span className="font-normal text-faint">
              {notesShared ? "(author, summary, notes, visible to everyone in this workspace)" : "(author, summary, notes)"}
            </span>
          </button>
        )}

        <div id="post-more" hidden={!moreOpen} className="space-y-4">
          <div>
            <Label htmlFor="post-author">Author <span className="font-normal text-faint">(optional)</span></Label>
            <Input id="post-author" value={authorName} maxLength={120} onChange={(e) => setAuthorName(e.target.value)} placeholder="Who wrote it?" />
          </div>

          <div>
            <Label htmlFor="post-description">Why it&apos;s worth keeping <span className="font-normal text-faint">(optional)</span></Label>
            <Textarea id="post-description" value={description} maxLength={2000} rows={2} onChange={(e) => setDescription(e.target.value)} placeholder="A one-line summary in your own words" />
            <FieldError>{fieldErrors.description}</FieldError>
          </div>

          <div>
            <Label htmlFor="post-notes">
              Notes <span className="font-normal text-faint">{notesShared ? "(optional, visible to everyone in this workspace)" : "(optional)"}</span>
            </Label>
            <Textarea id="post-notes" value={notes} maxLength={10000} rows={4} onChange={(e) => setNotes(e.target.value)} placeholder="Takeaways, ideas, follow-ups…" />
            <FieldError>{fieldErrors.notes}</FieldError>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setIsFavorite((v) => !v)}
            aria-pressed={isFavorite}
            className={cn("inline-flex items-center gap-2 self-start rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg", isFavorite && "text-amber-600 dark:text-amber-400")}
          >
            <Star className={cn("h-4 w-4", isFavorite && "fill-current")} aria-hidden />
            {isFavorite ? "Favorite" : "Mark as favorite"}
          </button>
          <div className="flex gap-2 sm:justify-end">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={urlStatus.state === "duplicate"}>
              {isEdit ? "Save changes" : "Save post"}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
