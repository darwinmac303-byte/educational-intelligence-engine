import { describe, expect, it } from "vitest";
import { EnvError, parsePublicEnv } from "./env";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_example_key_value",
};

describe("parsePublicEnv", () => {
  it("accepts a complete configuration", () => {
    expect(parsePublicEnv(valid)).toEqual(valid);
  });

  it("names every missing variable without echoing values", () => {
    try {
      parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "not a url" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      const envError = error as EnvError;
      expect(envError.variables).toEqual([
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ]);
      expect(envError.message).not.toContain("not a url");
    }
  });

  it("rejects non-http URLs", () => {
    expect(() =>
      parsePublicEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: "ftp://example.test" }),
    ).toThrow(EnvError);
  });
});
