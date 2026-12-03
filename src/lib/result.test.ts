import { describe, expect, it } from "vitest";
import { err, httpStatusFor, ok } from "./result";

describe("result helpers", () => {
  it("builds success and error values", () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err("not_found", "Missing")).toEqual({
      ok: false,
      error: { code: "not_found", message: "Missing" },
    });
    expect(err("invalid_input", "Bad", { email: "Required" })).toEqual({
      ok: false,
      error: { code: "invalid_input", message: "Bad", fields: { email: "Required" } },
    });
  });

  it.each([
    ["invalid_input", 400],
    ["unauthenticated", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["conflict", 409],
    ["internal", 500],
  ] as const)("maps %s to HTTP %i", (code, status) => {
    expect(httpStatusFor(code)).toBe(status);
  });
});
