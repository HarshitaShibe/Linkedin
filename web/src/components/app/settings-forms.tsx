"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { updateProfileAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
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
