import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "eval/**", "supabase/**"]),
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    // The service-role client bypasses RLS. Only the service layer may import it
    // (docs/SECURITY.md §4, ADR-004).
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/supabase/admin", "**/server/supabase/admin"],
              message: "The service-role client may only be used inside src/server/.",
            },
          ],
        },
      ],
    },
  },
  {
    // UI components never reach into the service layer directly; pages and
    // route handlers pass data to them (CLAUDE.md §4).
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/*", "**/server/*"],
              message: "Components must not import the service layer.",
            },
          ],
        },
      ],
    },
  },
]);
