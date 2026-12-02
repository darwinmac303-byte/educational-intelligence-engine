import { z } from "zod";

/**
 * Public configuration. These two values are safe in the browser bundle:
 * the anon/publishable key only carries the permissions RLS grants to
 * `anon` and `authenticated` (docs/SECURITY.md §4). Secrets never go here.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export class EnvError extends Error {
  constructor(public readonly variables: readonly string[]) {
    // Name the variables, never echo their values.
    super(`Missing or invalid environment variables: ${variables.join(", ")}`);
    this.name = "EnvError";
  }
}

export function parsePublicEnv(source: Record<string, string | undefined>): PublicEnv {
  const parsed = publicEnvSchema.safeParse(source);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new EnvError(names);
  }
  return parsed.data;
}

let cached: PublicEnv | undefined;

/** Reads and validates the public env once. Next.js inlines NEXT_PUBLIC_* at build time. */
export function getPublicEnv(): PublicEnv {
  cached ??= parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return cached;
}
