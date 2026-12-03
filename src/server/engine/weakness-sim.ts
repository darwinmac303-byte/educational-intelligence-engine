/**
 * §8.6 validation of the weakness framework on synthetic students with known
 * abilities (docs/AI_ARCHITECTURE.md). Used by tests and the evaluation script.
 */
import { analyseTrack, levelLogit, type ResponseEvent } from "./weakness.ts";

const T0 = Date.UTC(2026, 11, 1, 8);

function ev(
  p: Omit<ResponseEvent, "answeredAt" | "attemptId" | "mode" | "trackCode" | "subjectCode"> & {
    min: number;
  },
): ResponseEvent {
  return {
    questionId: p.questionId,
    attemptId: "sim",
    mode: "practice",
    trackCode: "JEE_MAIN",
    subjectCode: "physics",
    chapterCode: p.chapterCode,
    chapterName: p.chapterName,
    answeredAt: new Date(T0 + p.min * 60000),
    isCorrect: p.isCorrect,
    difficulty: p.difficulty,
  };
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateWeaknessValidation(
  seed: number,
  students: number,
  itemsPerChapter: number,
) {
  const rnd = mulberry32(seed);
  const normal = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  let fp = 0,
    nonWeak = 0,
    hit = 0,
    weak = 0,
    clearHit = 0,
    clear = 0;
  for (let s = 0; s < students; s++) {
    const base = normal();
    const events: ResponseEvent[] = [];
    // About a quarter of chapters are much lower than the rest.
    const offsets = Array.from({ length: 6 }, () =>
      rnd() < 0.25 ? -0.8 - rnd() * 0.7 : -0.2 + rnd() * 0.5,
    );
    // Truth uses the framework's own definition: more than the margin below
    // the student's true ability in the rest of the subject.
    const truth: Record<string, boolean> = {};
    const clearly: Record<string, boolean> = {};
    offsets.forEach((o, c) => {
      const rest = offsets.filter((_, k) => k !== c);
      const restMean = rest.reduce((a, b) => a + b, 0) / rest.length;
      truth[`c${c}`] = o < restMean - 0.5;
      clearly[`c${c}`] = o < restMean - 1.0;
    });
    for (let c = 0; c < 6; c++) {
      const offset = offsets[c]!;
      for (let i = 0; i < itemsPerChapter; i++) {
        const difficulty = 1 + Math.floor(rnd() * 5);
        const p = 1 / (1 + Math.exp(-(base + offset - levelLogit(difficulty))));
        const session = Math.floor((i / itemsPerChapter) * 4);
        events.push(
          ev({
            min: session * 24 * 60 + c * 5 + i * 0.1,
            questionId: `s${s}c${c}i${i}`,
            chapterCode: `c${c}`,
            chapterName: `c${c}`,
            isCorrect: rnd() < p,
            difficulty,
          }),
        );
      }
    }
    for (const ch of analyseTrack("JEE_MAIN", events, []).chapters) {
      if (truth[ch.code]) {
        weak++;
        if (ch.confidence === "high") hit++;
        if (clearly[ch.code]) {
          clear++;
          if (ch.confidence === "high") clearHit++;
        }
      } else {
        nonWeak++;
        if (ch.confidence === "moderate" || ch.confidence === "high") fp++;
      }
    }
  }
  return {
    falsePositiveRate: fp / nonWeak,
    recallAtHigh: hit / weak,
    recallAtHighClearlyWeak: clearHit / clear,
  };
}
