import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-sm text-faint">404</p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
      <p className="mt-1.5 text-sm text-muted">It may have been deleted, or the link is wrong.</p>
      <Link href="/dashboard" className={buttonClasses("outline", "md", "mt-6")}>Go to dashboard</Link>
    </main>
  );
}
