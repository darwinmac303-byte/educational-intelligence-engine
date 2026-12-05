/**
 * Classifier development loop: DEVELOPMENT data only — the 36 seed fixtures,
 * the M7 held-out set (eval/engine/classifier-heldout.yaml, already seen,
 * so development data) and, from P1-M7, the numerical dev set
 * (eval/engine/classifier-numeric-dev-v1.yaml, concept labels mapped to
 * chapters through each track's concept cards). The blind sets eval/engine/classifier-v2.yaml and
 * classifier-v3.yaml are deliberately NOT read here; they are evaluated once
 * per frozen classifier by scripts/evaluate-engine.ts with EIE_BLIND_EVAL=1.
 *
 *   node scripts/dev/classifier-dev-eval.ts            # summary
 *   node scripts/dev/classifier-dev-eval.ts --errors   # plus each miss
 *
 * Local Supabase only (for the syllabus), no model, ₹0.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { parse as parseYaml } from "yaml";
import {
  buildIndex,
  classifyHierarchical,
  type SyllabusEntry,
  type SyllabusIndex,
} from "../../src/server/engine/classify.ts";
import type { TrackCode } from "../../src/server/engine/concepts/cards.ts";
import { CONCEPT_CARDS } from "../../src/server/engine/concepts/cards.ts";
import { classifyWithEngine } from "../../src/server/engine/integrate/classify-solved.ts";
import { classifyQuestion } from "../../src/server/engine/question-classifier.ts";
import { loadKnowledge } from "../../src/server/knowledge/load.ts";
import { fixtureFileSchema } from "../../src/server/questions/schemas.ts";

// Local stack only; the demo service-role key, because visitors see no exam
// track until one is active (ADR-033).
const status = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
const { API_URL, SERVICE_ROLE_KEY } = JSON.parse(status.slice(status.indexOf("{"))) as {
  API_URL: string;
  SERVICE_ROLE_KEY: string;
};
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API_URL)) throw new Error("local stack only");
const db = createClient(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function trackIndex(track: string): Promise<SyllabusIndex> {
  const { data: v } = await db
    .from("syllabus_versions")
    .select("id, exam_tracks!inner(code)")
    .eq("exam_tracks.code", track)
    .eq("is_current", true)
    .single();
  const { data, error } = await db
    .from("topic_track_map")
    .select(
      "topics!topic_track_map_topic_id_chapter_id_fkey(code, name), chapter_track_map!topic_track_map_chapter_map_fkey(chapters!chapter_track_map_chapter_id_subject_id_fkey(code, name, subjects(code)), syllabus_units!chapter_track_map_unit_id_version_id_subject_id_fkey(name))",
    )
    .eq("version_id", (v as { id: string }).id);
  if (error) throw new Error(error.message);
  type Row = {
    topics: { code: string; name: string };
    chapter_track_map: {
      chapters: { code: string; name: string; subjects: { code: string } };
      syllabus_units: { name: string };
    };
  };
  const entries: SyllabusEntry[] = (data as unknown as Row[]).map((r) => ({
    subjectCode: r.chapter_track_map.chapters.subjects.code,
    chapterCode: r.chapter_track_map.chapters.code,
    chapterName: r.chapter_track_map.chapters.name,
    unitName: r.chapter_track_map.syllabus_units.name,
    topicCode: r.topics.code,
    topicText: r.topics.name,
  }));
  return buildIndex(entries);
}

const tracks = ["CBSE", "JEE_MAIN", "NEET_UG"] as const satisfies readonly TrackCode[];
const indexes = Object.fromEntries(
  await Promise.all(tracks.map(async (t) => [t, await trackIndex(t)] as const)),
) as Record<(typeof tracks)[number], SyllabusIndex>;

type Item = { set: string; text: string; labels: Record<string, string | string[]> };
const fixtures = fixtureFileSchema.parse(
  parseYaml(readFileSync("supabase/seed/fixtures/questions.yaml", "utf8")),
);
const items: Item[] = [
  ...fixtures.questions.map((q) => ({
    set: "fixtures",
    text: `${q.stem} ${Object.values(q.options ?? {}).join(" ")}`,
    labels: Object.fromEntries(
      Object.entries(q.tracks).map(([t, topic]) => [t, topic.replace(/-t\d+$/, "")]),
    ) as Record<string, string>,
  })),
  ...(
    parseYaml(readFileSync("eval/engine/classifier-heldout.yaml", "utf8")) as {
      items: { stem: string; labels: Record<string, string | string[]> }[];
    }
  ).items.map((i) => ({ set: "m7-heldout", text: i.stem, labels: i.labels })),
  ...(
    parseYaml(readFileSync("eval/engine/classifier-numeric-dev-v1.yaml", "utf8")) as {
      items: { track: string; stem: string; concepts: string[] }[];
    }
  ).items.map((i) => {
    const cards = CONCEPT_CARDS[i.track as TrackCode] as Record<string, readonly string[]>;
    const chapters = Object.entries(cards)
      .filter(([, ids]) => ids.some((id) => i.concepts.includes(id)))
      .map(([ch]) => ch);
    if (!chapters.length)
      console.error(
        `warning: ${i.stem.slice(0, 60)}: no ${i.track} chapter teaches ${i.concepts.join(", ")}`,
      );
    return {
      set: "numeric-dev",
      text: i.stem,
      labels: { [i.track]: chapters.length ? chapters : "none" } as Record<
        string,
        string | string[]
      >,
    };
  }),
];
const only = process.argv.find((a) => a.startsWith("--set="))?.slice(6);
const scored = only ? items.filter((i) => i.set === only) : items;

const loaded = loadKnowledge();
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const kb = { ...loaded.base, version: loaded.version };

const subjectOf = (chapter: string) =>
  ({ phy: "physics", che: "chemistry", mat: "mathematics", bio: "biology" })[
    chapter.split("-")[1] ?? ""
  ];

const showErrors = process.argv.includes("--errors");
const report: Record<string, Record<string, Record<string, number | string>>> = {};
for (const name of ["v2_no_lexicon", "v3", "v4"] as const) {
  report[name] = {};
  for (const t of tracks) {
    const r = {
      n: 0,
      subject_top1: 0,
      chapter_top1: 0,
      confident: 0,
      confident_correct: 0,
      none_items: 0,
      none_confident: 0,
    };
    for (const it of scored) {
      const label = it.labels[t];
      if (label === undefined) continue;
      const c =
        name === "v4"
          ? classifyWithEngine(indexes[t], t, it.text, kb).classification
          : name === "v3"
            ? classifyQuestion(indexes[t], t, it.text)
            : classifyHierarchical(indexes[t], it.text);
      if (label === "none") {
        r.none_items++;
        if (c.status === "classified") {
          r.none_confident++;
          if (showErrors && name === (process.argv.includes("--v4") ? "v4" : "v3"))
            console.error(
              `${t} NONE-PLACED ${c.candidates[0]?.chapterCode} :: ${it.text.slice(0, 90)}`,
            );
        }
        continue;
      }
      const ok = Array.isArray(label) ? label : [label];
      r.n++;
      if (c.subject.candidates[0]?.subjectCode === subjectOf(ok[0]!)) r.subject_top1++;
      const top = c.candidates[0]?.chapterCode;
      const right = !!top && ok.includes(top);
      if (right) r.chapter_top1++;
      if (c.status === "classified") {
        r.confident++;
        if (right) r.confident_correct++;
      }
      if (
        showErrors &&
        name === (process.argv.includes("--v4") ? "v4" : "v3") &&
        (!right || c.status !== "classified")
      ) {
        const why = "reason" in c ? (c as { reason?: string }).reason : "";
        console.error(
          `${t} ${right ? "right-but-" + c.status : "WRONG"} ${top ?? "-"} want ${ok.join("|")} [${c.status} ${why ?? ""}] :: ${it.text.slice(0, 90)}`,
        );
      }
    }
    const pct = (a: number, b: number) => (b ? `${Math.round((1000 * a) / b) / 10}%` : "n/a");
    report[name][t] = {
      ...r,
      subject_top1_pct: pct(r.subject_top1, r.n),
      chapter_top1_pct: pct(r.chapter_top1, r.n),
      precision_when_confident: pct(r.confident_correct, r.confident),
      coverage: pct(r.confident, r.n),
      none_confident_pct: pct(r.none_confident, r.none_items),
    };
  }
}
console.log(JSON.stringify(report, null, 2));
