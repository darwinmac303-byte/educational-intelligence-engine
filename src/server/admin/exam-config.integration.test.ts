import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import {
  createConfigurationDraft,
  discardConfigurationDraft,
  getExamConfigurations,
  publishConfiguration,
  saveConfigurationDraft,
  setTrackStatus,
} from "./index";

// ADR-033 through the service layer: permissions, validation, and that a
// published version is neither put into use nor activated by itself.
describe.skipIf(!integrationEnabled)("exam configuration against local Supabase", () => {
  let owner: TestUser;
  let content: TestUser;
  beforeAll(async () => {
    owner = await createSignedInUser("ADR-033 Owner");
    content = await createSignedInUser("ADR-033 Content");
    await grantRole(owner.id, "super_admin");
    await grantRole(content.id, "content_admin");
  });
  afterAll(async () => {
    for (const u of [owner, content]) await deleteUser(u.id);
  });

  it("lets content_admin read but not change configurations", async () => {
    const read = await getExamConfigurations(content.client, "CBSE");
    expect(read.ok).toBe(true);
    const create = await createConfigurationDraft(content.client, "CBSE", null);
    expect(create.ok ? "ok" : create.error.code).toBe("forbidden");
    const status = await setTrackStatus(content.client, "CBSE", {
      status: "retired",
      reason: "should not be allowed",
    });
    expect(status.ok ? "ok" : status.error.code).toBe("forbidden");
  });

  it("refuses unknown tracks and malformed input before calling the database", async () => {
    const unknown = await getExamConfigurations(owner.client, "not a track");
    expect(unknown.ok ? "ok" : unknown.error.code).toBe("not_found");
    const bad = await saveConfigurationDraft(owner.client, "not-a-uuid", {});
    expect(bad.ok ? "ok" : bad.error.code).toBe("invalid_input");
    const shortReason = await setTrackStatus(owner.client, "CBSE", {
      status: "planned",
      reason: "short",
    });
    expect(shortReason.ok ? "ok" : shortReason.error.code).toBe("invalid_input");
  });

  it("validates, publishes without adopting, and never activates by itself", async () => {
    const before = await getExamConfigurations(owner.client, "CBSE");
    if (!before.ok) throw new Error(before.error.message);
    const leftover = before.value.configurations.find((c) => c.state === "draft");
    if (leftover) await discardConfigurationDraft(owner.client, leftover.id);
    const draft = await createConfigurationDraft(owner.client, "CBSE", null);
    if (!draft.ok) throw new Error(draft.error.message);

    const input = {
      classLevels: ["8", "11"],
      questionFormats: ["mcq_single"],
      syllabusVersion: before.value.syllabus_versions[0]?.code ?? "",
      markingSchemes: [],
      numericDecimalPlaces: "2",
      integerMin: "",
      integerMax: "",
      notes: "integration test",
    };
    const invalid = await saveConfigurationDraft(owner.client, draft.value, {
      ...input,
      classLevels: ["dropper"],
    });
    expect(invalid.ok ? "ok" : invalid.error.message).toContain("Class levels not allowed");

    expect((await saveConfigurationDraft(owner.client, draft.value, input)).ok).toBe(true);
    expect((await publishConfiguration(owner.client, draft.value)).ok).toBe(true);

    const after = await getExamConfigurations(owner.client, "CBSE");
    if (!after.ok) throw new Error(after.error.message);
    const published = after.value.configurations.find((c) => c.id === draft.value);
    expect(published?.state).toBe("published");
    expect(published?.class_levels).toEqual(["8", "11"]);
    expect(published?.answer_rules).toEqual({ numeric_decimal_places: 2 });
    expect(published?.is_current).toBe(false);
    expect(after.value.track.status).toBe("internal");

    const edit = await saveConfigurationDraft(owner.client, draft.value, input);
    expect(edit.ok ? "ok" : edit.error.code).toBe("forbidden");
  });
});
