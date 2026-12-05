import { z } from "zod";

/** What a shared collection exposes: never notes, never archived posts. */
const sharedPostSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  author_name: z.string().nullable(),
  created_at: z.string(),
  tags: z.array(z.string()),
});

const sharedCollectionSchema = z.object({
  collection: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    color: z.string(),
    icon: z.string().nullable(),
  }),
  owner_name: z.string(),
  posts: z.array(sharedPostSchema),
});

export type SharedPost = z.infer<typeof sharedPostSchema>;
export type SharedCollection = z.infer<typeof sharedCollectionSchema>;

/** Parse the JSON returned by get_shared_collection / get_public_collection (null = no access). */
export function parseSharedCollection(value: unknown): SharedCollection | null {
  if (value == null) return null;
  const parsed = sharedCollectionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

export const inviteEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "That email address is too long.")
  .pipe(z.email("Enter a valid email address."));

export function shareUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/s/${token}`;
}
