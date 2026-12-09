/**
 * Keyboard shortcuts for the runners (S-13, S-17). Letters and digits pick
 * options; other keys act only when the focus is not in a text field, so
 * typing a numerical answer never triggers an action.
 */

export type ShortcutAction =
  | { readonly kind: "choose"; readonly index: number }
  | { readonly kind: "next" }
  | { readonly kind: "previous" }
  | { readonly kind: "save_next" }
  | { readonly kind: "mark_next" }
  | { readonly kind: "clear" }
  | { readonly kind: "check" }
  | { readonly kind: "palette" };

export const SHORTCUT_HELP: readonly {
  keys: string;
  action: string;
  exam?: boolean;
  practice?: boolean;
}[] = [
  { keys: "A–D or 1–4", action: "Choose an option" },
  { keys: "Enter", action: "Check answer", practice: true },
  { keys: "S", action: "Save and next", exam: true },
  { keys: "M", action: "Mark for review and next", exam: true },
  { keys: "X", action: "Clear response", exam: true },
  { keys: "N or →", action: "Next question" },
  { keys: "P or ←", action: "Previous question" },
  { keys: "G", action: "Go to the question palette", exam: true },
];

export function shortcutFor(
  event: {
    readonly key: string;
    readonly altKey?: boolean;
    readonly ctrlKey?: boolean;
    readonly metaKey?: boolean;
  },
  context: {
    readonly mode: "practice" | "exam";
    readonly optionCount: number;
    readonly inTextField: boolean;
  },
): ShortcutAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey || context.inTextField) return null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const letter = "abcdefgh".indexOf(key);
  const digit = "12345678".indexOf(key);
  const index = letter >= 0 && key.length === 1 ? letter : digit;
  if (index >= 0 && index < context.optionCount) return { kind: "choose", index };
  if (key === "n" || key === "ArrowRight") return { kind: "next" };
  if (key === "p" || key === "ArrowLeft") return { kind: "previous" };
  if (context.mode === "practice") return key === "Enter" ? { kind: "check" } : null;
  if (key === "s") return { kind: "save_next" };
  if (key === "m") return { kind: "mark_next" };
  if (key === "x" || key === "Delete") return { kind: "clear" };
  if (key === "g") return { kind: "palette" };
  return null;
}
