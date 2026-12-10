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
    // route handlers pass data to them (CLAUDE.md §4). Type-only imports are
    // allowed: they are erased at build time, so a component can name the
    // shape of the data a page passes it (AttemptView, WeaknessReport)
    // without importing any server code. The service-role rule above still
    // applies to components in full.
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/*", "**/server/*"],
              message: "Components must not import the service layer.",
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
  {
    // The platform uses the Intelligence Engine only through its public entry
    // point (src/server/engine/index.ts), so the boundary stays explicit.
    files: ["src/server/**/*.ts"],
    ignores: ["src/server/engine/**", "src/server/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)engine/(?!index(\\.ts)?$).+",
              message:
                "Import the engine from its entry point (engine/index.ts or @/server/engine).",
            },
          ],
        },
      ],
    },
  },
]);
