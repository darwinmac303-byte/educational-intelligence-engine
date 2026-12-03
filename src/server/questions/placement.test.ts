import { describe, expect, it } from "vitest";
import { buildIndex, type SyllabusEntry } from "@/server/engine/classify";
import { decideAutoPlacement } from "./placement";

const E = (
  chapterCode: string,
  chapterName: string,
  topicCode: string,
  topicText: string,
): SyllabusEntry => ({
  subjectCode: "physics",
  chapterCode,
  chapterName,
  unitName: "",
  topicCode,
  topicText,
});
const jm = buildIndex([
  E("jm-phy-u02-c1", "Kinematics", "jm-phy-u02-c1-t02", "projectile motion, relative velocity"),
  E("jm-phy-u12-c1", "Current Electricity", "jm-phy-u12-c1-t01", "Ohm's law, Kirchhoff's laws"),
]);
const projectile =
  "A ball is projected at 30° above the horizontal at 20 m/s. Find its horizontal range.";

describe("decideAutoPlacement (release gate)", () => {
  it("never stores while the gate is closed: it returns the suggestion", () => {
    const d = decideAutoPlacement(jm, "JEE_MAIN", projectile, false);
    expect(d.kind).toBe("refuse");
    if (d.kind === "refuse") {
      expect(d.message).toMatch(/Suggested JEE_MAIN topic: jm-phy-u02-c1-t02/);
      expect(d.fields).toEqual({ "tracks.JEE_MAIN": "suggested: jm-phy-u02-c1-t02" });
    }
  });

  it("is closed by default (CLASSIFIER_RELEASE_GATE.met is false)", () => {
    expect(decideAutoPlacement(jm, "JEE_MAIN", projectile).kind).toBe("refuse");
  });

  it("would store only once the gate is met", () => {
    expect(decideAutoPlacement(jm, "JEE_MAIN", projectile, true)).toMatchObject({
      kind: "store",
      topicCode: "jm-phy-u02-c1-t02",
    });
  });

  it("refuses a track without concept cards instead of using another track's", () => {
    const d = decideAutoPlacement(jm, "NEW_TRACK", projectile, true);
    expect(d.kind).toBe("refuse");
    if (d.kind === "refuse") expect(d.message).toMatch(/no classifier cards/);
  });

  it("refuses when nothing matches, even with the gate met", () => {
    expect(
      decideAutoPlacement(jm, "JEE_MAIN", "Write a letter to your principal.", true).kind,
    ).toBe("refuse");
  });
});
