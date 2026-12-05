"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Check, Copy, Link2, Loader2, RefreshCw, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { cancelInvite, inviteToCollection, loadShareState, removeMember, setShareLink } from "@/server/actions/sharing";
import type { ShareState } from "@/server/sharing";
import { shareUrl } from "@/lib/shared-collection";
import { APP_NAME } from "@/lib/site";

export function ShareDialog({ open, onClose, collectionId, collectionName }: { open: boolean; onClose: () => void; collectionId: string; collectionName: string }) {
  const [state, setState] = useState<ShareState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadShareState(collectionId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setState(res.data);
        setLoadError(null);
      } else setLoadError(res.error);
    });
    return () => {
      cancelled = true;
    };
  }, [open, collectionId]);

  const link = state?.token ? shareUrl(window.location.origin, state.token) : null;

  function changeLink(action: "enable" | "reset" | "disable") {
    startTransition(async () => {
      const res = await setShareLink(collectionId, action);
      if (!res.ok) return void toast.error(res.error);
      setState((s) => (s ? { ...s, token: res.data.token } : s));
      setCopied(false);
      toast.success(res.message);
    });
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  function invite(e: FormEvent) {
    e.preventDefault();
    setEmailError(undefined);
    startTransition(async () => {
      const res = await inviteToCollection(collectionId, email);
      if (!res.ok) {
        setEmailError(res.fieldErrors?.email ?? res.error);
        return;
      }
      setEmail("");
      toast.success(res.message);
      const fresh = await loadShareState(collectionId);
      if (fresh.ok) setState(fresh.data);
    });
  }

  function cancel(id: string) {
    startTransition(async () => {
      const res = await cancelInvite(id);
      if (!res.ok) return void toast.error(res.error);
      setState((s) => (s ? { ...s, invites: s.invites.filter((i) => i.id !== id) } : s));
      toast.success(res.message);
    });
  }

  function remove(userId: string) {
    startTransition(async () => {
      const res = await removeMember(collectionId, userId);
      if (!res.ok) return void toast.error(res.error);
      setState((s) => (s ? { ...s, members: s.members.filter((m) => m.user_id !== userId) } : s));
      toast.success(res.message);
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Share “${collectionName}”`}
      description="People you share with can view the links, titles, descriptions and tags in this collection. Your private notes and archived posts are never shared."
    >
      {!state ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted">
          {loadError ?? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…
            </>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="share-link-heading">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="share-link-heading" className="flex items-center gap-1.5 text-sm font-medium">
                  <Link2 className="h-4 w-4" aria-hidden /> Anyone with the link
                </h3>
                <p className="mt-0.5 text-[13px] text-muted">{link ? "Anyone who has the link can view, without signing in." : "Off. Only you and people you invite can view."}</p>
              </div>
              <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Share with anyone who has the link"
                  checked={Boolean(link)}
                  disabled={pending}
                  onChange={(e) => changeLink(e.target.checked ? "enable" : "disable")}
                  className="h-4 w-4 accent-[var(--fg)]"
                />
              </label>
            </div>
            {link && (
              <div className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <Input readOnly value={link} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className="font-mono text-[12px]" />
                  <Button variant="outline" onClick={copy} aria-label="Copy link">
                    {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <button type="button" onClick={() => changeLink("reset")} disabled={pending} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Create a new link (the old one stops working)
                </button>
              </div>
            )}
          </section>

          <section aria-labelledby="share-people-heading" className="border-t border-border pt-5">
            <h3 id="share-people-heading" className="text-sm font-medium">
              People
            </h3>
            <form onSubmit={invite} className="mt-2" noValidate>
              <Label htmlFor="share-email" className="sr-only">
                Email address
              </Label>
              <div className="flex gap-2">
                <Input
                  id="share-email"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(emailError) || undefined}
                  aria-describedby={emailError ? "share-email-error" : undefined}
                  autoComplete="off"
                />
                <Button type="submit" loading={pending} disabled={!email.trim()}>
                  Invite
                </Button>
              </div>
              <FieldError id="share-email-error">{emailError}</FieldError>
              <p className="mt-1.5 text-[12px] text-faint">They can view (not edit). No email is sent: tell them to sign in to {APP_NAME} with this address and open “Shared with you”.</p>
            </form>

            {(state.members.length > 0 || state.invites.length > 0) && (
              <ul className="mt-4 divide-y divide-border rounded-lg border border-border" aria-label="People with access">
                {state.members.map((m) => (
                  <li key={m.user_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{m.email}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-[12px] text-faint">Can view</span>
                      <Button variant="ghost" size="icon-sm" onClick={() => remove(m.user_id)} disabled={pending} aria-label={`Remove ${m.email}`} title="Remove access">
                        <UserMinus className="h-4 w-4" aria-hidden />
                      </Button>
                    </span>
                  </li>
                ))}
                {state.invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-muted">{i.email}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-[12px] text-faint">Invited</span>
                      <Button variant="ghost" size="icon-sm" onClick={() => cancel(i.id)} disabled={pending} aria-label={`Cancel invitation for ${i.email}`} title="Cancel invitation">
                        <X className="h-4 w-4" aria-hidden />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
