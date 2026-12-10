import { describe, expect, it } from "vitest";
import { describeAudit, shownCount, statusLabel } from "./format";

describe("admin formatting", () => {
  it("never prints a suppressed count as a number", () => {
    expect(shownCount(null)).toBe("Hidden");
    expect(shownCount(0)).toBe("0");
    expect(shownCount(12345)).toBe("12,345");
  });
  it("labels status words", () => {
    expect(statusLabel("agent_prechecked")).toBe("Agent prechecked");
  });
});

describe("describeAudit", () => {
  const base = { entity: "user_roles", entityId: "x", before: null, after: null };
  it("describes role grants and revokes", () => {
    expect(
      describeAudit({ ...base, action: "user_roles.insert", after: { role: "support" } }),
    ).toBe("Role granted: Support");
    expect(
      describeAudit({ ...base, action: "user_roles.delete", before: { role: "content_admin" } }),
    ).toBe("Role revoked: Content admin");
  });
  it("describes suspensions and flags", () => {
    expect(
      describeAudit({
        ...base,
        action: "students.status_changed",
        after: { account_status: "suspended" },
      }),
    ).toBe("Student account suspended");
    expect(
      describeAudit({
        ...base,
        action: "feature_flags.updated",
        entityId: "ads.enabled",
        after: { enabled: false },
      }),
    ).toBe("Setting ads.enabled turned off");
  });
  it("falls back to entity and verb", () => {
    expect(describeAudit({ ...base, entity: "chapters", action: "chapters.update" })).toBe(
      "Chapters: update",
    );
  });
});
