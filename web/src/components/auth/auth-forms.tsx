"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import {
  requestPasswordResetAction,
  signInAction,
  signUpAction,
  updatePasswordAction,
  type AuthFormState,
} from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";

function FormAlert({ state }: { state: AuthFormState }) {
  if (state?.error)
    return (
      <div role="alert" className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
        {state.error}
      </div>
    );
  if (state?.message)
    return (
      <div role="status" className="flex items-start gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-2.5 text-[13px] text-fg">
        <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-success" aria-hidden />
        {state.message}
      </div>
    );
  return null;
}

function Field({
  name,
  label,
  type = "text",
  autoComplete,
  state,
  defaultValue,
  extra,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  state: AuthFormState;
  defaultValue?: string;
  extra?: React.ReactNode;
}) {
  const err = state?.fieldErrors?.[name];
  return (
    <div>
      <div className="flex items-center justify-between">
        <Label htmlFor={name}>{label}</Label>
        {extra}
      </div>
      <Input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        required
        aria-invalid={Boolean(err)}
        aria-describedby={err ? `${name}-error` : undefined}
        className="h-10"
      />
      <FieldError id={`${name}-error`}>{err}</FieldError>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signInAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} defaultValue={state?.email} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        state={state}
        extra={
          <Link href="/forgot-password" className="mb-1.5 text-[13px] text-muted hover:text-fg">
            Forgot password?
          </Link>
        }
      />
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Sign in
      </Button>
    </form>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signUpAction, undefined);
  if (state?.message) return <FormAlert state={state} />;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <Field name="name" label="Name" autoComplete="name" state={state} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} defaultValue={state?.email} />
      <Field name="password" label="Password" type="password" autoComplete="new-password" state={state} />
      <p className="-mt-2 text-xs text-faint">At least 8 characters.</p>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Create account
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} defaultValue={state?.email} />
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePasswordAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <Field name="password" label="New password" type="password" autoComplete="new-password" state={state} />
      <Field name="confirm" label="Confirm new password" type="password" autoComplete="new-password" state={state} />
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Update password
      </Button>
    </form>
  );
}
