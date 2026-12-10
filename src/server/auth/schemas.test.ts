import { describe, expect, it } from "vitest";
import { emailPasswordSchema, enrollmentSchema, fieldErrors, profileUpdateSchema } from "./schemas";

describe("emailPasswordSchema", () => {
  it("accepts a valid email and password", () => {
    expect(
      emailPasswordSchema.safeParse({ email: "a@example.test", password: "abcd1234" }).success,
    ).toBe(true);
  });

  it.each([
    [{ email: "nope", password: "abcd1234" }, "email"],
    [{ email: "a@example.test", password: "short1" }, "password"],
    [{ email: "a@example.test", password: "lettersonly" }, "password"],
    [{ email: "a@example.test", password: "12345678" }, "password"],
  ])("rejects %j on %s", (input, field) => {
    const parsed = emailPasswordSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(Object.keys(fieldErrors(parsed.error))).toContain(field);
  });
});

describe("profileUpdateSchema", () => {
  it("trims names and accepts known class levels", () => {
    const parsed = profileUpdateSchema.parse({ displayName: "  Asha  ", classLevel: "12" });
    expect(parsed).toEqual({ displayName: "Asha", classLevel: "12" });
  });

  it.each([
    [{ displayName: "" }],
    [{ displayName: "x".repeat(81) }],
    [{ classLevel: "13" }],
    [{ dateOfBirth: "2999-01-01" }],
    [{ dateOfBirth: "01/02/2008" }],
    [{ id: "someone-else" }],
  ])("rejects %j", (input) => {
    expect(profileUpdateSchema.safeParse(input).success).toBe(false);
  });

  it("accepts only true for onboarding completion (the server sets the time)", () => {
    expect(profileUpdateSchema.parse({ onboardingCompleted: true })).toEqual({
      onboardingCompleted: true,
    });
    expect(profileUpdateSchema.safeParse({ onboardingCompleted: false }).success).toBe(false);
    expect(
      profileUpdateSchema.safeParse({ onboardingCompletedAt: "2026-01-01T00:00:00Z" }).success,
    ).toBe(false);
  });
});

describe("enrollmentSchema", () => {
  const trackId = "0b7a3c1e-5d2f-4a8b-9c3d-1e2f3a4b5c6d";

  it("coerces the target year and defaults isPrimary to false", () => {
    expect(enrollmentSchema.parse({ trackId, targetYear: "2027" })).toEqual({
      trackId,
      targetYear: 2027,
      isPrimary: false,
    });
  });

  it.each([
    [{ trackId: "not-a-uuid" }],
    [{ trackId, targetYear: 1999 }],
    [{ trackId, userId: trackId }],
  ])("rejects %j", (input) => {
    expect(enrollmentSchema.safeParse(input).success).toBe(false);
  });
});
