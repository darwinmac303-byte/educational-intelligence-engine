/**
 * Who may open the JEE short notes (pure; the server applies it).
 *
 * The notes are written for JEE Main and JEE Advanced, so they are offered
 * only to a student with a JEE enrolment (tracks stay separate, CLAUDE.md
 * §5.4). Signing in, the account status and closed registration are the
 * platform's existing rules and are checked before this.
 */

export const NOTES_TRACKS = ["JEE_MAIN", "JEE_ADV"] as const;

export type NotesAccess =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: "no_jee_enrolment" };

export function notesAccessFor(contexts: readonly { readonly trackCode: string }[]): NotesAccess {
  return contexts.some((c) => (NOTES_TRACKS as readonly string[]).includes(c.trackCode))
    ? { allowed: true }
    : { allowed: false, reason: "no_jee_enrolment" };
}

/**
 * The notes are a controlled preview until two human reviewers approve
 * them: on in development and tests, and in a production build only when
 * EIE_STUDY_NOTES_PREVIEW=1 is set (for local `next start` checks).
 */
export function studyNotesPreviewEnabled(env: {
  readonly NODE_ENV?: string;
  readonly EIE_STUDY_NOTES_PREVIEW?: string;
}): boolean {
  return env.NODE_ENV !== "production" || env.EIE_STUDY_NOTES_PREVIEW === "1";
}
