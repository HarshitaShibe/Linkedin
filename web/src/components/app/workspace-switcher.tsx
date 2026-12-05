"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/input";
import { createWorkspace, switchSpace, updateWorkspace } from "@/lib/actions/workspaces";
import { KIND_LABEL, ROLE_LABEL, WORKSPACE_KINDS, type WorkspaceKind } from "@/lib/workspaces";
import { useLibrary } from "./library-context";

const NEW = "__new__";

/** Choose which library the app shows: Personal, or one of your workspaces. */
export function WorkspaceSwitcher() {
  const { space, workspaces } = useLibrary();
  const [pending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const router = useRouter();

  function onChange(value: string) {
    if (value === NEW) return setCreating(true);
    startTransition(async () => {
      const res = await switchSpace(value || null);
      if (!res.ok) return void toast.error(res.error);
      router.push("/dashboard");
      router.refresh();
    });
  }

  return (
    <div>
      <Label htmlFor="workspace-switcher" className="sr-only">
        Library
      </Label>
      <Select id="workspace-switcher" value={space.id ?? ""} onChange={(e) => onChange(e.target.value)} disabled={pending} className="w-full font-medium">
        <option value="">Personal library</option>
        {workspaces.length > 0 && (
          <optgroup label="Workspaces">
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {w.role === "viewer" ? " (view only)" : ""}
              </option>
            ))}
          </optgroup>
        )}
        <option value={NEW}>+ New workspace…</option>
      </Select>
      {space.id && (
        <p className="mt-1 px-1 text-[11px] text-faint">
          {KIND_LABEL[space.kind as WorkspaceKind]} workspace · {ROLE_LABEL[space.role]}
        </p>
      )}
      <WorkspaceFormDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

export function WorkspaceFormDialog({
  open,
  onClose,
  workspace,
}: {
  open: boolean;
  onClose: () => void;
  workspace?: { id: string; name: string; kind: WorkspaceKind; description: string | null };
}) {
  const [name, setName] = useState(workspace?.name ?? "");
  const [kind, setKind] = useState<WorkspaceKind>(workspace?.kind ?? "team");
  const [description, setDescription] = useState(workspace?.description ?? "");
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    startTransition(async () => {
      const input = { name, kind, description };
      const res = workspace ? await updateWorkspace(workspace.id, input) : await createWorkspace(input);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        return void toast.error(res.error);
      }
      toast.success(res.message);
      onClose();
      if (!workspace) {
        setName("");
        setDescription("");
        router.push("/workspace");
      }
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={workspace ? "Edit workspace" : "New workspace"}
      description={workspace ? undefined : "A shared library with its own collections, posts and tags. Invite people as admins, editors or viewers. Your personal library stays private."}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="ws-name">Name</Label>
          <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required aria-invalid={Boolean(errors.name) || undefined} aria-describedby={errors.name ? "ws-name-error" : undefined} data-autofocus />
          <FieldError id="ws-name-error">{errors.name}</FieldError>
        </div>
        <div>
          <Label htmlFor="ws-kind">Type</Label>
          <Select id="ws-kind" value={kind} onChange={(e) => setKind(e.target.value as WorkspaceKind)}>
            {WORKSPACE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="ws-description">Description (optional)</Label>
          <Textarea id="ws-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} aria-invalid={Boolean(errors.description) || undefined} />
          <FieldError>{errors.description}</FieldError>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            {workspace ? "Save" : "Create workspace"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
