import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { SharedCollectionView } from "@/components/shared-collection-view";
import { buttonClasses } from "@/components/ui/button";
import { getPublicCollection } from "@/server/sharing";
import { getSessionUser } from "@/server/auth";
import { APP_NAME } from "@/lib/site";

// Shared links are secret: keep them out of search engines and Referer headers.
const PRIVATE_PAGE = { robots: { index: false, follow: false }, referrer: "no-referrer" } satisfies Metadata;

export async function generateMetadata({ params }: PageProps<"/s/[token]">): Promise<Metadata> {
  const { token } = await params;
  const data = await getPublicCollection(token);
  return { ...PRIVATE_PAGE, title: data ? data.collection.name : "Shared collection" };
}

export default async function PublicCollectionPage({ params }: PageProps<"/s/[token]">) {
  const { token } = await params;
  const [data, user] = await Promise.all([getPublicCollection(token), getSessionUser()]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between gap-4">
        <Brand href={user ? "/dashboard" : "/"} />
        <Link href={user ? "/dashboard" : "/signup"} className={buttonClasses("outline", "sm")}>
          {user ? "Your library" : `Try ${APP_NAME}`}
        </Link>
      </header>
      <main>
        {data ? (
          <SharedCollectionView data={data} />
        ) : (
          <div className="flex min-h-[50dvh] flex-col items-center justify-center text-center">
            <h1 className="text-xl font-semibold tracking-tight">This link doesn&apos;t work</h1>
            <p className="mt-1.5 max-w-sm text-sm text-muted">The owner may have turned off sharing or created a new link. Ask them for the current one.</p>
          </div>
        )}
      </main>
      <footer className="mt-12 text-center text-[12px] text-faint">
        Read-only view shared from {APP_NAME}. Links open the original pages.
      </footer>
    </div>
  );
}
