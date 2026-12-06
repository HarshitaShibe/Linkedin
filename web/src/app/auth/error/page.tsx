import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

export default async function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  const { reason } = await searchParams;
  const text =
    reason === "provider"
      ? "The sign-in provider returned an error or the request was cancelled."
      : reason === "session"
        ? "We couldn't check your session just now. Try again in a moment."
        : "This link is invalid or has expired. Links can only be used once.";
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-danger-soft text-danger">
          <AlertTriangle className="h-5 w-5" aria-hidden />
        </div>
        <h1 className="text-lg font-semibold">Couldn&apos;t sign you in</h1>
        <p className="mt-1.5 text-sm text-muted">{text}</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/login" className={buttonClasses("primary")}>Back to sign in</Link>
          <Link href="/forgot-password" className={buttonClasses("outline")}>Reset password</Link>
        </div>
      </div>
    </main>
  );
}
