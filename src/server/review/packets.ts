/**
 * What a reviewer receives: a blind packet (questions only), a key sheet
 * (opened only after the blind part) and a blank form. The blind packet
 * never contains a key, a solution, the author, a difficulty or any engine
 * output; tests check that.
 */
import { stringify } from "yaml";
import { checklistFor, shownHash } from "./core.ts";
import type { Form, Item, ReviewSet } from "./schema.ts";

const INSTRUCTIONS = "docs/reviewers/BLIND_REVIEW_INSTRUCTIONS.md";

function heading(n: number, item: Item): string {
  const where = [item.track, item.subject].filter(Boolean).join(", ");
  return `## ${n}. ${item.id} (version ${item.version}; ${where})`;
}

export function blindPacket(set: ReviewSet, reviewer: string, items: readonly Item[]): string {
  const task =
    set.setKind === "solve"
      ? "Solve each question yourself and write your answer on the form."
      : set.setKind === "label"
        ? `Fill in these fields for each question: ${set.labelFields.join(", ")}.`
        : set.setKind === "rate"
          ? "Read each question and the explanation, then complete the checklist on the form."
          : "Check each knowledge entry and complete the checklist on the form.";
  const parts = [
    `# Review packet: ${set.id}`,
    "",
    `Reviewer: ${reviewer}. ${items.length} item(s).`,
    "",
    `Read ${INSTRUCTIONS} first. Do not use any AI tool. Do not open the key sheet until every item on your form has its blind part filled in.`,
    "",
    task,
    "",
  ];
  items.forEach((item, i) => {
    parts.push(heading(i + 1, item), "", item.prompt.trim(), "");
    if (set.setKind === "rate" && item.explanation)
      parts.push("**Explanation to rate:**", "", item.explanation.trim(), "");
  });
  return parts.join("\n");
}

export function keySheet(set: ReviewSet, reviewer: string, items: readonly Item[]): string {
  const parts = [
    `# Key sheet: ${set.id}`,
    "",
    `Reviewer: ${reviewer}. Open only after the blind part of your form is complete. Do not change your blind answers.`,
    "",
  ];
  items.forEach((item, i) => {
    parts.push(heading(i + 1, item), "");
    if (item.key.answer !== undefined)
      parts.push(
        `Key: ${item.key.answer}${item.key.tolerance !== undefined ? ` (relative tolerance ${item.key.tolerance})` : ""}`,
      );
    for (const [k, v] of Object.entries(item.key.labels ?? {})) parts.push(`- ${k}: ${v}`);
    if (item.key.solution) parts.push("", "Solution:", "", item.key.solution.trim());
    parts.push("");
  });
  return parts.join("\n");
}

export function blankForm(
  set: ReviewSet,
  reviewer: Form["reviewer"],
  role: Form["role"],
  items: readonly Item[],
): string {
  const form: Form = {
    kind: "eie-review-form",
    set: set.id,
    reviewer,
    role,
    declarations: { noAiTools: false, workedAlone: false, noConflict: false },
    submittedOn: null,
    responses: items.map((item) => ({
      item: item.id,
      version: item.version,
      shownHash: shownHash(item),
      answer: null,
      labels: Object.fromEntries(set.labelFields.map((f) => [f, ""])),
      minutes: null,
      recognised: false,
      checklist: Object.fromEntries(checklistFor(set.setKind).map((c) => [c, null])),
      decision: null,
      reason: "",
      note: "",
    })),
  };
  return (
    `# Review form for ${set.id}. Fill in the blind part (answer${set.labelFields.length ? ", labels" : ""}, minutes) first,\n` +
    "# then open the key sheet and fill in the checklist (true/false) and the decision\n" +
    "# (accept, revise or reject; give a reason unless you accept). Set the three\n" +
    "# declarations to true only if they are true, add submittedOn (YYYY-MM-DD) and return the file.\n" +
    stringify(form)
  );
}
