"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, PlugZap, ShieldAlert } from "lucide-react";
import { createApiToken } from "@/server/actions/tokens";
import { Button, buttonClasses } from "@/components/ui/button";
import { LogoMark } from "@/components/brand";

type ChromeRuntime = { sendMessage: (id: string, msg: unknown, cb: (res: unknown) => void) => void; lastError?: { message?: string } };

function chromeRuntime(): ChromeRuntime | null {
  const c = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome;
  return c?.runtime?.sendMessage ? c.runtime : null;
}

export function ConnectExtension({ extensionId, requestedId, apiBase }: { extensionId: string | null; requestedId: string | null; apiBase: string }) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!extensionId) {
    return (
      <Card icon={<ShieldAlert className="h-5 w-5 text-danger" />} title="Unknown extension">
        <p className="text-sm text-muted">
          {requestedId ? "This request didn't come from the official extension, so no access was granted." : "Open this page from the extension's “Connect” button."}
        </p>
        <Link href="/settings" className={buttonClasses("outline", "md", "mt-5")}>
          Manage tokens in Settings
        </Link>
      </Card>
    );
  }

  function connect() {
    setError(null);
    startTransition(async () => {
      const runtime = chromeRuntime();
      if (!runtime) {
        setState("error");
        setError("Couldn't reach the extension. Open this page in Chrome with the extension installed.");
        return;
      }
      const res = await createApiToken("Chrome extension");
      if (!res.ok) {
        setState("error");
        setError(res.error);
        return;
      }
      runtime.sendMessage(extensionId!, { type: "postshelf:connect", token: res.data.token, apiBase }, (reply) => {
        const ok = (reply as { ok?: boolean } | undefined)?.ok;
        if (runtime.lastError || !ok) {
          setState("error");
          setError("The extension didn't accept the connection. Make sure it's installed and up to date.");
        } else {
          setState("done");
        }
      });
    });
  }

  if (state === "done") {
    return (
      <Card icon={<CheckCircle2 className="h-5 w-5 text-success" />} title="Extension connected">
        <p className="text-sm text-muted">You can close this tab. Right-click any link → Save to Postshelf, or click the extension on a LinkedIn post.</p>
        <p className="mt-3 text-xs text-faint">Revoke access any time in Settings → Browser extension.</p>
      </Card>
    );
  }

  return (
    <Card icon={<PlugZap className="h-5 w-5 text-accent" />} title="Connect the browser extension?">
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        <li>It will be able to save posts and read your collection and tag names.</li>
        <li>It can&apos;t read your notes, change or delete anything, or access LinkedIn on your behalf.</li>
      </ul>
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <Button onClick={connect} loading={pending}>
          Connect extension
        </Button>
        <Link href="/dashboard" className={buttonClasses("ghost")}>
          Cancel
        </Link>
      </div>
    </Card>
  );
}

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <div className="mb-4 flex items-center gap-3">
        <LogoMark />
        <span className="text-faint">↔</span>
        <span className="flex h-7 w-7 items-center justify-center">{icon}</span>
      </div>
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <div className="mt-2">{children}</div>
    </div>
  );
}
