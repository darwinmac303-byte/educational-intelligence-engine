import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** A Supabase client acting as the signed-in user (or anon). RLS applies. */
export type UserClient = SupabaseClient<Database>;
