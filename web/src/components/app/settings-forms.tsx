"use client";

import { useActionState, useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { deleteAccountAction, updateProfileAction } from "@/server/actions/auth";
import { Dialog } from "@/components/ui/dialog";
import { Button, buttonClasses } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";

export function ProfileForm({ displayName, email }: { displayName: string; email: string }) {
  const [state, action, pending] = useActionState(updateProfileAction, undefined);
  useEffect(() => {
    if (state?.message) toast.success(state.message);
    if (state?.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action} className="space-y-4">
      <div>
        <Label htmlFor="displayName">Name</Label>
        <Input id="displayName" name="displayName" defaultValue={displayName} maxLength={80} aria-invalid={Boolean(state?.fieldErrors?.displayName)} />
        <FieldError>{state?.fieldErrors?.displayName}</FieldError>
      </div>
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={email} disabled readOnly />
      </div>
      <div className="flex items-center justify-between">
        <Link href="/reset-password" className="text-[13px] text-muted hover:text-fg">
          Change password
        </Link>
        <Button type="submit" loading={pending}>
          Save
        </Button>
      </div>
    </form>
  );
}

export function ExportButtons() {
  return (
    <div className="flex flex-wrap gap-2">
      <a href="/api/export?format=csv" download className={buttonClasses("outline")}>
        <Download className="h-4 w-4" aria-hidden /> Download CSV
      </a>
      <a href="/api/export?format=json" download className={buttonClasses("outline")}>
        <Download className="h-4 w-4" aria-hidden /> Download JSON
      </a>
    </div>
  );
}

export function DeleteAccountForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deleteAccountAction, undefined);
  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" aria-hidden /> Delete account
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delete your account?" className="max-w-md">
        <form action={action} className="space-y-4">
          <p className="text-sm text-muted">
            This permanently deletes your account and every post, note, collection and tag in it. This can&apos;t be undone — download an export first if you want a copy.
          </p>
          <div>
            <Label htmlFor="confirm-delete">
              Type <span className="font-mono font-semibold">DELETE</span> to confirm
            </Label>
            <Input id="confirm-delete" name="confirm" autoComplete="off" aria-invalid={Boolean(state?.fieldErrors?.confirm)} />
            <FieldError>{state?.fieldErrors?.confirm}</FieldError>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={pending}>
              Delete my account
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
