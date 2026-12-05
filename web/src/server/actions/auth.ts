"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, passwordSchema } from "@/lib/validation";
import { safeNextPath } from "@/lib/safe-redirect";
import { publicEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export type AuthFormState = { error?: string; message?: string; fieldErrors?: Record<string, string>; email?: string } | undefined;

function firstErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? "form");
    out[k] ??= i.message;
  }
  return out;
}

async function siteOrigin() {
  // Prefer the configured site URL so links in emails are never derived from a spoofable Host header in production.
  if (process.env.NODE_ENV === "production") return publicEnv.siteUrl;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : publicEnv.siteUrl;
}

/** Generic message: never reveal whether an email is registered. */
const BAD_CREDENTIALS = "Incorrect email or password.";

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({ email: emailSchema, password: z.string().min(1, "Enter your password.").max(72) })
    .safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { fieldErrors: firstErrors(parsed.error.issues), email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") return { error: "Confirm your email first — check your inbox for the link.", email };
    if (error.status === 429) return { error: "Too many attempts. Wait a minute and try again.", email };
    if (error.code !== "invalid_credentials") logger.warn("auth.sign_in_failed", { code: error.code, status: error.status });
    return { error: BAD_CREDENTIALS, email };
  }
  redirect(safeNextPath(String(formData.get("next") ?? "")));
}

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Enter your name.").max(80),
      email: emailSchema,
      password: passwordSchema,
    })
    .safeParse({ name: formData.get("name"), email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { fieldErrors: firstErrors(parsed.error.issues), email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.name },
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=/dashboard`,
    },
  });
  if (error) {
    if (error.code === "weak_password") return { fieldErrors: { password: error.message }, email };
    if (error.status === 429) return { error: "Too many attempts. Wait a minute and try again.", email };
    if (error.code === "user_already_exists") return { error: "An account with this email already exists. Sign in instead.", email };
    logger.warn("auth.sign_up_failed", { code: error.code, status: error.status });
    return { error: "Could not create your account. Please try again.", email };
  }
  if (data.session) redirect("/dashboard");
  return { message: "Check your inbox to confirm your email, then sign in.", email };
}

export async function requestPasswordResetAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { fieldErrors: { email: parsed.error.issues[0]?.message ?? "Enter a valid email." }, email };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/reset-password`,
  });
  if (error && error.status === 429) return { error: "Too many requests. Wait a minute and try again.", email };
  if (error) logger.warn("auth.reset_request_failed", { code: error.code, status: error.status });
  // Same response whether or not the account exists.
  return { message: "If an account exists for that email, a reset link is on its way.", email };
}

export async function updatePasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({ password: passwordSchema, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "Passwords don't match.", path: ["confirm"] })
    .safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { fieldErrors: firstErrors(parsed.error.issues) };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: "Choose a password different from your current one." } };
    if (error.code === "weak_password") return { fieldErrors: { password: error.message } };
    logger.warn("auth.update_password_failed", { code: error.code, status: error.status });
    return { error: "Could not update your password. Please try again." };
  }
  redirect("/dashboard?password=updated");
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function updateProfileAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z.object({ displayName: z.string().trim().min(1, "Enter a name.").max(80) }).safeParse({ displayName: formData.get("displayName") });
  if (!parsed.success) return { fieldErrors: firstErrors(parsed.error.issues) };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { error: "You're signed out. Sign in again." };
  const { error } = await supabase.from("profiles").update({ display_name: parsed.data.displayName }).eq("id", uid);
  if (error) {
    logger.error("profile.update_failed", error);
    return { error: "Could not save your profile." };
  }
  return { message: "Profile saved." };
}

const DELETE_PHRASE = "DELETE";

/** Permanently delete the signed-in account and all of its data (cascades in Postgres). */
export async function deleteAccountAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (String(formData.get("confirm") ?? "").trim() !== DELETE_PHRASE) {
    return { fieldErrors: { confirm: `Type ${DELETE_PHRASE} to confirm.` } };
  }
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { error: "You're signed out. Sign in again." };
  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    logger.error("account.delete_failed", error);
    return { error: "Could not delete your account. Please try again or contact support." };
  }
  logger.info("account.deleted");
  // The auth user no longer exists; clear the local session cookies.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/?account=deleted");
}
