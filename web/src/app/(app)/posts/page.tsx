import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Archive, Inbox, Library, Star } from "lucide-react";
import { listPosts } from "@/server/queries";
import { parsePostFilters } from "@/lib/validation";
import { FilterBar, PostGrid, PostsEmptyState } from "@/components/app/post-list";
import { VIEW_COOKIE, parseLibraryView } from "@/lib/library-view";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Library" };

export default async function PostsPage({ searchParams }: PageProps<"/posts">) {
  const filters = parsePostFilters(await searchParams);
  const { posts, total, page, pageCount } = await listPosts(filters);
  const view = parseLibraryView((await cookies()).get(VIEW_COOKIE)?.value);
  const filtered = Boolean(filters.q || filters.tag?.length || filters.collection || filters.source);

  const header =
    filters.archived === "1"
      ? { title: "Archive", description: "Posts you've put away. Restore any time.", icon: <Archive className="h-5 w-5 text-faint" /> }
      : filters.favorites === "1"
        ? { title: "Favorites", description: "Your starred posts.", icon: <Star className="h-5 w-5 text-amber-500" /> }
        : filters.collection === "none"
          ? { title: "Unsorted", description: "Posts that aren't in a collection yet.", icon: <Inbox className="h-5 w-5 text-faint" /> }
          : { title: "Library", description: "Everything you've saved: LinkedIn posts, articles, papers, repositories and videos.", icon: <Library className="h-5 w-5 text-faint" /> };

  return (
    <>
      <PageHeader {...header} />
      <FilterBar view={view} total={total} hideCollectionFilter={filters.collection === "none"} />
      <PostGrid view={view} posts={posts} page={page} pageCount={pageCount} emptyState={<PostsEmptyState filtered={filtered || filters.favorites === "1"} archived={filters.archived === "1"} />} />
    </>
  );
}
