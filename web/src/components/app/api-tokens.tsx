"use client";

import { useState, useTransition } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createApiToken, revokeApiToken } from "@/server/actions/tokens";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { timeAgo } from "@/lib/utils";

export interface TokenRow {
  id: string;
  name: string;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export function ApiTokens({ tokens }: { tokens: TokenRow[] }) {
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<TokenRow | null>(null);
  const [pending, startTransition] = useTransition();

  function create(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createApiToken(name || "Chrome extension");
      if (!res.ok) return void toast.error(res.error);
      setCreated(res.data.token);
      setName("");
    });
  }

  return (
    <div className="space-y-4">
      {created && (
        <div role="status" className="rounded-lg border border-success/30 bg-success/10 p-3">
          <p className="mb-2 text-[13px] font-medium">Copy this token now — you won&apos;t see it again.</p>
          <div className="flex gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-xs" data-testid="new-token">
              {created}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(created);
                setCopied(true);
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
      {tokens.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <KeyRound className="h-4 w-4 shrink-0 text-faint" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium">{t.name}</p>
                <p className="text-xs text-faint">
                  <span className="font-mono">{t.token_prefix}…</span> · created {timeAgo(t.created_at)} · {t.last_used_at ? `last used ${timeAgo(t.last_used_at)}` : "never used"}
                </p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`Revoke ${t.name}`} onClick={() => setRevoking(t)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={create} className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token name, e.g. Work laptop" aria-label="Token name" maxLength={60} />
        <Button type="submit" variant="outline" loading={pending}>
          <Plus className="h-4 w-4" aria-hidden /> Create token
        </Button>
      </form>
      <ConfirmDialog
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        title={`Revoke “${revoking?.name ?? ""}”?`}
        description="Any extension using this token will stop working until you connect it again."
        confirmLabel="Revoke token"
        onConfirm={() => {
          const t = revoking;
          setRevoking(null);
          if (!t) return;
          startTransition(async () => {
            const res = await revokeApiToken(t.id);
            if (!res.ok) toast.error(res.error);
            else toast.success(res.message);
          });
        }}
      />
    </div>
  );
}
