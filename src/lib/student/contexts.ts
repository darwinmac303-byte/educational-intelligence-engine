/**
 * Study contexts (docs/student-experience/FINAL_IMPLEMENTATION_PLAN.md §3).
 * A context is one exam-track enrolment; for CBSE it also carries the class
 * from the profile. The current context is the enrolment marked primary.
 * Pure: the caller passes enrolments and the profile class in.
 */

export const TRACK_CODES = ["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"] as const;
export type TrackCode = (typeof TRACK_CODES)[number];

/** CBSE classes that can form a context. Class 8 is not in the platform yet. */
/** Class choices on the profile (onboarding and Settings). CBSE study contexts exist for 9 to 12. */
export const CLASS_OPTIONS = [
  { value: "9", label: "Class 9" },
  { value: "10", label: "Class 10" },
  { value: "11", label: "Class 11" },
  { value: "12", label: "Class 12" },
  { value: "dropper", label: "Dropper / repeat year" },
] as const;

export const CBSE_CONTEXT_CLASSES = ["9", "10", "11", "12"] as const;

const TRACK_SLUG: Record<TrackCode, string> = {
  CBSE: "cbse",
  JEE_MAIN: "jee-main",
  JEE_ADV: "jee-advanced",
  NEET_UG: "neet-ug",
};

export type EnrollmentInput = {
  readonly id: string;
  readonly trackCode: string;
  readonly trackName: string;
  readonly targetYear: number | null;
  readonly isPrimary: boolean;
};

export type StudyContext = {
  readonly slug: string;
  readonly trackCode: TrackCode;
  /** CBSE only: "9"–"12"; null for the other tracks or when CBSE has no usable class. */
  readonly classLevel: string | null;
  readonly label: string;
  readonly trackName: string;
  readonly enrollmentId: string;
  readonly targetYear: number | null;
  readonly isCurrent: boolean;
  /** False for a CBSE enrolment without a class 9–12 in the profile. */
  readonly complete: boolean;
};

export function isTrackCode(value: string): value is TrackCode {
  return (TRACK_CODES as readonly string[]).includes(value);
}

function cbseClass(classLevel: string | null): string | null {
  return classLevel && (CBSE_CONTEXT_CLASSES as readonly string[]).includes(classLevel)
    ? classLevel
    : null;
}

export function contextSlug(trackCode: TrackCode, classLevel: string | null): string {
  if (trackCode !== "CBSE") return TRACK_SLUG[trackCode];
  const level = cbseClass(classLevel);
  return level ? `cbse-${level}` : "cbse";
}

/** Inverse of contextSlug; null for anything that is not a context slug. */
export function parseContextSlug(
  slug: string,
): { trackCode: TrackCode; classLevel: string | null } | null {
  const cbse = /^cbse(?:-(\d{1,2}))?$/.exec(slug);
  if (cbse) {
    const level = cbse[1] ?? null;
    if (level !== null && !cbseClass(level)) return null;
    return { trackCode: "CBSE", classLevel: level };
  }
  const entry = Object.entries(TRACK_SLUG).find(([, s]) => s === slug);
  return entry && isTrackCode(entry[0]) ? { trackCode: entry[0], classLevel: null } : null;
}

export function buildContexts(
  enrollments: readonly EnrollmentInput[],
  profileClassLevel: string | null,
): StudyContext[] {
  const known = enrollments.filter((e) => isTrackCode(e.trackCode));
  const primaryId = known.find((e) => e.isPrimary)?.id ?? known[0]?.id;
  return known.map((e) => {
    const trackCode = e.trackCode as TrackCode;
    const classLevel = trackCode === "CBSE" ? cbseClass(profileClassLevel) : null;
    const label =
      trackCode === "CBSE"
        ? classLevel
          ? `${e.trackName} · Class ${classLevel}`
          : `${e.trackName} · class not set`
        : e.trackName;
    return {
      slug: contextSlug(trackCode, classLevel),
      trackCode,
      classLevel,
      label,
      trackName: e.trackName,
      enrollmentId: e.id,
      targetYear: e.targetYear,
      isCurrent: e.id === primaryId,
      complete: trackCode !== "CBSE" || classLevel !== null,
    };
  });
}

export function currentContext(contexts: readonly StudyContext[]): StudyContext | null {
  return contexts.find((c) => c.isCurrent) ?? null;
}

export function findContext(contexts: readonly StudyContext[], slug: string): StudyContext | null {
  return contexts.find((c) => c.slug === slug) ?? null;
}

/**
 * Whether a syllabus unit belongs to a context. CBSE units carry a class;
 * the entrance-exam syllabi do not assign one.
 */
export function unitInContext(context: StudyContext, unitClassLevel: string | null): boolean {
  if (context.trackCode !== "CBSE") return true;
  return context.classLevel !== null && unitClassLevel === context.classLevel;
}
