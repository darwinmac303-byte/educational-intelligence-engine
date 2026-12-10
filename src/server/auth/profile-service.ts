import "server-only";
import type { Tables, TablesUpdate } from "@/lib/database.types";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import { fieldErrors, profileUpdateSchema } from "./schemas";

export type Profile = {
  readonly id: string;
  readonly displayName: string | null;
  readonly classLevel: string | null;
  readonly dateOfBirth: string | null;
  readonly preferredLanguage: string;
  readonly onboardingCompletedAt: string | null;
};

const PROFILE_COLUMNS =
  "id, display_name, class_level, date_of_birth, preferred_language, onboarding_completed_at";

function toProfile(
  row: Pick<
    Tables<"profiles">,
    | "id"
    | "display_name"
    | "class_level"
    | "date_of_birth"
    | "preferred_language"
    | "onboarding_completed_at"
  >,
): Profile {
  return {
    id: row.id,
    displayName: row.display_name,
    classLevel: row.class_level,
    dateOfBirth: row.date_of_birth,
    preferredLanguage: row.preferred_language,
    onboardingCompletedAt: row.onboarding_completed_at,
  };
}

/** The caller's own profile. RLS makes any other id return nothing. */
export async function getOwnProfile(client: UserClient, userId: string): Promise<Result<Profile>> {
  const { data, error } = await client
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    log("error", "profile.read_failed", { code: error.code });
    return err("internal", "Could not load your profile.");
  }
  if (!data) return err("not_found", "Profile not found.");
  return ok(toProfile(data));
}

export async function updateOwnProfile(
  client: UserClient,
  userId: string,
  raw: unknown,
): Promise<Result<Profile>> {
  const parsed = profileUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return err("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const input = parsed.data;
  const patch: TablesUpdate<"profiles"> = {};
  if (input.displayName !== undefined) patch.display_name = input.displayName;
  if (input.classLevel !== undefined) patch.class_level = input.classLevel;
  if (input.dateOfBirth !== undefined) patch.date_of_birth = input.dateOfBirth;
  if (input.onboardingCompleted) patch.onboarding_completed_at = new Date().toISOString();
  if (Object.keys(patch).length === 0) return getOwnProfile(client, userId);

  const { data, error } = await client
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select(PROFILE_COLUMNS)
    .maybeSingle();
  if (error) {
    log("error", "profile.update_failed", { code: error.code });
    return err("internal", "Could not save your profile.");
  }
  if (!data) return err("not_found", "Profile not found.");
  return ok(toProfile(data));
}
