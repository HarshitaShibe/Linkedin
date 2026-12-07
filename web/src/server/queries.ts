import "server-only";
import { createClient } from "@/lib/supabase/server";
import { escapeLike, type PostFilters } from "@/lib/validation";
import { logger } from "@/lib/logger";
import type { Tables } from "@/lib/types/database";
import { getCurrentSpace, inSpace } from "@/server/workspace";
import { suggestForPost, type FiledPost, type InboxSuggestions } from "@/lib/inbox-suggest";
import { hasCriteria, parseSearchQuery, type SearchQuery } from "@/lib/search-query";

export const PAGE_SIZE = 30;

export type Tag = Pick<Tables<"tags">, "id" | "name" | "color">;
export type CollectionRef = Pick<Tables<"collections">, "id" | "name" | "color" | "icon">;

export type PostWithRelations = Tables<"saved_posts"> & {
  collection: CollectionRef | null;
  tags: Tag[];
};

/** Who can see a personal collection besides you (null for workspace collections, shared by membership). */
export type CollectionSharing = { link: boolean; people: number; pending: number };
export type CollectionWithCount = Tables<"collections"> & { post_count: number; sharing?: CollectionSharing | null; pinned_at?: string | null };

/** Your own pin (RLS returns only your row), newest pins first, then the library's order. */
function pinnedAt(c: { collection_pins?: { pinned_at: string }[] | null }): string | null {
  return c.collection_pins?.[0]?.pinned_at ?? null;
}
export function pinnedFirst<T extends { pinned_at?: string | null }>(list: T[]): T[] {
  const pinned = list.filter((c) => c.pinned_at).sort((a, b) => b.pinned_at!.localeCompare(a.pinned_at!));
  return [...pinned, ...list.filter((c) => !c.pinned_at)];
}

const SHARING_SELECT = "collection_share_links(collection_id), collection_members(count), collection_invites(count)";

type RawSharing = {
  workspace_id: string | null;
  collection_share_links?: unknown;
  collection_members?: { count: number }[];
  collection_invites?: { count: number }[];
};

function shapeSharing(c: RawSharing): CollectionSharing | null {
  if (c.workspace_id) return null;
  const link = Array.isArray(c.collection_share_links) ? c.collection_share_links.length > 0 : Boolean(c.collection_share_links);
  return { link, people: c.collection_members?.[0]?.count ?? 0, pending: c.collection_invites?.[0]?.count ?? 0 };
}
export type TagWithCount = Tag & { post_count: number; created_at: string };

const POST_SELECT =
  "id,user_id,workspace_id,created_by,collection_id,url,original_url,source,canonical_key,title,description,notes,author_name,is_favorite,is_archived,position,last_opened_at,in_inbox,created_at,updated_at,search_text,preview,preview_fetched_at," +
  "collection:collections(id,name,color,icon)," +
  "post_tags(tag:tags(id,name,color))";

type RawPost = Tables<"saved_posts"> & {
  collection: CollectionRef | null;
  post_tags: { tag: Tag | null }[];
};

function shapePost(raw: RawPost): PostWithRelations {
  const { post_tags, ...rest } = raw;
  const tags = (post_tags ?? [])
    .map((pt) => pt.tag)
    .filter((t): t is Tag => Boolean(t))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ...rest, tags };
}

export class DataError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "DataError";
  }
}

export interface PostPage {
  posts: PostWithRelations[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  /** Set when the list comes from a search: problems with the query, shown to the user. */
  searchWarnings?: string[];
}

export async function listPosts(filters: PostFilters, opts: { pageSize?: number } = {}): Promise<PostPage> {
  const search = parseSearchQuery(filters.q);
  if (hasCriteria(search) || search.warnings.length) return searchPosts(filters, search, opts);

  const supabase = await createClient();
  const pageSize = opts.pageSize ?? PAGE_SIZE;
  const page = filters.page ?? 1;
  const from = (page - 1) * pageSize;

  const select = filters.tag?.length ? `${POST_SELECT},tag_filter:post_tags!inner(tag_id)` : POST_SELECT;
  let query = inSpace(supabase.from("saved_posts").select(select, { count: "exact" }), await getCurrentSpace());

  query = query.eq("is_archived", filters.archived === "1");
  if (filters.favorites === "1") query = query.eq("is_favorite", true);
  if (filters.source) query = query.eq("source", filters.source);
  if (filters.collection === "none") query = query.is("collection_id", null);
  else if (filters.collection) query = query.eq("collection_id", filters.collection);
  if (filters.tag?.length) query = query.in("tag_filter.tag_id", filters.tag);
  switch (filters.sort ?? "newest") {
    case "oldest":
      query = query.order("created_at", { ascending: true });
      break;
    case "title":
      query = query.order("title", { ascending: true }).order("created_at", { ascending: false });
      break;
    case "custom":
      query = query.order("position", { ascending: true }).order("created_at", { ascending: false });
      break;
    case "recently_opened":
      query = query.order("last_opened_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
      break;
    case "updated":
      query = query.order("updated_at", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }
  query = query.order("id", { ascending: true }).range(from, from + pageSize - 1);

  const { data, error, count } = await query;
  if (error) {
    logger.error("posts.list_failed", error);
    throw new DataError("Could not load posts.", error);
  }
  const rows = (data ?? []) as unknown as (RawPost & { tag_filter?: unknown })[];
  const posts = rows.map((r) => {
    delete r.tag_filter;
    return shapePost(r);
  });
  const total = count ?? 0;
  return { posts, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getPost(id: string): Promise<PostWithRelations | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("saved_posts").select(POST_SELECT).eq("id", id).maybeSingle();
  if (error) {
    logger.error("posts.get_failed", error);
    throw new DataError("Could not load post.", error);
  }
  return data ? shapePost(data as unknown as RawPost) : null;
}

export async function listCollections(): Promise<CollectionWithCount[]> {
  const supabase = await createClient();
  const { data, error } = await inSpace(supabase.from("collections").select(`*, saved_posts(count), collection_pins(pinned_at), ${SHARING_SELECT}`), await getCurrentSpace())
    .eq("saved_posts.is_archived", false)
    .order("position", { ascending: true })
    .order("name", { ascending: true });
  if (error) {
    logger.error("collections.list_failed", error);
    throw new DataError("Could not load collections.", error);
  }
  return pinnedFirst((data ?? []).map((c) => {
    const { saved_posts, collection_share_links, collection_members, collection_invites, collection_pins, ...rest } = c as typeof c &
      RawSharing & { saved_posts: { count: number }[]; collection_pins: { pinned_at: string }[] | null };
    return {
      ...rest,
      post_count: saved_posts?.[0]?.count ?? 0,
      pinned_at: pinnedAt({ collection_pins }),
      sharing: shapeSharing({ workspace_id: rest.workspace_id, collection_share_links, collection_members, collection_invites }),
    };
  }));
}

export async function getCollection(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("collections").select(`*, collection_pins(pinned_at), ${SHARING_SELECT}`).eq("id", id).maybeSingle();
  if (error) {
    logger.error("collections.get_failed", error);
    throw new DataError("Could not load collection.", error);
  }
  if (!data) return null;
  const { collection_share_links, collection_members, collection_invites, collection_pins, ...rest } = data as typeof data &
    RawSharing & { collection_pins: { pinned_at: string }[] | null };
  return { ...rest, pinned_at: pinnedAt({ collection_pins }), sharing: shapeSharing({ workspace_id: rest.workspace_id, collection_share_links, collection_members, collection_invites }) };
}

export async function listTags(): Promise<TagWithCount[]> {
  const supabase = await createClient();
  const { data, error } = await inSpace(supabase.from("tags").select("id,name,color,created_at, post_tags(count)"), await getCurrentSpace())
    .order("name", { ascending: true });
  if (error) {
    logger.error("tags.list_failed", error);
    throw new DataError("Could not load tags.", error);
  }
  return (data ?? []).map((t) => {
    const { post_tags, ...rest } = t as typeof t & { post_tags: { count: number }[] };
    return { ...rest, post_count: post_tags?.[0]?.count ?? 0 };
  });
}

export async function getDashboardData() {
  const supabase = await createClient();
  const space = await getCurrentSpace();
  const [stats, recent, favorites, collections, opened, inbox, pins] = await Promise.all([
    supabase.rpc("dashboard_stats", space.id ? { p_workspace_id: space.id } : {}),
    inSpace(supabase.from("saved_posts").select(POST_SELECT), space)
      .eq("is_archived", false)
      .order("created_at", { ascending: false })
      .limit(6),
    inSpace(supabase.from("saved_posts").select(POST_SELECT), space)
      .eq("is_archived", false)
      .eq("is_favorite", true)
      .order("updated_at", { ascending: false })
      .limit(5),
    inSpace(supabase.from("collections").select("*, saved_posts(count)"), space)
      .eq("saved_posts.is_archived", false)
      .order("last_accessed_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(12),
    // "Continue reading": originals you opened recently.
    inSpace(supabase.from("saved_posts").select("id,title,url,author_name,last_opened_at"), space)
      .eq("is_archived", false)
      .not("last_opened_at", "is", null)
      .order("last_opened_at", { ascending: false })
      .limit(4),
    inSpace(supabase.from("saved_posts").select("id,title,url,author_name,created_at", { count: "exact" }), space)
      .eq("in_inbox", true)
      .order("created_at", { ascending: false })
      .limit(3),
    // Your pins in this library (RLS returns only your own pin rows).
    inSpace(supabase.from("collections").select("*, saved_posts(count), collection_pins!inner(pinned_at)"), space)
      .eq("saved_posts.is_archived", false)
      .limit(12),
  ]);
  for (const r of [stats, recent, favorites, collections, opened, inbox, pins]) {
    if (r.error) {
      logger.error("dashboard.load_failed", r.error);
      throw new DataError("Could not load dashboard.", r.error);
    }
  }
  const s = stats.data?.[0];
  return {
    stats: {
      totalPosts: Number(s?.total_posts ?? 0),
      favoritePosts: Number(s?.favorite_posts ?? 0),
      archivedPosts: Number(s?.archived_posts ?? 0),
      totalCollections: Number(s?.total_collections ?? 0),
      totalTags: Number(s?.total_tags ?? 0),
    },
    inboxCount: inbox.count ?? 0,
    inboxPreview: (inbox.data ?? []) as { id: string; title: string; url: string; author_name: string | null; created_at: string }[],
    continueReading: (opened.data ?? []) as { id: string; title: string; url: string; author_name: string | null; last_opened_at: string }[],
    recent: ((recent.data ?? []) as unknown as RawPost[]).map(shapePost),
    favorites: ((favorites.data ?? []) as unknown as RawPost[]).map(shapePost),
    pinned: pinnedFirst(
      (pins.data ?? []).map((c) => {
        const { saved_posts, collection_pins, ...rest } = c as typeof c & { saved_posts: { count: number }[]; collection_pins: { pinned_at: string }[] };
        return { ...rest, post_count: saved_posts?.[0]?.count ?? 0, pinned_at: pinnedAt({ collection_pins }) } as CollectionWithCount;
      }),
    ),
    collections: (collections.data ?? [])
      .filter((c) => !(pins.data ?? []).some((p) => p.id === c.id))
      .slice(0, 6)
      .map((c) => {
        const { saved_posts, ...rest } = c as typeof c & { saved_posts: { count: number }[] };
        return { ...rest, post_count: saved_posts?.[0]?.count ?? 0 } as CollectionWithCount;
      }),
  };
}

/** The user's profile. null means the account no longer exists (every account gets one at sign-up). */
export async function getProfile(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw new DataError("Could not load your profile.", error);
  return data;
}

export const INBOX_PAGE = 50;

/** Number of posts waiting in the current library's inbox. */
export async function inboxCount(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await inSpace(supabase.from("saved_posts").select("id", { count: "exact", head: true }), await getCurrentSpace()).eq("in_inbox", true);
  if (error) logger.warn("inbox.count_failed", { code: error.code });
  return count ?? 0;
}

/** Inbox posts (oldest first, so nothing gets buried) with suggestions from the same library. */
export async function getInbox(): Promise<{ items: { post: PostWithRelations; suggestions: InboxSuggestions }[]; total: number }> {
  const supabase = await createClient();
  const space = await getCurrentSpace();
  const [inbox, history, collections, tags] = await Promise.all([
    inSpace(supabase.from("saved_posts").select(POST_SELECT, { count: "exact" }), space)
      .eq("in_inbox", true)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(INBOX_PAGE),
    // What was organised recently is the best guide to where new things go.
    inSpace(supabase.from("saved_posts").select("url,author_name,collection_id,post_tags(tag_id)"), space)
      .eq("in_inbox", false)
      .order("created_at", { ascending: false })
      .limit(1000),
    inSpace(supabase.from("collections").select("id,name,description"), space),
    inSpace(supabase.from("tags").select("id,name"), space),
  ]);
  for (const r of [inbox, history, collections, tags]) {
    if (r.error) {
      logger.error("inbox.load_failed", r.error);
      throw new DataError("Could not load the inbox.", r.error);
    }
  }
  const filed: FiledPost[] = (history.data ?? []).map((h) => ({
    url: h.url,
    author_name: h.author_name,
    collection_id: h.collection_id,
    tag_ids: (h.post_tags ?? []).map((pt) => pt.tag_id),
  }));
  const posts = ((inbox.data ?? []) as unknown as RawPost[]).map(shapePost);
  return {
    total: inbox.count ?? posts.length,
    items: posts.map((post) => ({ post, suggestions: suggestForPost(post, filed, collections.data ?? [], tags.data ?? []) })),
  };
}

/**
 * Advanced search (see lib/search-query.ts): ranked and filtered in Postgres by
 * search_posts() under RLS, then loaded with the usual shape in rank order.
 */
async function searchPosts(filters: PostFilters, q: SearchQuery, opts: { pageSize?: number }): Promise<PostPage> {
  const supabase = await createClient();
  const space = await getCurrentSpace();
  const pageSize = opts.pageSize ?? PAGE_SIZE;
  const page = filters.page ?? 1;
  const hasText = q.words.length + q.phrases.length + q.title.length + q.notes.length > 0;
  const sort = filters.sort === "relevance" && !hasText ? "newest" : (filters.sort ?? (hasText ? "relevance" : "newest"));
  const archived = filters.archived === "1" || q.is.includes("archived") ? "only" : "exclude";

  const { data: hits, error } = await supabase.rpc("search_posts", {
    p_workspace_id: space.id ?? undefined,
    p_words: q.words,
    p_phrases: q.phrases,
    p_exclude: q.exclude,
    p_title: q.title,
    p_notes: q.notes,
    p_authors: q.authors,
    p_sites: q.sites,
    p_tag_names: q.tags,
    p_tag_ids: filters.tag ?? [],
    p_collection_ids: filters.collection && filters.collection !== "none" ? [filters.collection] : [],
    p_collection_names: q.collections,
    p_unsorted: filters.collection === "none" || q.is.includes("unsorted"),
    p_favorite: filters.favorites === "1" || q.is.includes("favorite"),
    p_inbox: q.is.includes("inbox"),
    p_archived: archived,
    p_has: q.has,
    p_after: q.after ?? undefined,
    p_before: q.before ?? undefined,
    p_sort: sort,
    p_limit: pageSize,
    p_offset: (page - 1) * pageSize,
    p_sources: filters.source ? [filters.source] : [],
  });
  if (error) {
    logger.error("posts.search_failed", error);
    throw new DataError("Could not search posts.", error);
  }
  const rows = hits ?? [];
  const total = Number(rows[0]?.total ?? 0);
  let posts: PostWithRelations[] = [];
  if (rows.length) {
    const { data, error: loadError } = await supabase.from("saved_posts").select(POST_SELECT).in("id", rows.map((r) => r.id));
    if (loadError) {
      logger.error("posts.search_load_failed", loadError);
      throw new DataError("Could not search posts.", loadError);
    }
    const byId = new Map(((data ?? []) as unknown as RawPost[]).map((r) => [r.id, shapePost(r)]));
    posts = rows.map((r) => byId.get(r.id)).filter((p): p is PostWithRelations => Boolean(p));
  }
  return { posts, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), searchWarnings: q.warnings };
}

/** One note on the My Notes page: the item's notes (team notes in a workspace) or, in a workspace, your private note. */
export interface NoteEntry {
  kind: "notes" | "private";
  body: string;
  updatedAt: string;
  post: { id: string; title: string; url: string; source: string | null; author_name: string | null; is_archived: boolean; collection: CollectionRef | null };
}

/** Newest first; at most NOTES_LIMIT of each kind are loaded, and `capped` says when there were more. */
export const NOTES_LIMIT = 200;

export async function getNotes(opts: { q?: string; kind?: "notes" | "private" } = {}): Promise<{ notes: NoteEntry[]; capped: boolean }> {
  const supabase = await createClient();
  const space = await getCurrentSpace();
  const pattern = opts.q ? `%${escapeLike(opts.q)}%` : null;
  const postFields = "id,title,url,source,author_name,is_archived,collection:collections(id,name,color,icon)";

  const wantNotes = opts.kind !== "private";
  const wantPrivate = space.id !== null && opts.kind !== "notes";

  const [shared, mine] = await Promise.all([
    wantNotes
      ? (() => {
          let q = inSpace(supabase.from("saved_posts").select(`notes,updated_at,${postFields}`), space)
            .not("notes", "is", null)
            .neq("notes", "");
          if (pattern) q = q.ilike("notes", pattern);
          return q.order("updated_at", { ascending: false }).limit(NOTES_LIMIT + 1);
        })()
      : null,
    wantPrivate
      ? (() => {
          let q = supabase
            .from("post_private_notes")
            .select(`body,updated_at,post:saved_posts!inner(${postFields})`)
            .eq("post.workspace_id", space.id!);
          if (pattern) q = q.ilike("body", pattern);
          return q.order("updated_at", { ascending: false }).limit(NOTES_LIMIT + 1);
        })()
      : null,
  ]);
  for (const r of [shared, mine]) {
    if (r?.error) {
      logger.error("notes.load_failed", r.error);
      throw new DataError("Could not load your notes.", r.error);
    }
  }

  type PostShape = NoteEntry["post"];
  const sharedRows = (shared?.data ?? []) as unknown as (PostShape & { notes: string; updated_at: string })[];
  const mineRows = (mine?.data ?? []) as unknown as { body: string; updated_at: string; post: PostShape }[];
  const notes: NoteEntry[] = [
    ...sharedRows.slice(0, NOTES_LIMIT).map(({ notes, updated_at, ...post }) => ({ kind: "notes" as const, body: notes, updatedAt: updated_at, post })),
    ...mineRows.slice(0, NOTES_LIMIT).map((r) => ({ kind: "private" as const, body: r.body, updatedAt: r.updated_at, post: r.post })),
  ].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return { notes, capped: sharedRows.length > NOTES_LIMIT || mineRows.length > NOTES_LIMIT };
}
