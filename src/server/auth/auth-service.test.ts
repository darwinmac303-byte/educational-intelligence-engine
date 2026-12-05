import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { REGISTRATION_OPEN, signUpWithPassword } from "./auth-service";

describe("signUpWithPassword", () => {
  it("is closed and never reaches Supabase Auth", async () => {
    expect(REGISTRATION_OPEN).toBe(false);
    const signUp = vi.fn();
    const client = { auth: { signUp } } as unknown as SupabaseClient<Database>;
    const result = await signUpWithPassword(
      client,
      { email: "someone@example.test", password: "Passw0rd-long" },
      "http://localhost:3000",
    );
    expect(result).toEqual({
      ok: false,
      error: { code: "forbidden", message: "Registration is closed." },
    });
    expect(signUp).not.toHaveBeenCalled();
  });
});
