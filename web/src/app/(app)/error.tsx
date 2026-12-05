"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto max-w-md py-20 text-center">
      <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-danger-soft text-danger">
        <AlertTriangle className="h-5 w-5" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold tracking-tight">Something went wrong</h2>
      <p className="mt-1.5 text-sm text-muted">We couldn&apos;t load this page. Your data is safe — try again in a moment.</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-faint">Ref: {error.digest}</p>}
      <Button className="mt-6" variant="outline" onClick={reset}>
        <RotateCcw className="h-4 w-4" /> Try again
      </Button>
    </div>
  );
}
