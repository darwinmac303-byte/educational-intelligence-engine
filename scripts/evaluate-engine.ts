/**
 * EIE engine evaluation (M7). Runs offline against the LOCAL Supabase stack
 * (for the syllabus) and the engine code; no model, no network beyond
 * localhost, ₹0.
 *
 *   node scripts/evaluate-engine.ts > eval/engine/results/latest.json
 *
 * Sections: verifier (held-out fixture from the EIE-Bench harness),
 * reference-solution key checking (mutation test), classifier (dev fixtures
 * and a held-out set), provider hallucination guard, parser robustness,
 * weakness framework validation, and timings.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { createClient } from "@supabase/supabase-js";
import { parse as parseYaml } from "yaml";
import {
  buildIndex,
  classify,
  classifyHierarchical,
  type SyllabusEntry,
  type SyllabusIndex,
} from "../src/server/engine/classify.ts";
import { classifyQuestion } from "../src/server/engine/question-classifier.ts";
import { checkOptionConsistency } from "../src/server/engine/consistency.ts";
import { createEngine } from "../src/server/engine/engine.ts";
import { ExprError, parse } from "../src/server/engine/expr/parser.ts";
import { ScriptedProvider } from "../src/server/engine/provider.ts";
import { solveWithReference } from "../src/server/engine/solve.ts";
import type { AnswerKey, CandidateAnswer } from "../src/server/engine/types.ts";
import { verifyAnswer } from "../src/server/engine/verify.ts";
import { simulateWeaknessValidation } from "../src/server/engine/weakness-sim.ts";
import { fixtureFileSchema } from "../src/server/questions/schemas.ts";

type Outcome = "verified" | "mismatch" | "not_checkable";
const out: Record<string, unknown> = { generated_at: new Date().toISOString() };

function outcomeOf(status: string): Outcome {
  return status === "correct" ? "verified" : status === "incorrect" ? "mismatch" : "not_checkable";
}

// ---------------------------------------------------------------- 1. Verifier
type NumKey = { value: number; unit?: string; rel_tol?: number; abs_tol?: number; exact?: string };
const cases = parseYaml(readFileSync("eval/fixtures/verifier-cases.yaml", "utf8")) as {
  known_wrong: Record<string, Record<string, unknown>[]>;
  known_right: Record<string, Record<string, unknown>[]>;
};

function runCase(kind: string, c: Record<string, unknown>, strictUnits: boolean): Outcome {
  if (kind === "numeric") {
    const k = c.key as NumKey;
    const key: AnswerKey = {
      type: "numerical",
      value: k.value,
      ...(k.unit ? { unit: k.unit } : {}),
      tolerance: {
        ...(k.rel_tol !== undefined ? { rel: k.rel_tol } : {}),
        ...(k.abs_tol !== undefined ? { abs: k.abs_tol } : {}),
      },
    };
    const answer = String(c.answer);
    return outcomeOf(
      verifyAnswer(key, { type: "text", text: answer }, { requireUnit: strictUnits }).status,
    );
  }
  if (kind === "integer")
    return outcomeOf(
      verifyAnswer(
        { type: "integer", value: c.key as number },
        { type: "text", text: String(c.answer) },
      ).status,
    );
  if (kind === "symbolic")
    return outcomeOf(
      verifyAnswer(
        { type: "expression", expr: String(c.reference) },
        { type: "text", text: String(c.answer) },
      ).status,
    );
  if (kind === "mcq_consistency")
    return checkOptionConsistency(
      c.options as string[],
      String(c.selected),
      (c.value as string | null) ?? null,
    );
  throw new Error(kind);
}

for (const strict of [false, true]) {
  const perKind: Record<
    string,
    {
      total: number;
      falseAccepts: number;
      agree: number;
      rightVerified?: number;
      rightTotal?: number;
    }
  > = {};
  const disagreements: string[] = [];
  for (const [kind, list] of Object.entries(cases.known_wrong)) {
    for (const c of list) {
      const got = runCase(kind, c, strict);
      const s = (perKind[kind] ??= { total: 0, falseAccepts: 0, agree: 0 });
      s.total++;
      if (got === "verified") s.falseAccepts++;
      if (got === c.expect) s.agree++;
      else disagreements.push(`${kind}: ${JSON.stringify(c)} -> ${got}`);
    }
  }
  for (const [kind, list] of Object.entries(cases.known_right)) {
    for (const c of list) {
      const got = runCase(kind, c, strict);
      const s = (perKind[kind] ??= { total: 0, falseAccepts: 0, agree: 0 });
      s.rightTotal = (s.rightTotal ?? 0) + 1;
      s.rightVerified = (s.rightVerified ?? 0) + (got === "verified" ? 1 : 0);
      if (got !== "verified") disagreements.push(`right ${kind}: ${JSON.stringify(c)} -> ${got}`);
    }
  }
  out[strict ? "verifier_model_mode_requireUnit" : "verifier_student_mode"] = {
    perKind,
    disagreements,
  };
}

// ------------------------------------------- 2. Reference solutions (mutation)
const fixtures = fixtureFileSchema.parse(
  parseYaml(readFileSync("supabase/seed/fixtures/questions.yaml", "utf8")),
);
{
  let withSolution = 0,
    verified = 0,
    mutants = 0,
    caught = 0;
  const missed: string[] = [];
  for (const q of fixtures.questions) {
    if (!q.solution) continue;
    withSolution++;
    if (solveWithReference(q.solution, q.key).confidence === "verified") verified++;
    const wrongKeys: AnswerKey[] = [];
    if (q.key.type === "numerical")
      for (const f of [0.9, 1.05, 2, -1]) wrongKeys.push({ ...q.key, value: q.key.value * f });
    if (q.key.type === "integer")
      for (const d of [1, -1, 10]) wrongKeys.push({ type: "integer", value: q.key.value + d });
    if (q.key.type === "mcq_single")
      for (const l of Object.keys(q.options ?? {}))
        if (l !== q.key.correct) wrongKeys.push({ type: "mcq_single", correct: l });
    for (const k of wrongKeys) {
      mutants++;
      if (solveWithReference(q.solution, k).confidence === "key_mismatch") caught++;
      else missed.push(`${q.code}: ${JSON.stringify(k)}`);
    }
  }
  out.reference_solutions = {
    fixtures: fixtures.questions.length,
    withSolution,
    verified,
    mutants,
    caught,
    missed,
  };
}

// ------------------------------------------------- 3. Provider hallucination
{
  const engine = createEngine({
    provider: new ScriptedProvider(
      new Map<string, CandidateAnswer>(
        fixtures.questions.map((q) => [
          q.code,
          q.key.type === "mcq_single"
            ? {
                type: "choice",
                selected: [
                  Object.keys(q.options ?? {}).find(
                    (l) => l !== (q.key as { correct: string }).correct,
                  ) ?? "A",
                ],
              }
            : { type: "text", text: String(("value" in q.key ? q.key.value : 0) * 1.5 + 1) },
        ]),
      ),
    ),
  });
  const counts: Record<string, number> = {};
  const run = async () => {
    for (const q of fixtures.questions) {
      const r = await engine.solve({
        id: q.code,
        type: q.type,
        stem: q.stem,
        trackCode: "JEE_MAIN",
        key: q.key,
        solution: null,
      });
      counts[r.confidence] = (counts[r.confidence] ?? 0) + 1;
    }
  };
  await run();
  const nullEngine = createEngine();
  const nullR = await nullEngine.solve({
    id: "x",
    type: "integer",
    stem: "?",
    trackCode: "NEET_UG",
    key: { type: "integer", value: 1 },
    solution: null,
  });
  out.provider_guard = {
    wrongProviderAnswers: fixtures.questions.length,
    outcomes: counts,
    nullProvider: nullR.confidence,
  };
}

// ------------------------------------------------------- 4. Parser robustness
{
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const alphabet =
    "0123456789+-*/^().,eE xyzsinco√×÷−πpi_\\'\"`;{}[]=<>!@#$%&|~?abcdefghijklmnopqrstuvwxyz";
  let inputs = 0,
    exprErrors = 0,
    otherErrors = 0,
    parsed = 0,
    maxMs = 0;
  for (let i = 0; i < 20000; i++) {
    const len = 1 + Math.floor(rnd() * 60);
    let s = "";
    for (let j = 0; j < len; j++) s += alphabet[Math.floor(rnd() * alphabet.length)];
    inputs++;
    const t0 = performance.now();
    try {
      parse(s);
      parsed++;
    } catch (e) {
      if (e instanceof ExprError) exprErrors++;
      else otherErrors++;
    }
    maxMs = Math.max(maxMs, performance.now() - t0);
  }
  const deep = (() => {
    const t0 = performance.now();
    try {
      parse("(".repeat(5000) + "1" + ")".repeat(5000));
    } catch {
      /* expected */
    }
    return performance.now() - t0;
  })();
  out.parser_fuzz = {
    inputs,
    parsed,
    exprErrors,
    otherErrors,
    maxMsPerInput: Math.round(maxMs * 1000) / 1000,
    deepNestingMs: Math.round(deep * 100) / 100,
  };
}

// ------------------------------------------------------------ 5. Classifier
// Local stack only; the demo service-role key, because visitors see no exam
// track until one is active (ADR-033).
const status = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
const { API_URL, SERVICE_ROLE_KEY } = JSON.parse(status.slice(status.indexOf("{"))) as {
  API_URL: string;
  SERVICE_ROLE_KEY: string;
};
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API_URL))
  throw new Error("Evaluation only runs against the local stack");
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

const tracks = ["CBSE", "JEE_MAIN", "NEET_UG"] as const;
const indexes = Object.fromEntries(
  await Promise.all(tracks.map(async (t) => [t, await trackIndex(t)] as const)),
);

function scoreSet(items: { text: string; labels: Partial<Record<string, string | string[]>> }[]) {
  const per: Record<
    string,
    {
      n: number;
      top1: number;
      top3: number;
      classified: number;
      classifiedCorrect: number;
      abstainedOrAmbiguous: number;
      offSyllabus: number;
      offSyllabusConfident: number;
    }
  > = {};
  const errors: string[] = [];
  for (const it of items) {
    for (const t of tracks) {
      const label = it.labels[t];
      if (label === undefined) continue;
      const c = classify(indexes[t]!, it.text);
      const s = (per[t] ??= {
        n: 0,
        top1: 0,
        top3: 0,
        classified: 0,
        classifiedCorrect: 0,
        abstainedOrAmbiguous: 0,
        offSyllabus: 0,
        offSyllabusConfident: 0,
      });
      if (label === "none") {
        s.offSyllabus++;
        if (c.status === "classified") {
          s.offSyllabusConfident++;
          errors.push(
            `${t} off-syllabus classified: "${it.text.slice(0, 50)}" -> ${c.candidates[0]?.chapterCode}`,
          );
        }
        continue;
      }
      const ok = Array.isArray(label) ? label : [label];
      s.n++;
      const top = c.candidates[0]?.chapterCode;
      if (top && ok.includes(top)) s.top1++;
      if (c.candidates.slice(0, 3).some((x) => ok.includes(x.chapterCode))) s.top3++;
      if (c.status === "classified") {
        s.classified++;
        if (top && ok.includes(top)) s.classifiedCorrect++;
        else errors.push(`${t} wrong: "${it.text.slice(0, 50)}" -> ${top} (want ${ok.join("|")})`);
      } else s.abstainedOrAmbiguous++;
    }
  }
  return { per, errors };
}

const dev = scoreSet(
  fixtures.questions.map((q) => ({
    text: `${q.stem} ${Object.values(q.options ?? {}).join(" ")}`,
    labels: Object.fromEntries(
      Object.entries(q.tracks).map(([t, topic]) => [t, topic.replace(/-t\d+$/, "")]),
    ),
  })),
);
const heldout = parseYaml(readFileSync("eval/engine/classifier-heldout.yaml", "utf8")) as {
  items: { stem: string; labels: Record<string, string | string[]> }[];
};
const held = scoreSet(heldout.items.map((i) => ({ text: i.stem, labels: i.labels })));
out.classifier = { dev_fixtures_tuned_on: dev, heldout: held };

// ------------------------------------- 5b. Blind sets: subject, then chapter
// The blind sets are read ONLY when EIE_BLIND_EVAL=1, once per frozen
// classifier version (docs/EVALUATION_REPORT.md). Development runs never
// open them. Each file's SHA-256 must match its committed .sha256 file.
if (process.env.EIE_BLIND_EVAL === "1") {
  const { createHash } = await import("node:crypto");
  type Blind = {
    id: string;
    stem: string;
    subject: string;
    tricky?: boolean;
    off_syllabus?: boolean;
    labels: Record<string, string | string[]>;
  };
  const blind: Record<string, unknown> = {};
  for (const name of ["classifier-v2", "classifier-v3"]) {
    const raw = readFileSync(`eval/engine/${name}.yaml`);
    const sha = createHash("sha256").update(raw).digest("hex");
    const want = readFileSync(`eval/engine/${name}.sha256`, "utf8").trim().split(/\s+/)[0];
    if (sha !== want) throw new Error(`${name}.yaml does not match its committed SHA-256`);
    const set = parseYaml(raw.toString("utf8")) as { items: Blind[] };
    const res: Record<string, Record<string, number>> = {};
    const errors: string[] = [];
    for (const t of tracks) {
      const r: Record<string, number> = {};
      const inc = (k: string) => (r[k] = (r[k] ?? 0) + 1);
      for (const it of set.items) {
        const label = it.labels[t];
        if (label === undefined) continue;
        const hier = classifyHierarchical(indexes[t]!, it.stem);
        const v3 = classifyQuestion(indexes[t]!, t, it.stem);
        if (label === "none") {
          inc("none_items");
          if (hier.status === "classified") inc("none_v2hier_confident");
          if (v3.status === "classified") inc("none_v3_confident");
          continue;
        }
        const ok = Array.isArray(label) ? label : [label];
        inc("n");
        if (it.tricky) inc("tricky_n");
        for (const [m, c] of [
          ["v2hier", hier],
          ["v3", v3],
        ] as const) {
          if (c.subject.candidates[0]?.subjectCode === it.subject) inc(`${m}_subject_top1`);
          const top = c.candidates[0]?.chapterCode;
          const right = !!top && ok.includes(top);
          if (right) {
            inc(`${m}_top1`);
            if (it.tricky) inc(`tricky_${m}_top1`);
          }
          if (c.candidates.slice(0, 3).some((x) => ok.includes(x.chapterCode))) inc(`${m}_top3`);
          if (c.status === "classified") {
            inc(`${m}_classified`);
            if (right) inc(`${m}_classified_correct`);
          }
          if (m === "v3" && !right)
            errors.push(`${t} ${it.id} -> ${top ?? "-"} [${c.status}] want ${ok.join("|")}`);
        }
      }
      res[t] = r;
    }
    blind[name] = { file_sha256: sha, per_track: res, v3_errors: errors };
  }
  out.classifier_blind = blind;
} else {
  out.classifier_blind = "not run (set EIE_BLIND_EVAL=1 for the one frozen-version run)";
}

// ------------------------------------------------------- 6. Weakness (§8.6)
out.weakness_validation = Object.fromEntries(
  [32, 48, 64, 96].map((n) => [n, simulateWeaknessValidation(42, 200, n)]),
);

// ---------------------------------------------------------------- 7. Timings
function timeIt(label: string, n: number, f: () => void) {
  const t0 = performance.now();
  for (let i = 0; i < n; i++) f();
  return [label, Math.round(((performance.now() - t0) / n) * 1000) / 1000] as const;
}
const q0 = fixtures.questions[0]!;
out.timings_ms_per_call = Object.fromEntries([
  timeIt("verify numeric with units", 5000, () =>
    verifyAnswer({ type: "numerical", value: 20, unit: "m/s" }, { type: "text", text: "72 km/h" }),
  ),
  timeIt("verify expression (symbolic)", 2000, () =>
    verifyAnswer({ type: "expression", expr: "(x+1)^2" }, { type: "text", text: "x^2+2x+1" }),
  ),
  timeIt("solve reference solution", 5000, () => solveWithReference(q0.solution!, q0.key)),
  timeIt("classify (JEE Main index)", 500, () => classify(indexes.JEE_MAIN!, q0.stem)),
  timeIt("build JEE Main index", 20, () => buildIndex([])),
]);
out.environment = {
  node: process.version,
  platform: process.platform,
  note: "Single-process timings on the development container; not a capacity measurement.",
};

console.log(JSON.stringify(out, null, 2));
