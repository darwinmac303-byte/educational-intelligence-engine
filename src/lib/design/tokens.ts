/**
 * EIE design tokens. The single source of the colour values that
 * `src/app/globals.css` declares: COLORS in its `@theme` block (light, the
 * default) and DARK_COLORS in its dark-theme block. A unit test checks that
 * the two files agree and that every text/background pair below meets WCAG
 * AA (4.5:1 for normal text, 3:1 for large text and UI boundaries).
 *
 * Values follow docs/student-experience/DESIGN.md §2 (warm paper, scholar
 * blue, ochre accent). They are PROVISIONAL until the owner decides DD-O12;
 * changing the identity means editing only this file and globals.css.
 */
export const COLORS = {
  ink: "#1a1d23",
  "ink-muted": "#4b5260",
  surface: "#ffffff",
  "surface-muted": "#f1f0eb",
  canvas: "#f7f6f2",
  line: "#e4e3dd",
  "line-strong": "#80858f",
  brand: "#24459c",
  "brand-strong": "#1b357f",
  "brand-soft": "#eef2fb",
  "on-strong": "#ffffff",
  accent: "#9a5b13",
  "accent-soft": "#fbf4ea",
  success: "#146c43",
  "success-soft": "#eaf5ef",
  warning: "#93510c",
  "warning-soft": "#fdf3e3",
  danger: "#b42318",
  "danger-soft": "#fdeeec",
  review: "#6b3fa0",
  "review-soft": "#f3eefa",
  "subject-physics": "#0f6b74",
  "subject-chemistry": "#9a3b5b",
  "subject-maths": "#5b4bb0",
  "subject-biology": "#3f6212",
  "nav-bg": "#0b1020",
  "nav-raised": "#1a2140",
  "nav-ink": "#e8ecf6",
  "nav-muted": "#9aa5c0",
} as const;

export type ColorToken = keyof typeof COLORS;

/**
 * Dark theme (optional; DESIGN.md §2.3). Same token names, so components
 * never branch on the theme. The admin navigation colours do not change.
 */
export const DARK_COLORS: Readonly<Record<ColorToken, string>> = {
  ink: "#e8eaf0",
  "ink-muted": "#a9b0bd",
  surface: "#1c2027",
  "surface-muted": "#242932",
  canvas: "#14171c",
  line: "#2e343e",
  "line-strong": "#7a8291",
  brand: "#7ea2f5",
  "brand-strong": "#a9c1fa",
  "brand-soft": "#1d2a4a",
  "on-strong": "#14171c",
  accent: "#e0a458",
  "accent-soft": "#33271a",
  success: "#6ccb9a",
  "success-soft": "#173326",
  warning: "#f1c27d",
  "warning-soft": "#3a2c17",
  danger: "#f28b82",
  "danger-soft": "#3b1f1e",
  review: "#b79ae6",
  "review-soft": "#2c2340",
  "subject-physics": "#5cc2cc",
  "subject-chemistry": "#e597b1",
  "subject-maths": "#a99cf0",
  "subject-biology": "#a3cf6a",
  "nav-bg": "#0b1020",
  "nav-raised": "#1a2140",
  "nav-ink": "#e8ecf6",
  "nav-muted": "#9aa5c0",
};

/** Pairs used for text in the product, with the minimum ratio each needs. */
export const CONTRAST_PAIRS: readonly {
  fg: ColorToken;
  bg: ColorToken;
  min: number;
}[] = [
  { fg: "ink", bg: "surface", min: 4.5 },
  { fg: "ink", bg: "canvas", min: 4.5 },
  { fg: "ink", bg: "surface-muted", min: 4.5 },
  { fg: "ink-muted", bg: "surface", min: 4.5 },
  { fg: "ink-muted", bg: "surface-muted", min: 4.5 },
  { fg: "ink-muted", bg: "canvas", min: 4.5 },
  { fg: "brand", bg: "surface", min: 4.5 },
  { fg: "brand", bg: "brand-soft", min: 4.5 },
  { fg: "brand-strong", bg: "brand-soft", min: 4.5 },
  { fg: "on-strong", bg: "brand", min: 4.5 },
  { fg: "on-strong", bg: "brand-strong", min: 4.5 },
  { fg: "on-strong", bg: "success", min: 4.5 },
  { fg: "on-strong", bg: "danger", min: 4.5 },
  { fg: "on-strong", bg: "review", min: 4.5 },
  { fg: "on-strong", bg: "accent", min: 4.5 },
  { fg: "accent", bg: "surface", min: 4.5 },
  { fg: "accent", bg: "accent-soft", min: 4.5 },
  { fg: "success", bg: "surface", min: 4.5 },
  { fg: "success", bg: "success-soft", min: 4.5 },
  { fg: "warning", bg: "surface", min: 4.5 },
  { fg: "warning", bg: "warning-soft", min: 4.5 },
  { fg: "danger", bg: "danger-soft", min: 4.5 },
  { fg: "danger", bg: "surface", min: 4.5 },
  { fg: "review", bg: "surface", min: 4.5 },
  { fg: "review", bg: "review-soft", min: 4.5 },
  { fg: "subject-physics", bg: "surface", min: 4.5 },
  { fg: "subject-chemistry", bg: "surface", min: 4.5 },
  { fg: "subject-maths", bg: "surface", min: 4.5 },
  { fg: "subject-biology", bg: "surface", min: 4.5 },
  { fg: "nav-ink", bg: "nav-bg", min: 4.5 },
  { fg: "nav-muted", bg: "nav-bg", min: 4.5 },
  { fg: "nav-ink", bg: "nav-raised", min: 4.5 },
  { fg: "nav-muted", bg: "nav-raised", min: 4.5 },
  // Non-text: input borders and focus rings against their background.
  { fg: "line-strong", bg: "surface", min: 3 },
  { fg: "line-strong", bg: "canvas", min: 3 },
  { fg: "brand", bg: "canvas", min: 3 },
];

function channel(hex: string, offset: number): number {
  const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance per WCAG 2.x. */
export function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
