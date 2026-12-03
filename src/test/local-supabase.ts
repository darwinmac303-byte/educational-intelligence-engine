import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Helpers for integration tests against the LOCAL Supabase stack only
 * (`npm run db:start`). They never point at a hosted project: the URL must
 * be a loopback address. The service-role key here is the local stack's
 * public demo key, used only to create confirmed test users.
 */
export const integrationEnabled = process.env.SUPABASE_INTEGRATION === "1";

type LocalStatus = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };

let status: LocalStatus | undefined;

function localStatus(): LocalStatus {
  if (status) return status;
  const raw = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
  const parsed = JSON.parse(raw.slice(raw.indexOf("{"))) as LocalStatus;
  const host = new URL(parsed.API_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error("Integration tests only run against a local Supabase stack.");
  }
  status = parsed;
  return parsed;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export function anonClient(): SupabaseClient<Database> {
  const s = localStatus();
  return createClient<Database>(s.API_URL, s.ANON_KEY, noSession);
}

function adminClient(): SupabaseClient<Database> {
  const s = localStatus();
  return createClient<Database>(s.API_URL, s.SERVICE_ROLE_KEY, noSession);
}

export type TestUser = { id: string; email: string; client: SupabaseClient<Database> };

/** Creates a confirmed synthetic user (for E2E tests that sign in through the UI). */
export async function createConfirmedUser(): Promise<{
  id: string;
  email: string;
  password: string;
}> {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = `Pw-${randomUUID()}-9`;
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message ?? "no user"}`);
  return { id: data.user.id, email, password };
}

/** Creates a confirmed synthetic user and returns a client signed in as them. */
export async function createSignedInUser(fullName?: string): Promise<TestUser> {
  const email = `it-${randomUUID()}@example.test`;
  const password = `Pw-${randomUUID()}-9`;
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: fullName ? { full_name: fullName } : {},
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message ?? "no user"}`);

  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`sign-in failed: ${signIn.error.message}`);
  return { id: data.user.id, email, client };
}

export async function deleteUser(id: string): Promise<void> {
  await adminClient().auth.admin.deleteUser(id);
}

/** Grants a role to a test user (local stack only; service role bypasses RLS here by design). */
export async function grantRole(
  userId: string,
  role: Database["public"]["Enums"]["app_role"],
): Promise<void> {
  const { error } = await adminClient().from("user_roles").insert({ user_id: userId, role });
  if (error) throw new Error(`grantRole failed: ${error.message}`);
}
