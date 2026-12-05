/**
 * Why is chapter classification weak? Diagnostics on the DEVELOPMENT data
 * only: the 36 seed fixtures and the M7 held-out set (already seen when M7
 * was reported, so it is development data now). The blind set
 * eval/engine/classifier-v2.yaml is deliberately NOT read here.
 *
 *   node scripts/dev/classifier-diagnostics.ts > eval/engine/results/diagnostics.json
 *
 * Local Supabase only (for the syllabus), no model, ₹0.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { parse as parseYaml } from "yaml";
import {
  buildIndex,
  classify,
  classifySubject,
  tokenize,
  type SyllabusEntry,
  type SyllabusIndex,
} from "../../src/server/engine/classify.ts";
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

async function entriesFor(track: string): Promise<SyllabusEntry[]> {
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
  return (data as unknown as Row[]).map((r) => ({
    subjectCode: r.chapter_track_map.chapters.subjects.code,
    chapterCode: r.chapter_track_map.chapters.code,
    chapterName: r.chapter_track_map.chapters.name,
    unitName: r.chapter_track_map.syllabus_units.name,
    topicCode: r.topics.code,
    topicText: r.topics.name,
  }));
}

/** Same BM25 as classify(), with switches for the experiments. */
function rankChapters(
  index: SyllabusIndex,
  text: string,
  o: { expand: boolean; subject?: string },
): { chapter: string; subject: string; score: number; matched: string[] }[] {
  const k1 = 1.2,
    b = 0.75,
    n = index.docs.length;
  // The concept lexicon was removed in classifier v3, so `expand` no longer
  // changes anything here. To reproduce the M7 lexicon ablation (experiment
  // D in eval/engine/results/diagnostics.json), check out commit 16fabf2.
  void o.expand;
  const q = [...new Set(tokenize(text))];
  const best = new Map<
    string,
    { chapter: string; subject: string; score: number; matched: string[] }
  >();
  for (const d of index.docs) {
    if (o.subject && d.entry.subjectCode !== o.subject) continue;
    let score = 0;
    const matched: string[] = [];
    for (const t of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      const df = index.df.get(t) ?? 0;
      score +=
        (Math.log(1 + (n - df + 0.5) / (df + 0.5)) * f * (k1 + 1)) /
        (f + k1 * (1 - b + (b * d.length) / index.avgLength));
      matched.push(t);
    }
    const prev = best.get(d.entry.chapterCode);
    if (score > 0 && (!prev || score > prev.score))
      best.set(d.entry.chapterCode, {
        chapter: d.entry.chapterCode,
        subject: d.entry.subjectCode,
        score,
        matched,
      });
  }
  return [...best.values()].sort((a, c) => c.score - a.score);
}

const tracks = ["CBSE", "JEE_MAIN", "NEET_UG"] as const;
const entries = Object.fromEntries(
  await Promise.all(tracks.map(async (t) => [t, await entriesFor(t)] as const)),
);
const indexes = Object.fromEntries(tracks.map((t) => [t, buildIndex(entries[t]!)]));

// ---- A. How much text does the syllabus give each chapter?
const syllabus: Record<string, unknown> = {};
for (const t of tracks) {
  const per = new Map<string, Set<string>>();
  const topics = new Map<string, number>();
  for (const e of entries[t]!) {
    const s = per.get(e.chapterCode) ?? new Set<string>();
    for (const w of tokenize(`${e.topicText} ${e.chapterName}`)) s.add(w);
    per.set(e.chapterCode, s);
    topics.set(e.chapterCode, (topics.get(e.chapterCode) ?? 0) + 1);
  }
  const sizes = [...per.values()].map((s) => s.size).sort((a, c) => a - c);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 0;
  syllabus[t] = {
    chapters: per.size,
    topic_rows: entries[t]!.length,
    distinct_terms_per_chapter: { min: sizes[0], median, max: sizes.at(-1) },
    chapters_with_under_10_terms: sizes.filter((x) => x < 10).length,
    chapters_with_one_topic_row: [...topics.values()].filter((x) => x === 1).length,
  };
}

// ---- Data: development items only.
type Item = { text: string; labels: Partial<Record<string, string | string[]>>; source: string };
const fx = fixtureFileSchema.parse(
  parseYaml(readFileSync("supabase/seed/fixtures/questions.yaml", "utf8")),
);
const items: Item[] = [
  ...fx.questions.map((q) => ({
    text: `${q.stem} ${Object.values(q.options ?? {}).join(" ")}`,
    labels: Object.fromEntries(
      Object.entries(q.tracks).map(([t, tp]) => [t, tp.replace(/-t\d+$/, "")]),
    ),
    source: "fixtures",
  })),
  ...(
    parseYaml(readFileSync("eval/engine/classifier-heldout.yaml", "utf8")) as {
      items: { stem: string; labels: Item["labels"] }[];
    }
  ).items.map((i) => ({ text: i.stem, labels: i.labels, source: "m7_heldout" })),
];

// ---- B–F. Error anatomy, oracle subject, lexicon ablation, vocabulary overlap, notation-heavy items.
type Acc = Record<string, number>;
const res: Record<string, Acc> = {};
const bump = (k: string, f: string, by = 1) => ((res[k] ??= {})[f] = (res[k]![f] ?? 0) + by);
const subjectOf = new Map<string, string>();
for (const t of tracks) for (const e of entries[t]!) subjectOf.set(e.chapterCode, e.subjectCode);

for (const it of items) {
  for (const t of tracks) {
    const label = it.labels[t];
    if (label === undefined || label === "none") continue;
    const gold = Array.isArray(label) ? label : [label];
    const goldSubject = subjectOf.get(gold[0]!);
    const idx = indexes[t]!;
    const key = `${t}:${it.source}`;
    bump(key, "n");
    const full = rankChapters(idx, it.text, { expand: true });
    const top = full[0];
    const rank = full.findIndex((r) => gold.includes(r.chapter));
    if (!top) bump(key, "no_match_at_all");
    else if (gold.includes(top.chapter)) bump(key, "top1_correct");
    else if (top.subject !== goldSubject) bump(key, "wrong_subject");
    else bump(key, "right_subject_wrong_chapter");
    if (rank >= 0 && rank < 3) bump(key, "gold_in_top3");
    if (rank < 0) bump(key, "gold_chapter_scores_zero");

    // Oracle subject: chapter top-1 if the subject were known.
    const orc = rankChapters(idx, it.text, {
      expand: true,
      ...(goldSubject ? { subject: goldSubject } : {}),
    });
    if (orc[0] && gold.includes(orc[0].chapter)) bump(key, "top1_with_true_subject");
    // Predicted subject from the engine's subject classifier.
    const sc = classifySubject(idx, it.text);
    if (sc.candidates[0]?.subjectCode === goldSubject) bump(key, "subject_correct");

    // Lexicon ablation.
    const raw = rankChapters(idx, it.text, { expand: false });
    if (raw[0] && gold.includes(raw[0].chapter)) bump(key, "top1_without_concept_lexicon");

    // Vocabulary overlap between the question and its gold chapter.
    const g = full.find((r) => gold.includes(r.chapter));
    const shared = g?.matched.length ?? 0;
    bump(
      key,
      shared === 0
        ? "gold_shares_0_terms"
        : shared === 1
          ? "gold_shares_1_term"
          : "gold_shares_2plus_terms",
    );

    // Notation-heavy (formula/number dense) vs prose.
    const sym =
      (it.text.match(/[0-9=^×÷√∫±°²³⁻πθλμΩ\/]/g) ?? []).length / Math.max(1, it.text.length);
    const bucket = sym > 0.06 ? "notation_heavy" : "prose";
    bump(key, `${bucket}_n`);
    if (top && gold.includes(top.chapter)) bump(key, `${bucket}_top1`);
    bump(key, `source_${it.source}_n`);
    if (top && gold.includes(top.chapter)) bump(key, `source_${it.source}_top1`);
  }
}

// ---- G. One document per chapter instead of one per topic row (M7 held-out items only).
const aggregation: Record<
  string,
  { n: number; topic_level_top1: number; chapter_level_top1: number }
> = {};
for (const t of tracks) {
  const byCh = new Map<string, SyllabusEntry>();
  for (const e of entries[t]!) {
    const p = byCh.get(e.chapterCode);
    byCh.set(e.chapterCode, p ? { ...p, topicText: `${p.topicText} ${e.topicText}` } : { ...e });
  }
  const chIdx = buildIndex([...byCh.values()]);
  const a = (aggregation[t] = { n: 0, topic_level_top1: 0, chapter_level_top1: 0 });
  for (const it of items.filter((i) => i.source === "m7_heldout")) {
    const l = it.labels[t];
    if (l === undefined || l === "none") continue;
    const g = Array.isArray(l) ? l : [l];
    a.n++;
    if (g.includes(classify(indexes[t]!, it.text).candidates[0]?.chapterCode ?? ""))
      a.topic_level_top1++;
    if (g.includes(classify(chIdx, it.text).candidates[0]?.chapterCode ?? ""))
      a.chapter_level_top1++;
  }
}

console.log(
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      data: "development only: seed fixtures + M7 held-out (seen). Blind v2 set not read.",
      syllabus,
      results: res,
      chapter_document_aggregation: aggregation,
    },
    null,
    2,
  ),
);
