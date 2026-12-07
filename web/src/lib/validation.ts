import { z } from "zod";
import { SOURCES } from "./source";
import { MAX_URL_LENGTH } from "./save-url";

export const COLORS = ["slate", "red", "orange", "amber", "green", "teal", "blue", "indigo", "violet", "pink"] as const;
export type ColorName = (typeof COLORS)[number];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer.`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const uuid = z.uuid("Invalid id.");

export const postInputSchema = z.object({
  url: z.string().trim().min(1, "Paste a link.").max(MAX_URL_LENGTH),
  /** The short link `url` was resolved from, when known. */
  originalUrl: z.string().trim().max(MAX_URL_LENGTH).nullable().optional().transform((v) => v || null),
  title: z.string().trim().min(1, "Add a title.").max(200, "Title must be 200 characters or fewer."),
  description: optionalText(2000),
  notes: optionalText(10000),
  authorName: optionalText(120),
  collectionId: uuid.nullable().optional().transform((v) => v ?? null),
  tagIds: z.array(uuid).max(20, "A post can have at most 20 tags.").default([]),
  isFavorite: z.boolean().default(false),
});
export type PostInput = z.input<typeof postInputSchema>;

export const postUpdateSchema = postInputSchema.extend({ id: uuid });

export const collectionInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(60, "Name must be 60 characters or fewer."),
  description: optionalText(500),
  color: z.enum(COLORS).default("slate"),
  icon: optionalText(8),
});

export const tagInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tag name is required.")
    .max(40, "Tag name must be 40 characters or fewer.")
    .transform((v) => v.replace(/^#+/, "").trim())
    .pipe(z.string().min(1, "Tag name is required.")),
  color: z.enum(COLORS).default("slate"),
});

export const SORTS = ["newest", "oldest", "updated", "title", "custom", "recently_opened", "relevance"] as const;
export type SortKey = (typeof SORTS)[number];

export const postFiltersSchema = z.object({
  q: z.string().trim().max(500).optional().catch(undefined),
  collection: z.union([uuid, z.literal("none")]).optional().catch(undefined),
  tag: z.array(uuid).max(10).optional().catch(undefined),
  favorites: z.literal("1").optional().catch(undefined),
  archived: z.literal("1").optional().catch(undefined),
  source: z.enum(SOURCES).optional().catch(undefined),
  sort: z.enum(SORTS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(1000).optional().catch(undefined),
});
export type PostFilters = z.infer<typeof postFiltersSchema>;

/** Parse Next.js searchParams into validated filters; invalid values are dropped, never thrown. */
export function parsePostFilters(sp: Record<string, string | string[] | undefined>): PostFilters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const many = (v: string | string[] | undefined) =>
    v === undefined ? undefined : (Array.isArray(v) ? v : v.split(",")).filter(Boolean);
  return postFiltersSchema.parse({
    q: one(sp.q),
    collection: one(sp.collection),
    tag: many(sp.tag),
    favorites: one(sp.favorites),
    archived: one(sp.archived),
    source: one(sp.source),
    sort: one(sp.sort),
    page: one(sp.page),
  });
}

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use 72 characters or fewer.");

export const emailSchema = z.email("Enter a valid email address.").trim().toLowerCase().max(254);

/** Escape LIKE wildcards so user search text is matched literally. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (m) => `\\${m}`);
}
