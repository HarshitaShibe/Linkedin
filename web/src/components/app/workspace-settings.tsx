"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Pencil, Trash2, UserMinus, UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FieldError, Input, Label, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/misc";
import {
  cancelWorkspaceInvite,
  deleteWorkspace,
  inviteToWorkspace,
  leaveWorkspace,
  removeWorkspaceMember,
  setMemberRole,
} from "@/server/actions/workspaces";
import { assignableRoles, canManageMember, KIND_LABEL, ROLE_HELP, ROLE_LABEL, type InviteRole, type WorkspaceKind, type WorkspaceRole } from "@/lib/workspaces";
import { WorkspaceFormDialog } from "./workspace-switcher";

interface Props {
  me: string;
  myRole: WorkspaceRole;
  workspace: { id: string; name: string; kind: WorkspaceKind; description: string | null };
  members: { user_id: string; email: string; role: WorkspaceRole }[];
  invites: { id: string; email: string; role: InviteRole }[];
}

export function WorkspaceSettings({ me, myRole, workspace, members, invites }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editOpen, setEditOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [email, setEmail] = useState("");
  const roles = assignableRoles(myRole);
  const [role, setRole] = useState<InviteRole>(roles.includes("editor") ? "editor" : "viewer");
  const [emailError, setEmailError] = useState<string | undefined>();
  const canManage = roles.length > 0;

  function run<T>(fn: () => Promise<{ ok: boolean; error?: string; message?: string; data?: T }>, after?: (data?: T) => void) {
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "Something went wrong.");
      if (res.message) toast.success(res.message);
      after?.(res.data);
      router.refresh();
    });
  }

  function invite(e: FormEvent) {
    e.preventDefault();
    setEmailError(undefined);
    startTransition(async () => {
      const res = await inviteToWorkspace(workspace.id, email, role);
      if (!res.ok) return void setEmailError(res.fieldErrors?.email ?? res.error);
      setEmail("");
      toast.success(res.message);
      router.refresh();
    });
  }

  return (
    <>
      <PageHeader
        title={workspace.name}
        description={`${KIND_LABEL[workspace.kind]} workspace · Your role: ${ROLE_LABEL[myRole]}${workspace.description ? ` · ${workspace.description}` : ""}`}
        icon={<UsersRound className="h-5 w-5" />}
        actions={
          canManage ? (
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </Button>
          ) : undefined
        }
      />

      <section aria-labelledby="members-heading" className="mb-8">
        <h2 id="members-heading" className="mb-3 text-sm font-medium">
          Members ({members.length})
        </h2>
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface" aria-label="Members">
          {members.map((m) => {
            const manageable = m.user_id !== me && canManageMember(myRole, m.role);
            return (
              <li key={m.user_id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0 truncate text-sm">
                  {m.email}
                  {m.user_id === me && <span className="ml-1.5 text-faint">(you)</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {manageable ? (
                    <>
                      <Select
                        aria-label={`Role for ${m.email}`}
                        value={m.role}
                        disabled={pending}
                        onChange={(e) => run(() => setMemberRole(workspace.id, m.user_id, e.target.value as InviteRole))}
                        className="h-8 w-auto text-[13px]"
                      >
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                      <Button variant="ghost" size="icon-sm" disabled={pending} onClick={() => run(() => removeWorkspaceMember(workspace.id, m.user_id))} aria-label={`Remove ${m.email}`} title="Remove from workspace">
                        <UserMinus className="h-4 w-4" aria-hidden />
                      </Button>
                    </>
                  ) : (
                    <span className="text-[13px] text-muted" title={ROLE_HELP[m.role]}>
                      {ROLE_LABEL[m.role]}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {canManage && (
        <section aria-labelledby="invite-heading" className="mb-8">
          <h2 id="invite-heading" className="mb-3 text-sm font-medium">
            Invite people
          </h2>
          <form onSubmit={invite} noValidate className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor="ws-invite-email" className="sr-only">
                  Email address
                </Label>
                <Input
                  id="ws-invite-email"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(emailError) || undefined}
                  aria-describedby={emailError ? "ws-invite-error" : undefined}
                  autoComplete="off"
                />
              </div>
              <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as InviteRole)} className="sm:w-36">
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
              <Button type="submit" loading={pending} disabled={!email.trim()}>
                Invite
              </Button>
            </div>
            <FieldError id="ws-invite-error">{emailError}</FieldError>
            <p className="mt-2 text-[12px] text-faint">
              {ROLE_LABEL[role]}: {ROLE_HELP[role].toLowerCase()}. No email is sent yet: ask them to sign in with this address and open “Shared with you”.
            </p>
          </form>

          {invites.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border" aria-label="Pending invitations">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 truncate text-muted">{i.email}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-[12px] text-faint">Invited · {ROLE_LABEL[i.role]}</span>
                    <Button variant="ghost" size="icon-sm" disabled={pending} onClick={() => run(() => cancelWorkspaceInvite(i.id))} aria-label={`Cancel invitation for ${i.email}`} title="Cancel invitation">
                      <X className="h-4 w-4" aria-hidden />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="danger-heading" className="rounded-xl border border-border p-4">
        <h2 id="danger-heading" className="text-sm font-medium">
          {myRole === "owner" ? "Delete workspace" : "Leave workspace"}
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          {myRole === "owner"
            ? "Deletes the workspace and every collection, post and tag in it, for everyone. This can't be undone."
            : "You'll lose access to this workspace. Someone with admin rights can invite you again."}
        </p>
        <div className="mt-3">
          {myRole === "owner" ? (
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" aria-hidden /> Delete workspace
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setLeaveOpen(true)}>
              <LogOut className="h-4 w-4" aria-hidden /> Leave workspace
            </Button>
          )}
        </div>
      </section>

      {canManage && <WorkspaceFormDialog key={editOpen ? "open" : "closed"} open={editOpen} onClose={() => setEditOpen(false)} workspace={workspace} />}
      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        loading={pending}
        title={`Leave “${workspace.name}”?`}
        description="You'll lose access to its collections and posts."
        confirmLabel="Leave workspace"
        onConfirm={() => run(() => leaveWorkspace(workspace.id), () => router.push("/dashboard"))}
      />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        loading={pending}
        title={`Delete “${workspace.name}”?`}
        description="Every collection, post and tag in this workspace will be permanently deleted for all members."
        confirmLabel="Delete workspace"
        confirmDisabled={confirmName.trim() !== workspace.name}
        onConfirm={() => run(() => deleteWorkspace(workspace.id), () => router.push("/dashboard"))}
      >
        <Label htmlFor="ws-confirm-name" className="mt-4 block">
          Type <strong>{workspace.name}</strong> to confirm
        </Label>
        <Input id="ws-confirm-name" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
      </ConfirmDialog>
    </>
  );
}
