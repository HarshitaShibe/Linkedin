import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import type { SharedCollection } from "@/lib/shared-collection";
import { linkInfo } from "@/lib/save-url";
import { ColorDot } from "@/components/ui/misc";
import { formatDate, pluralize } from "@/lib/utils";

/** Read-only view of a shared collection (public link or "Shared with you"). */
export function SharedCollectionView({ data, actions }: { data: SharedCollection; actions?: ReactNode }) {
  const { collection, owner_name, posts } = data;
  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-xl shadow-sm">
            {collection.icon || <ColorDot color={collection.color} className="h-3 w-3" />}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold tracking-tight">{collection.name}</h1>
            <p className="mt-0.5 text-sm text-muted">
              Shared by {owner_name} · {pluralize(posts.length, "post")}
            </p>
            {collection.description && <p className="mt-2 max-w-2xl text-sm text-muted">{collection.description}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </div>

      {posts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted">Nothing in this collection yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Posts">
          {posts.map((p) => {
            const { host, isLinkedIn } = linkInfo(p.url);
            return (
              <li key={p.id} className="flex flex-col rounded-xl border border-border bg-surface p-4 shadow-sm">
                <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="group">
                  <h2 className="line-clamp-2 font-medium leading-snug group-hover:underline">{p.title}</h2>
                </a>
                {p.description && <p className="mt-1.5 line-clamp-3 text-sm text-muted">{p.description}</p>}
                {p.tags.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-1" aria-label="Tags">
                    {p.tags.map((t) => (
                      <li key={t} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[12px] text-muted">
                        #{t}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-[12px] text-faint">
                  <span className="truncate">
                    {p.author_name ? `${p.author_name} · ` : ""}
                    {isLinkedIn ? "LinkedIn" : host}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <time dateTime={p.created_at} suppressHydrationWarning>
                      {formatDate(p.created_at)}
                    </time>
                    <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Open “${p.title}”`} className="hover:text-fg">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
