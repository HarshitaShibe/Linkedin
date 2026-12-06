import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, OrDivider } from "@/components/auth/auth-card";
import { GoogleButton } from "@/components/auth/google-button";
import { LoginForm } from "@/components/auth/auth-forms";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : undefined);
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to your library."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="font-medium text-fg hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      {sp.ended === "1" && (
        <p role="status" className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted">
          You were signed out because that account no longer exists. Sign in with another account or create a new one.
        </p>
      )}
      <GoogleButton next={next} />
      <OrDivider />
      <LoginForm next={next} />
    </AuthCard>
  );
}
