# EIE student design system (proposed)

**Status: PROPOSAL, consolidated 2026-12-09. None of these values is
implemented.** Final direction and acceptance criteria:
`FINAL_IMPLEMENTATION_PLAN.md`. The live tokens
are in `src/app/globals.css` and `src/lib/design/tokens.ts` (PF-1, PR #33:
indigo `#4338ca` brand, system font stack). This document proposes an
evolution of that system for the student surface. Adopting it is decision
DD-V1..DD-V4 in `DESIGN_DECISIONS.md`; the contrast ratios below were
computed for this document with the WCAG 2.x relative-luminance formula
and must be re-checked by the existing token contrast unit test when
implemented.

## 1. Identity: "the quiet study room"

EIE should feel like a well-made academic book combined with a precise
instrument: warm paper, dark ink, one confident blue, small amounts of
ochre for "you are here". Distinctive through **typography, rhythm and
restraint**, not decoration.

| Is | Is not |
|---|---|
| Paper-warm neutrals, ink text, a single deep "scholar blue" | Purple gradients, neon accents, glass panels |
| Hairline borders, flat surfaces, shadows only on floating layers | Card-in-card stacks, heavy drop shadows |
| One accent (ochre) reserved for "continue" and current position | Rainbow dashboards |
| Subject colours as small identifiers (a 3 px bar, an icon tint) | Whole pages tinted by subject |
| Motion that explains a change (expand, move, confirm) | Confetti, bouncing, looping illustrations |
| Varied layouts per task (reader, runner, exam, analysis) | One dashboard template repeated everywhere |

## 2. Colour tokens

### 2.1 Light theme (proposed default)

| Token | Value | Use | Contrast |
|---|---|---|---|
| `canvas` | `#F7F6F2` | App background (warm paper) | — |
| `surface` | `#FFFFFF` | Content surfaces, question panel | — |
| `surface-sunken` | `#F1F0EB` | Wells, code/maths blocks, table stripes | — |
| `line` | `#E4E3DD` | Decorative dividers only | — |
| `line-strong` | `#80858F` | Input borders, focusable outlines of controls | 3.70:1 on white, 3.43:1 on canvas (≥ 3:1 UI, WCAG 1.4.11) |
| `ink` | `#1A1D23` | Primary text | 16.9:1 on white, 15.6:1 on canvas |
| `ink-muted` | `#4B5260` | Secondary text | 7.85:1 on white, 7.26:1 on canvas |
| `ink-subtle` | `#6B7280` | Captions, metadata (≥ 14 px) | 4.83:1 on white |
| `primary` | `#24459C` | Primary buttons, links, focus ring, selected state | 8.73:1 on white (white text on it 8.73:1) |
| `primary-strong` | `#1B357F` | Hover/pressed | 11.3:1 on white |
| `primary-soft` | `#EEF2FB` | Selected rows, info notices | primary text on it 7.78:1 |
| `accent` | `#9A5B13` | "Continue", current-position marker, weekly rhythm | 5.41:1 on white |
| `accent-soft` | `#FBF4EA` | Accent background | `#8A4F0C` text on it 6.0:1 |
| `success` | `#146C43` | Correct, answered, approved | 6.45:1 on white; 5.78:1 on `#EAF5EF` |
| `warning` | `#93510C` | Draft, unofficial marking, time warning | 6.14:1 on white; 5.58:1 on `#FDF3E3` |
| `danger` | `#B42318` | Incorrect, not answered (exam), destructive | 6.57:1 on white; 5.83:1 on `#FDEEEC` |
| `review` | `#6B3FA0` | Marked for review (exam palette only) | 7.38:1 on white |

Soft backgrounds: `success-soft #EAF5EF`, `warning-soft #FDF3E3`,
`danger-soft #FDEEEC`, `review-soft #F3EEFA`.

### 2.2 Subject identifiers

Used only as a 3 px leading bar, an icon tint or a chart series; always
paired with the subject name.

| Subject | Token | Value | On white |
|---|---|---|---|
| Physics | `subject-physics` | `#0F6B74` (teal) | 6.22:1 |
| Chemistry | `subject-chemistry` | `#9A3B5B` (plum) | 6.67:1 |
| Mathematics | `subject-maths` | `#5B4BB0` (violet-blue) | 6.82:1 |
| Biology | `subject-biology` | `#3F6212` (olive) | 7.08:1 |
| Science (CBSE 8–10) | `subject-science` | reuse `#0F6B74` | 6.22:1 |

### 2.3 Dark theme (optional, follows OS by default)

Research (NN/g) favours light text-on-dark only for some low-vision users
and at night; dark is offered, not defaulted.

| Token | Value | Notes |
|---|---|---|
| `canvas` | `#14171C` | Not pure black (reduces halation) |
| `surface` | `#1C2027` | |
| `surface-raised` | `#242932` | Dialogs, menus |
| `line` | `#2E343E` | |
| `line-strong` | `#6B7380` | 3.75:1 on canvas |
| `ink` | `#E8EAF0` | 14.9:1 on canvas, 13.6:1 on surface |
| `ink-muted` | `#A9B0BD` | 8.24:1 on canvas, 6.70:1 on raised |
| `primary` | `#7EA2F5` | 7.16:1 on canvas; dark text on primary buttons |
| `accent` | `#E0A458` | 8.23:1 on canvas |
| `success` / `warning` / `danger` | `#6CCB9A` / `#F1C27D` / `#F28B82` | 9.1 / 10.9 / 7.5:1 on canvas |
| `review` | `#B79AE6` | 7.51:1 on canvas |

Exam interface in dark mode keeps the same palette **shapes**; colours
switch to the dark set.

## 3. Typography

### 3.1 Families (proposal DD-V2)

| Role | Proposed | Why | Fallback |
|---|---|---|---|
| UI and body | **IBM Plex Sans** (variable, OFL) | Engineered, academic character; distinct from default SaaS sans; has a matching **Plex Sans Devanagari** for a future Hindi edition | `system-ui, "Segoe UI", Roboto, sans-serif` |
| Long-form reading (notes, explanations ≥ 3 paragraphs) | **Source Serif 4** (variable, OFL) | Comfortable for long sessions; signals "study material" vs "interface" | `Georgia, serif` |
| Mathematics | Native MathML with **STIX Two Math** (OFL) | Matches serif text; good glyph coverage for physics and chemistry | `math` (browser default math font) |
| Numerals in data | Plex Sans `tabular-nums` | Scores and timers line up | — |

Self-hosted via `next/font` (downloaded at build, served with static
assets; no browser request to Google), latin subset, `display: swap`.
Approximate cost: three variable WOFF2 files, to be measured at
implementation; preload only the UI family. **Alternative kept open:**
stay on the system stack (zero bytes) and use only the math font.

### 3.2 Scale (16 px root; rem in code)

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `display` | 36 / 44 | 600 | Landing and Home greeting only |
| `h1` | 30 / 38 | 600 | Page titles |
| `h2` | 24 / 32 | 600 | Section titles |
| `h3` | 20 / 28 | 600 | Card and panel titles |
| `body-lg` | 18 / 30 | 400 | Reading mode (serif), question stems |
| `body` | 16 / 26 | 400 | Default text |
| `small` | 14 / 22 | 400/500 | Metadata, table cells |
| `caption` | 12 / 18 | 500 | Badges, axis labels (never essential info alone) |
| `timer` | 20 / 28 | 600 tabular | Exam timer |

Rules: reading measure 60–75 characters (max 720 px); question stems at
18 px; never set body text below 16 px on mobile; letter-spacing 0 except
captions (+0.01em); headings sentence case.

## 4. Spacing, grid and layout

**Spacing scale (4 px base):** `0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64`.
Component padding uses 12/16/24; section gaps 32/48.

**Breakpoints:** `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`
(Tailwind defaults; already used).

| Layout | < 768 | 768–1023 | ≥ 1024 |
|---|---|---|---|
| App shell | Top bar + **bottom tab bar** (5 items, 56 px, safe-area aware) | Top bar + collapsed icon rail (72 px) | Left rail 240 px + top bar |
| Content width | Full, 16 px gutters | 24 px gutters | Max 1120 px (dashboards), 720 px (reading) |
| Home | Single column, primary card first | Two columns | 8/4 split on a 12-column grid |
| Chapter page | Stacked sections, sticky "Practise" button | — | Content 8 cols + sticky side panel 4 cols (progress, actions) |
| Practice runner | Full width question, actions sticky at bottom | — | Centred 720 px column; progress strip on top |
| Exam interface | Question full width; palette in bottom sheet; timer in header | Palette drawer | Question 1fr + palette 320 px right; header with timer and sections |
| Result | Stacked | — | Summary band + two-column analysis |

Touch targets ≥ 44 × 44 px (already the convention, `min-h-11`).

## 5. Surfaces, radius, elevation

| Token | Value | Use |
|---|---|---|
| `radius-sm` | 4 px | Inputs, badges, palette cells |
| `radius-md` | 8 px | Buttons, cards, notices |
| `radius-lg` | 12 px | Dialogs, bottom sheets |
| `radius-full` | 9999 px | Status chips and avatars only |
| `shadow-none` | — | Default: surfaces separated by 1 px `line` |
| `shadow-float` | `0 8px 24px rgba(20,23,28,.12)` | Menus, popovers, bottom sheets, dialogs |

**Card discipline:** a page has at most one level of cards; lists are
rows with dividers, not a grid of cards. Home may use 3–5 cards; Learn,
Progress and Review are mostly rows and tables.

## 6. Components (principles; build on existing `src/components/ui`)

| Component | Exists (PF-1) | Proposed changes |
|---|---|---|
| Button | ✓ `Button.tsx` | Variants: primary, secondary (outline), quiet (text), danger; sizes 40/44/48; loading state keeps width; never icon-only without `aria-label` |
| Badge / StatusBadge | ✓ | One vocabulary: Draft, In review, Approved, Synthetic, Unofficial marking, Not reviewed, Not enough evidence, Preliminary, Not available yet, Blocked (reason) |
| Card | ✓ | Title optional; no nested cards |
| Field | ✓ | Label always visible; hint below; error text with icon + `aria-describedby`; numeric answer input with unit hint |
| Notice | ✓ | Tones info/success/warning/error; dismissible only when non-essential |
| EmptyState | ✓ | Title, one sentence on why, one action; no illustration by default |
| ProgressBar | ✓ | Labelled value + `aria-valuenow`; show n beside percentages |
| StatTile | ✓ | Value, label, n / source line, empty state |
| Table | ✓ | Sortable headers as buttons; sticky header; row links |
| **Context switcher** | — | Button with current context; menu of contexts; "Manage exams" |
| **Bottom tab bar** | — (MobileMenu exists) | 5 items, active indicator, labels always shown |
| **Question block** | Partial (runner) | Stem (MathML), media, options as large radio/checkbox rows with letter, numeric input; status badges row |
| **Exam palette** | Partial | See §8 |
| **Timer** | Partial | Tabular; warning at 10 and 5 min (text + colour); announced to screen readers only at thresholds |
| **Dialog / Bottom sheet** | — | Native `<dialog>`; focus trap; Esc closes non-destructive dialogs |
| **Tabs / Segmented control** | — | Roving tabindex, arrow keys |
| **Evidence meter** | — | "9 of 15 answers · 2 of 3 sessions", no colour judgement until threshold |
| **Chart primitives** | — | See §9 |

**Buttons:** one primary per view region. Labels are verbs ("Start
practice", "Submit test"). Destructive actions are secondary until
confirmed.

**Forms:** single column; group with fieldset/legend; validate on blur and
submit, never while typing; preserve input on error; server is the
authority (Zod at the boundary, already the rule).

**Navigation:** current item has `aria-current="page"`, a 3 px accent
leading bar and bold label — not colour alone.

## 7. Mathematical and scientific notation

Final proposed architecture (DD-R1; the converter dependency needs an
ADR entry and owner approval, DD-O13; nothing is installed):

1. **Format.** Stems, options and explanations stay in the existing text
   columns. Maths is a validated LaTeX subset inside `\( … \)` (inline)
   and `\[ … \]` (display); an allow-list of commands (fractions, roots,
   sub/superscripts, Greek, vectors, integrals, sums, matrices, units);
   `\ce{}` for chemistry is a later extension. No schema change.
2. **Validation.** A pure function in `src/lib` parses the delimiters and
   rejects unknown commands; it runs in the admin authoring path and in
   `data:validate` for seeds, so invalid maths never reaches review.
3. **Rendering.** Server-only module in `src/server` converts each
   segment to MathML with the approved converter (Temml preferred: MathML
   output only, no CSS or fonts shipped; KaTeX with `output: "mathml"` is
   the alternative). Rendered in React Server Components, so no maths
   JavaScript reaches the student's browser.
4. **Caching.** In-process LRU keyed by the SHA-256 of the source segment;
   content is immutable per version, so entries never go stale. No new
   table; persist rendered output only if measurement shows a need.
5. **Fallback.** On conversion failure, show the source text in a
   monospace span with "Formula could not be displayed" for screen
   readers, and log the content id (never the student).
6. **Until DD-O13 is approved**, text renders as plain text exactly as
   today.
- **Accessibility:** native MathML is exposed to screen readers (NVDA +
  MathCAT, VoiceOver); add `alttext` on each `<math>` with a spoken form as
  a fallback.
- **Typography:** `font-family: "STIX Two Math", math`; display maths
  scroll horizontally inside its block on narrow screens instead of
  shrinking; units upright with a thin space (`9.8 m s⁻²`); vectors bold
  upright or arrow consistently per track style guide (educational QA to
  confirm).
- **Numeric answer input:** accepts `2.5`, `2.50`, `-3`, `1e-3`; shows the
  expected unit; never a free-form LaTeX editor for students.

## 8. Exam palette specification

Functional semantics follow the NTA/IIT conventions so practice transfers
to exam day (`DESIGN_RESEARCH.md` §1.8); visuals are EIE's own and never
rely on colour alone.

| State | Shape | Fill / text | Label (screen reader) |
|---|---|---|---|
| Not visited | Square, outline `line-strong` | Surface / ink | "Question 7, not visited" |
| Not answered (visited) | Square with bottom notch | `danger-soft` / `danger` | "…, not answered" |
| Answered | Square, filled | `success` / white, small check glyph | "…, answered" |
| Marked for review | Circle | `review` / white | "…, marked for review, not answered" |
| Answered and marked | Circle with check dot | `review` / white + `success` dot | "…, answered and marked for review — will be evaluated" (only if the active configuration says so) |
| Current | Any of the above + 2 px `primary` ring | — | `aria-current="step"` |

A legend with counts sits above the grid. Keyboard: arrow keys move in
the grid, Enter opens; `Alt+N` next, `Alt+P` previous, `Alt+M` mark,
`Alt+S` save & next (shortcuts listed in instructions, can be turned off).

## 9. Charts and progress indicators

- Every chart answers a question a student has ("Am I improving in
  Physics?"). No decorative radar charts, no gauges.
- Allowed forms: **line** (score or accuracy over attempts, with point
  markers and n tooltips), **horizontal bar** (per subject/chapter
  accuracy with n labels), **stacked bar** (correct / incorrect /
  unanswered), **strip/dot plot** (time per question).
- Always show sample size; points with n below the threshold are hollow
  and labelled "preliminary".
- Every chart has a visible title, a text summary sentence above it
  ("Accuracy rose from 52 % to 61 % over your last 4 tests (n = 120
  answers)") and a "Show as table" toggle. SVG with `role="img"` and
  `aria-labelledby` the summary.
- Colour: subject identifiers or a single primary series; patterns or
  direct labels for multi-series.
- Implementation: hand-written SVG components (no chart dependency needed
  for these forms).

## 10. Motion

| Token | Value | Use |
|---|---|---|
| `duration-fast` | 120 ms | Hover, press, checkbox |
| `duration-base` | 180 ms | Expand/collapse, tab change |
| `duration-slow` | 240 ms | Sheets, dialogs |
| `ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | All |

Allowed: answer-feedback colour transition, sheet slide, progress bar
growth after a session. Not allowed: celebration animations, parallax,
autoplaying media, animated counters. `prefers-reduced-motion` already
disables transitions globally; keep it.

## 11. Loading, empty and error patterns

- **Loading:** skeletons with the final layout's geometry; show after 300
  ms to avoid flashes; no full-page spinners.
- **Empty:** says what will appear and how to make it appear ("Your
  accuracy trend appears after 2 tests in JEE Main.").
- **Not available yet:** neutral badge + one-line reason + what the
  student can do instead. Never a disabled control without explanation.
- **Errors:** human sentence, what is safe ("Your answers are saved"),
  one action.

## 12. Accessibility requirements (WCAG 2.2 AA minimum)

- Contrast: text ≥ 4.5:1, large text and UI components ≥ 3:1 (all
  proposed tokens meet this; verified by unit test at implementation).
- Colour never the only signal (palette, correct/incorrect, chart series).
- Full keyboard operation, visible focus (3 px `primary` outline, already
  global), no keyboard traps except intentional modal focus.
- Landmarks: one `main`, `nav` with labels, skip link.
- Timers: announce only at thresholds; students may request extended time
  only through an owner-approved accommodation policy (DD-O9).
- Target size ≥ 24 × 24 px (WCAG 2.5.8), ≥ 44 px preferred.
- Text resize to 200 % without loss; reflow at 320 px.
- Respect `prefers-color-scheme`, `prefers-reduced-motion`,
  `prefers-contrast` (thicker borders).
- Maths via MathML with `alttext`; images need alt text before review
  approval (content pipeline rule to add).

## 13. Performance budget (design-level)

Student pages server-rendered; first-load JS per route ≤ 120 KB gzip
(target, to be measured); fonts ≤ 3 files; no third-party scripts (no
analytics SDKs, no ad scripts); images lazy, AVIF/WebP. Targets are
objectives until measured (CLAUDE.md §5.7).
