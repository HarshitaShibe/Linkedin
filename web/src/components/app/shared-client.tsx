"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { leaveCollection, respondToInvite } from "@/server/actions/sharing";
import { respondToWorkspaceInvite } from "@/server/actions/workspaces";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function InviteActions({ inviteId, name }: { inviteId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  function respond(accept: boolean) {
    startTransition(async () => {
      const res = await respondToInvite(inviteId, accept);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      if (res.data.collectionId) router.push(`/shared/${res.data.collectionId}`);
      else router.refresh();
    });
  }
  return (
    <div className="flex shrink-0 gap-2">
      <Button variant="outline" size="sm" onClick={() => respond(false)} disabled={pending} aria-label={`Decline invitation to ${name}`}>
        Decline
      </Button>
      <Button size="sm" onClick={() => respond(true)} loading={pending} aria-label={`Accept invitation to ${name}`}>
        Accept
      </Button>
    </div>
  );
}

export function LeaveCollectionButton({ collectionId, name }: { collectionId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  function leave() {
    startTransition(async () => {
      const res = await leaveCollection(collectionId);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.push("/shared");
    });
  }
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <LogOut className="h-4 w-4" aria-hidden /> Leave
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={leave}
        loading={pending}
        title={`Leave “${name}”?`}
        description="You'll lose access. The owner can invite you again."
        confirmLabel="Leave collection"
      />
    </>
  );
}

export function WorkspaceInviteActions({ inviteId, name }: { inviteId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  function respond(accept: boolean) {
    startTransition(async () => {
      const res = await respondToWorkspaceInvite(inviteId, accept);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      if (res.data.workspaceId) router.push("/dashboard");
      router.refresh();
    });
  }
  return (
    <div className="flex shrink-0 gap-2">
      <Button variant="outline" size="sm" onClick={() => respond(false)} disabled={pending} aria-label={`Decline invitation to ${name}`}>
        Decline
      </Button>
      <Button size="sm" onClick={() => respond(true)} loading={pending} aria-label={`Join ${name}`}>
        Join
      </Button>
    </div>
  );
}
