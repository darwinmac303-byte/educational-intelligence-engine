import "server-only";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";

export type FeatureFlag = {
  readonly key: string;
  readonly enabled: boolean;
  readonly description: string | null;
};

/** All feature flags (readable by every role; writable by none from a client). */
export async function listFeatureFlags(client: UserClient): Promise<Result<FeatureFlag[]>> {
  const { data, error } = await client
    .from("feature_flags")
    .select("key, enabled, description")
    .order("key");
  if (error) {
    log("error", "platform.flags_failed", { code: error.code });
    return err("internal", "Could not load feature flags.");
  }
  return ok(data);
}
