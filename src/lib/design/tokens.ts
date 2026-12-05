/**
 * EIE design tokens (PF-1). The single source of the colour values that
 * `src/app/globals.css` declares in its `@theme` block; a unit test checks
 * that the two agree and that every text/background pair below meets WCAG AA
 * (4.5:1 for normal text, 3:1 for large text and UI boundaries).
 */
export const COLORS = {
  ink: "#0f172a",
  "ink-muted": "#475569",
  surface: "#ffffff",
  "surface-muted": "#f5f6fa",
  canvas: "#f1f3f9",
  line: "#e2e8f0",
  "line-strong": "#94a3b8",
  brand: "#4338ca",
  "brand-strong": "#3730a3",
  "brand-soft": "#eef2ff",
  accent: "#0f766e",
  "accent-soft": "#e6f4f1",
  success: "#137033",
  "success-soft": "#e8f5ec",
  warning: "#a35200",
  "warning-soft": "#fdf3e6",
  danger: "#b91c1c",
  "danger-soft": "#fdecec",
  "nav-bg": "#0b1020",
  "nav-raised": "#1a2140",
  "nav-ink": "#e8ecf6",
  "nav-muted": "#9aa5c0",
} as const;

export type ColorToken = keyof typeof COLORS;

/** Pairs used for text in the product, with the minimum ratio each needs. */
export const CONTRAST_PAIRS: readonly {
  fg: ColorToken;
  bg: ColorToken;
  min: number;
}[] = [
  { fg: "ink", bg: "surface", min: 4.5 },
  { fg: "ink", bg: "canvas", min: 4.5 },
  { fg: "ink-muted", bg: "surface", min: 4.5 },
  { fg: "ink-muted", bg: "surface-muted", min: 4.5 },
  { fg: "ink-muted", bg: "canvas", min: 4.5 },
  { fg: "brand", bg: "surface", min: 4.5 },
  { fg: "brand", bg: "brand-soft", min: 4.5 },
  { fg: "brand-strong", bg: "brand-soft", min: 4.5 },
  { fg: "surface", bg: "brand", min: 4.5 },
  { fg: "surface", bg: "brand-strong", min: 4.5 },
  { fg: "accent", bg: "surface", min: 4.5 },
  { fg: "accent", bg: "accent-soft", min: 4.5 },
  { fg: "success", bg: "success-soft", min: 4.5 },
  { fg: "warning", bg: "warning-soft", min: 4.5 },
  { fg: "danger", bg: "danger-soft", min: 4.5 },
  { fg: "danger", bg: "surface", min: 4.5 },
  { fg: "nav-ink", bg: "nav-bg", min: 4.5 },
  { fg: "nav-muted", bg: "nav-bg", min: 4.5 },
  { fg: "nav-ink", bg: "nav-raised", min: 4.5 },
  { fg: "nav-muted", bg: "nav-raised", min: 4.5 },
  // Non-text: input borders and focus rings against their background.
  { fg: "line-strong", bg: "surface", min: 2.5 },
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
