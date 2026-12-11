import { describe, expect, it } from "vitest";
import { notesAccessFor, studyNotesPreviewEnabled } from "./access";

describe("notesAccessFor", () => {
  it("allows a student with a JEE Main or JEE Advanced enrolment", () => {
    expect(notesAccessFor([{ trackCode: "JEE_MAIN" }])).toEqual({ allowed: true });
    expect(notesAccessFor([{ trackCode: "CBSE" }, { trackCode: "JEE_ADV" }])).toEqual({
      allowed: true,
    });
  });

  it("keeps the JEE notes away from other tracks and from students without an exam", () => {
    for (const contexts of [[], [{ trackCode: "NEET_UG" }], [{ trackCode: "CBSE" }]])
      expect(notesAccessFor(contexts)).toEqual({ allowed: false, reason: "no_jee_enrolment" });
  });
});

describe("studyNotesPreviewEnabled", () => {
  it("is on in development and test", () => {
    expect(studyNotesPreviewEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(studyNotesPreviewEnabled({ NODE_ENV: "test" })).toBe(true);
  });

  it("is off in a production build unless EIE_STUDY_NOTES_PREVIEW=1", () => {
    expect(studyNotesPreviewEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(
      studyNotesPreviewEnabled({ NODE_ENV: "production", EIE_STUDY_NOTES_PREVIEW: "true" }),
    ).toBe(false);
    expect(studyNotesPreviewEnabled({ NODE_ENV: "production", EIE_STUDY_NOTES_PREVIEW: "1" })).toBe(
      true,
    );
  });
});
