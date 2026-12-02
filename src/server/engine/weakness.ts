/**
 * Student weakness detection (docs/AI_ARCHITECTURE.md §8). Pure functions:
 * the platform passes a student's own responses in; nothing here reads the
 * database. Every number that is not owner-approved is in WEAKNESS_CONFIG and
 * listed in `provisional`, so the API and UI can say so.
 */

export type ResponseEvent = {
  readonly questionId: string;
  readonly attemptId: string;
  readonly mode: "practice" | "exam";
  readonly trackCode: string;
  readonly subjectCode: string;
  readonly chapterCode: string;
  readonly chapterName: string;
  /** Device answer time; null when the question was presented but not answered. */
  readonly answeredAt: Date | null;
  readonly isCorrect: boolean | null;
  /** The item's difficulty for this track, 1–5. */
  readonly difficulty: number;
};

export type AttemptWindow = {
  readonly attemptId: string;
  readonly mode: "practice" | "exam";
  readonly trackCode: string;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
};

export const WEAKNESS_CONFIG = {
  version: "m6-v1",
  /** APPROVED 2026-11-28: 30-minute gap on answer time. */
  sessionGapMinutes: 30,
  /** APPROVED 2026-11-27: chapter minimums (span stays OPEN and is not applied). */
  chapter: { minItems: 15, minSessions: 3 },
  /** PROPOSED, NOT APPROVED. */
  subject: { minItems: 40, minSessions: 4 },
  /** PROPOSED, NOT APPROVED: minimum first-attempt answers for the preliminary list. */
  preliminaryMinItems: 5,
  /** PROPOSED, NOT APPROVED (§8.5). */
  moderate: { pWeak: 0.7, maxSd: 0.25 },
  high: { pWeak: 0.9, maxSd: 0.2, itemsMultiple: 2 },
  /** PROPOSED: margin below the student's own ability, in logits (≈ 0.5 SD if the population SD is 1 logit). */
  marginLogits: 0.5,
  /** Prior on ability, N(0, priorSd²) logits: keeps small samples near average. */
  priorSd: 1,
  provisional: [
    "subject minimums (40 items, 4 sessions)",
    "preliminary minimum (5 items)",
    "confidence cut-offs (P(weak) 0.70 / 0.90, consistency SD 0.25 / 0.20)",
    "weakness margin (0.5 logits)",
    "per-track practice sessions",
    "ability model (Rasch MAP with difficulty labels instead of the beta-binomial in §8.3)",
  ],
} as const;

const minutes = (ms: number) => ms / 60000;

/**
 * Session id for each answered response (§8.1): an exam attempt is one
 * session; practice answers in a track split when more than 30 minutes pass
 * between answers or when an exam starts or ends in between.
 */
export function assignSessions(
  events: readonly ResponseEvent[],
  windows: readonly AttemptWindow[],
): Map<ResponseEvent, string> {
  const out = new Map<ResponseEvent, string>();
  const exams = windows.filter((w) => w.mode === "exam");
  const examBoundaries = exams.flatMap((w) => [
    w.startedAt.getTime(),
    ...(w.endedAt ? [w.endedAt.getTime()] : []),
  ]);
  const practice = new Map<string, ResponseEvent[]>();
  for (const e of events) {
    if (!e.answeredAt) continue;
    if (e.mode === "exam") out.set(e, `exam:${e.attemptId}`);
    else practice.set(e.trackCode, [...(practice.get(e.trackCode) ?? []), e]);
  }
  for (const [track, list] of practice) {
    list.sort((a, b) => a.answeredAt!.getTime() - b.answeredAt!.getTime());
    let n = 0;
    let prev: number | null = null;
    for (const e of list) {
      const t = e.answeredAt!.getTime();
      const split =
        prev === null ||
        minutes(t - prev) > WEAKNESS_CONFIG.sessionGapMinutes ||
        examBoundaries.some((b) => b > prev! && b <= t);
      if (split && prev !== null) n++;
      out.set(e, `practice:${track}:${n}`);
      prev = t;
    }
  }
  return out;
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
/** Difficulty level 1–5 → logit (level 3 ↔ 0), the same scale as engine/difficulty.ts. */
export const levelLogit = (level: number) => level - 3;

/** Standard normal CDF (Abramowitz–Stegun 7.1.26). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + (0.3275911 * Math.abs(z)) / Math.SQRT2);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** MAP ability (logits) under a Rasch model with known item difficulties and a N(0, sd²) prior, with its standard error. */
export function estimateAbility(
  items: readonly { b: number; correct: boolean }[],
  priorSd = WEAKNESS_CONFIG.priorSd,
): { theta: number; se: number } {
  let theta = 0;
  for (let i = 0; i < 50; i++) {
    let grad = -theta / (priorSd * priorSd);
    let info = 1 / (priorSd * priorSd);
    for (const it of items) {
      const p = sigmoid(theta - it.b);
      grad += (it.correct ? 1 : 0) - p;
      info += p * (1 - p);
    }
    const step = grad / info;
    theta += step;
    if (Math.abs(step) < 1e-6) break;
  }
  let info = 1 / (priorSd * priorSd);
  for (const it of items) {
    const p = sigmoid(theta - it.b);
    info += p * (1 - p);
  }
  return { theta, se: 1 / Math.sqrt(info) };
}

export type Confidence = "insufficient" | "low" | "moderate" | "high";

export type UnitStats = {
  readonly trackCode: string;
  readonly subjectCode: string;
  readonly code: string;
  readonly name: string;
  readonly items: number;
  readonly correct: number;
  readonly sessions: number;
  readonly expectedCorrect: number;
  readonly performanceIndex: number | null;
  readonly ability: { readonly theta: number; readonly low90: number; readonly high90: number };
  readonly consistencySd: number | null;
  readonly pWeak: number | null;
  readonly confidence: Confidence;
  /** Items and sessions still needed to reach the minimum (0 when met). */
  readonly missing: { readonly items: number; readonly sessions: number };
  readonly unattemptedInExams: number;
};

function sd(xs: readonly number[]): number | null {
  if (xs.length < 2) return null;
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

type First = { e: ResponseEvent; session: string };

function unitStats(
  key: { trackCode: string; subjectCode: string; code: string; name: string },
  firsts: readonly First[],
  unattempted: number,
  minimum: { minItems: number; minSessions: number },
  reference: { theta: number } | null,
): UnitStats {
  const items = firsts.length;
  const correct = firsts.filter((f) => f.e.isCorrect).length;
  const sessions = new Set(firsts.map((f) => f.session));
  const ps = firsts.map((f) => sigmoid(-levelLogit(f.e.difficulty)));
  const expectedCorrect = ps.reduce((s, p) => s + p, 0);
  const variance = ps.reduce((s, p) => s + p * (1 - p), 0);
  const ability = estimateAbility(
    firsts.map((f) => ({ b: levelLogit(f.e.difficulty), correct: !!f.e.isCorrect })),
  );

  // Consistency: accuracy per session over the last five sessions.
  const bySession = new Map<string, { c: number; n: number; last: number }>();
  for (const f of firsts) {
    const s = bySession.get(f.session) ?? { c: 0, n: 0, last: 0 };
    s.c += f.e.isCorrect ? 1 : 0;
    s.n += 1;
    s.last = Math.max(s.last, f.e.answeredAt!.getTime());
    bySession.set(f.session, s);
  }
  const lastFive = [...bySession.values()]
    .sort((a, b) => b.last - a.last)
    .slice(0, 5)
    .map((s) => s.c / s.n);
  const consistencySd = sd(lastFive);

  const missing = {
    items: Math.max(0, minimum.minItems - items),
    sessions: Math.max(0, minimum.minSessions - sessions.size),
  };
  const eligible = missing.items === 0 && missing.sessions === 0;
  const pWeak =
    reference && items > 0
      ? normalCdf((reference.theta - WEAKNESS_CONFIG.marginLogits - ability.theta) / ability.se)
      : null;

  let confidence: Confidence = "insufficient";
  if (eligible) {
    confidence = "low";
    const sdOk = (max: number) => consistencySd === null || consistencySd <= max;
    if (
      pWeak !== null &&
      pWeak >= WEAKNESS_CONFIG.moderate.pWeak &&
      sdOk(WEAKNESS_CONFIG.moderate.maxSd)
    )
      confidence = "moderate";
    if (
      pWeak !== null &&
      pWeak >= WEAKNESS_CONFIG.high.pWeak &&
      sdOk(WEAKNESS_CONFIG.high.maxSd) &&
      items >= WEAKNESS_CONFIG.high.itemsMultiple * minimum.minItems
    )
      confidence = "high";
  }

  return {
    ...key,
    items,
    correct,
    sessions: sessions.size,
    expectedCorrect: Math.round(expectedCorrect * 100) / 100,
    performanceIndex:
      variance > 0
        ? Math.round(((correct - expectedCorrect) / Math.sqrt(variance)) * 100) / 100
        : null,
    ability: {
      theta: ability.theta,
      low90: ability.theta - 1.645 * ability.se,
      high90: ability.theta + 1.645 * ability.se,
    },
    consistencySd,
    pWeak,
    confidence,
    missing,
    unattemptedInExams: unattempted,
  };
}

export type WeaknessReport = {
  readonly trackCode: string;
  readonly framework: { readonly version: string; readonly provisional: readonly string[] };
  readonly overall: { readonly items: number; readonly correct: number; readonly sessions: number };
  readonly chapters: readonly UnitStats[];
  readonly subjects: readonly UnitStats[];
  /** Eligible chapters with the lowest ability (3–4), only when at least 3 are eligible. */
  readonly weakestChapters: readonly UnitStats[];
  /** The eligible subject with the lowest ability, only when at least 2 are eligible. */
  readonly weakestSubject: UnitStats | null;
  /** Separate, never mixed with the confirmed lists, never used for recommendations. */
  readonly preliminaryChapters: readonly UnitStats[];
  /** Evidence still needed, for the empty state (never based on performance). */
  readonly nextEvidence: readonly {
    readonly chapterName: string;
    readonly items: number;
    readonly sessions: number;
  }[];
};

export function analyseTrack(
  trackCode: string,
  events: readonly ResponseEvent[],
  windows: readonly AttemptWindow[],
): WeaknessReport {
  const own = events.filter((e) => e.trackCode === trackCode);
  const sessions = assignSessions(
    own,
    windows.filter((w) => w.trackCode === trackCode),
  );

  // First attempt per question only (repeats never add evidence).
  const firstByQuestion = new Map<string, First>();
  for (const e of own) {
    if (!e.answeredAt || e.isCorrect === null) continue;
    const prev = firstByQuestion.get(e.questionId);
    if (!prev || e.answeredAt < prev.e.answeredAt!)
      firstByQuestion.set(e.questionId, { e, session: sessions.get(e)! });
  }
  const firsts = [...firstByQuestion.values()];
  const unattempted = (pred: (e: ResponseEvent) => boolean) =>
    own.filter((e) => e.mode === "exam" && e.isCorrect === null && pred(e)).length;

  const overallAbility = estimateAbility(
    firsts.map((f) => ({ b: levelLogit(f.e.difficulty), correct: !!f.e.isCorrect })),
  );

  const group = <K extends string>(by: (e: ResponseEvent) => K) => {
    const m = new Map<K, First[]>();
    for (const f of firsts) m.set(by(f.e), [...(m.get(by(f.e)) ?? []), f]);
    return m;
  };

  const subjects = [...group((e) => e.subjectCode)].map(([code, fs]) => {
    return unitStats(
      { trackCode, subjectCode: code, code, name: code },
      fs,
      unattempted((e) => e.subjectCode === code),
      WEAKNESS_CONFIG.subject,
      overallAbility,
    );
  });

  const chapters = [...group((e) => e.chapterCode)].map(([code, fs]) => {
    const first = fs[0]!.e;
    // A chapter is compared with the student's ability in the rest of the
    // same subject (leave-one-out), so a weak chapter does not drag its own
    // reference down.
    const subjectFs = firsts.filter(
      (f) => f.e.subjectCode === first.subjectCode && f.e.chapterCode !== code,
    );
    const ref = estimateAbility(
      subjectFs.map((f) => ({ b: levelLogit(f.e.difficulty), correct: !!f.e.isCorrect })),
    );
    return unitStats(
      { trackCode, subjectCode: first.subjectCode, code, name: first.chapterName },
      fs,
      unattempted((e) => e.chapterCode === code),
      WEAKNESS_CONFIG.chapter,
      ref,
    );
  });

  const eligibleChapters = chapters
    .filter((c) => c.confidence !== "insufficient")
    .sort((a, b) => a.ability.theta - b.ability.theta);
  const eligibleSubjects = subjects
    .filter((s) => s.confidence !== "insufficient")
    .sort((a, b) => a.ability.theta - b.ability.theta);
  const preliminary = chapters
    .filter(
      (c) => c.confidence === "insufficient" && c.items >= WEAKNESS_CONFIG.preliminaryMinItems,
    )
    .sort((a, b) => (a.performanceIndex ?? 0) - (b.performanceIndex ?? 0));

  return {
    trackCode,
    framework: { version: WEAKNESS_CONFIG.version, provisional: WEAKNESS_CONFIG.provisional },
    overall: {
      items: firsts.length,
      correct: firsts.filter((f) => f.e.isCorrect).length,
      sessions: new Set(firsts.map((f) => f.session)).size,
    },
    chapters,
    subjects,
    weakestChapters: eligibleChapters.length >= 3 ? eligibleChapters.slice(0, 4) : [],
    weakestSubject: eligibleSubjects.length >= 2 ? (eligibleSubjects[0] ?? null) : null,
    preliminaryChapters: preliminary.length >= 1 ? preliminary.slice(0, 4) : [],
    nextEvidence: chapters
      .filter((c) => c.confidence === "insufficient")
      .sort(
        (a, b) =>
          a.missing.items + a.missing.sessions * 5 - (b.missing.items + b.missing.sessions * 5),
      )
      .slice(0, 3)
      .map((c) => ({ chapterName: c.name, items: c.missing.items, sessions: c.missing.sessions })),
  };
}
