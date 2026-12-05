import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { postsToCsv, type ExportBundle, type ExportPost } from "@/lib/export";
import { APP_NAME } from "@/lib/site";
import { logger } from "@/lib/logger";
import { consumeRateLimit } from "@/server/rate-limit";

const BATCH = 1000;

/** GET /api/export?format=json|csv — the signed-in user's whole library (RLS-scoped). */
export async function GET(request: NextRequest) {
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!(await consumeRateLimit(supabase, "export"))) {
    return NextResponse.json({ error: "Too many exports. Try again in a few minutes." }, { status: 429 });
  }

  const posts: ExportPost[] = [];
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await supabase
      .from("saved_posts")
      .select("title,url,author_name,description,notes,is_favorite,is_archived,created_at,updated_at,collection:collections(name),post_tags(tag:tags(name))")
      .is("workspace_id", null) // your personal library; workspaces are shared data
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + BATCH - 1);
    if (error) {
      logger.error("export.posts_failed", error);
      return NextResponse.json({ error: "Export failed." }, { status: 500 });
    }
    for (const r of data ?? []) {
      const row = r as typeof r & { collection: { name: string } | null; post_tags: { tag: { name: string } | null }[] };
      posts.push({
        title: row.title,
        url: row.url,
        collection: row.collection?.name ?? null,
        tags: row.post_tags.map((pt) => pt.tag?.name).filter((n): n is string => Boolean(n)).sort(),
        author: row.author_name,
        description: row.description,
        notes: row.notes,
        favorite: row.is_favorite,
        archived: row.is_archived,
        saved_at: row.created_at,
        updated_at: row.updated_at,
      });
    }
    if (!data || data.length < BATCH) break;
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${APP_NAME.toLowerCase()}-export-${stamp}.${format}`;
  const headers = {
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "private, no-store",
  };

  if (format === "csv") {
    return new NextResponse(postsToCsv(posts), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
  }

  const [collections, tags] = await Promise.all([
    supabase.from("collections").select("name,description,color,icon,created_at").is("workspace_id", null).order("position"),
    supabase.from("tags").select("name,color").is("workspace_id", null).order("name"),
  ]);
  const bundle: ExportBundle = {
    exported_at: new Date().toISOString(),
    app: APP_NAME,
    account: { email: (claims.claims.email as string | undefined) ?? null },
    collections: collections.data ?? [],
    tags: tags.data ?? [],
    posts,
  };
  return new NextResponse(JSON.stringify(bundle, null, 2), { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
}
