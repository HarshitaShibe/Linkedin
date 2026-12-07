/** Library layout (grid or list), remembered per device in a cookie so the server renders the same view. */
export type LibraryView = "grid" | "list";
export const VIEW_COOKIE = "postshelf-view";

export function parseLibraryView(value: string | undefined | null): LibraryView {
  return value === "list" ? "list" : "grid";
}
