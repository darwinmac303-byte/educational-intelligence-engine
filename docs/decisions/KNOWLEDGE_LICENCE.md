# Knowledge Layer licence: reconciliation, and the 52 constants and atomic weights

**Status: for decision. Nothing here is applied.** The registry and the
code stay as they are until the owner approves the exact wording (owner,
2026-12-04: "wait for my explicit approval before implementing changes
that depend on them").

## 1. What the owner approved

Owner, 2026-12-04: "EIE-authored content, after two independent human
reviewers approve the exact content version, for: Display. Original
question generation. Explanations. Internal computation. Verification. Do
not add AI retrieval, model evaluation, training or any other use without
presenting it as a separate decision."

This covers the **63 EIE-drafted entries** (source
`eie-engineering-knowledge`: 35 formulas, 17 fact cards, 4 misconceptions,
7 sub-concepts). It does not cover the 17 constants or the 35 atomic
weights, which come from published reference data (§4).

## 2. Where the registry and code differ from the approval

| # | Approved | Registry or code today | Change needed |
|---|---|---|---|
| L1 | An active licence | Licence `eie-engineering-knowledge-v1` is `status: draft` | Activate it, with the owner's approval cited |
| L2 | Five uses: display, original question generation, explanations, internal computation, verification | Licence lists `store, display, derive_questions, ai_retrieval, model_evaluation`; every one of the 115 entries lists `store, display, derive_questions, model_evaluation` | Remove `ai_retrieval` and `model_evaluation` from the licence and from every entry |
| L3 | Each use only after two independent reviewers approve the exact version | Effective uses are computed as `permittedUses ∩ licence`, ignoring status (`src/server/knowledge/check.ts`); the licence's condition gates only display | Effective uses also require status `approved` for the exact version, in the checker and the database seed, with tests |
| L4 | Two **independent** reviewers | `check.ts` and the database accept the owner as one of the two accepts, and allow `approved` over an objection with the owner's accept | Decide whether the owner counts (§3, D-L3) |
| L5 | "EIE-authored" | Entries are drafted by Claude (`author: agent:claude`) | Say explicitly whether Claude-drafted entries count as EIE-authored (§3, D-L4) |

**How the five uses map onto the existing use codes.** The database has a
fixed list of use codes (`content_use`, migration
`20261202200000_knowledge_sources.sql`). The five approved uses map onto
three of them:

| Approved use | Code | Definition in the migration |
|---|---|---|
| Display | `display` | Show to students (as published content) |
| Original question generation | `derive_questions` | Write new questions or explanations based on it |
| Explanations | `derive_questions` (and `display` to show them) | as above |
| Internal computation | `store` | Keep a private copy and extract it (internal processing) |
| Verification | `store` | as above |

Two choices follow:

- **Option A (recommended): use the three existing codes.** No migration.
  The licence text names the five approved uses so the mapping is on
  record. Weakness: `store` also covers "keep a private copy and extract
  it", which is broader than computation and verification, and
  `derive_questions` does not separate questions from explanations.
- **Option B: add precise codes** (`internal_computation`, `verification`,
  `explanations`) by migration, and grant exactly the five. More precise,
  but every consumer of `content_use` must handle the new codes, and the
  content registry's other sources need the same review.

The engine's deterministic lookups (the solver and verifier reading a
formula or a constant) are internal computation and verification, so they
are `store` under option A. `ai_retrieval` is kept for retrieval by a
model and is not granted.

## 3. Decisions the owner needs to make

**D-L1. Activate the licence with exactly the five uses.** Recommended,
with option A above.

**D-L2. Development and test use of draft entries.** Read literally, the
approval makes *every* use, including the engine's internal computation,
wait for two reviews. Today the engine uses draft entries in development
and tests (no student sees anything). This is not one of the five approved
uses applied to approved content; it is a separate use of unapproved
content, so it is presented separately:

- A (recommended). Draft entries may be used inside the engine for
  development and automated tests only. Nothing derived from a draft entry
  reaches a student, a reviewer packet as authoritative content, or any
  model. Every engine output records the Knowledge Layer version, so an
  output that used a draft entry can be identified.
- B. No use at all until approved. Engine development on the solver,
  verifier and explanations stops until reviewers have approved the
  entries they use (`docs/reviewers/WORKLOAD.md` §1: the 32 physics
  entries take about 1–5 hours per physics reviewer).

**D-L3. Does the owner count as one of the two independent reviewers?**

- A (recommended). No, for entries the owner did not write: two appointed
  reviewers must accept. The owner still settles disagreements. Code
  change: `check.ts` and the database constraint (a migration with pgTAP
  tests).
- B. Yes, as the code does today. Faster, but "independent" then depends on
  the owner having reviewed blind to the other reviewer.

**D-L4. Are Claude-drafted entries "EIE-authored"?**

- A (recommended). Yes: entries drafted by EIE engineering, including
  Claude, in EIE's own words and never copied, with the owner as licensor.
  This matches how the 63 entries were made.
- B. No: only owner-written entries (already covered by
  `eie-owner-authored-v1`); the 63 need a different licence or rewriting.

## 4. The 52 constants and atomic weights

### 4.1 What they are

| Store | Entries | Source recorded | What is stored |
|---|---|---|---|
| `knowledge/constants.yaml` | 17 | `codata-2018` (NIST / CODATA) | Symbol, name, value, SI unit, an `exact` flag. 10 are exact by definition (c, h, e, k_B, N_A and the values derived from them: R, F, σ; plus g_n and the standard atmosphere, which are conventional values set by the CGPM, not CODATA). 7 are measured (G, mₑ, mₚ, mₙ, ε₀, μ₀, mᵤ) |
| `knowledge/elements.yaml` | 35 | `iupac-standard-atomic-weights` | Symbol, name, atomic number and an abridged standard atomic weight |

Both sources are registered with no licence (`licences: []`), so every one
of the 52 entries has no effective use today. All 52 are drafts typed by
Claude, marked to be checked by a person against the published table.

### 4.2 The rights question

These entries are numbers, names and symbols: facts about nature and SI
conventions, not anyone's text. Engineering's reading, which is **not legal
advice and has not been reviewed by a lawyer**, is:

- Indian copyright protects original expression, not facts or data as
  such. A compilation can be protected for its selection and arrangement,
  but 17 values and 35 values arranged in EIE's own format do not
  reproduce either table.
- India has no separate database right of the kind the EU has.
- So these entries probably need **no licence**, only correct attribution
  and checking. The website terms of NIST and of the IUPAC table pages
  should still be read by a person before the decision, because neither
  page's terms have been checked for this document.

What would need care: copying the tables' text, notes, footnotes or layout
(not done), or importing a whole table by download (not proposed).

### 4.3 How they should be governed (recommended)

1. **A separate source basis**: record CODATA and IUPAC as
   `public_factual_data`, owner-decided, with the same five uses as §1 and
   no others, and conditions: values, units and names only; never the
   tables' text or layout; cite the exact edition; each entry reviewed
   against that edition.
2. **Review against the cited edition**, two reviewers per entry (physics
   for constants, chemistry for atomic weights). The checklist is the
   Knowledge Layer checklist; "source cited correctly" means the value,
   unit and edition match the cited table. Adjudication by computation or
   by the cited table, never by vote.
3. **Correct citations.** g_n and the standard atmosphere are CGPM
   conventions, not CODATA values; their entries should cite the SI
   Brochure. The mass of the electron, proton and neutron and G change
   between CODATA adjustments; the reviewer confirms which adjustment the
   entries should follow. CODATA has published a later adjustment than
   2018; moving to it is a content version change (new entry versions, new
   reviews).
4. **Exact versus measured.** Exact values are never rounded. Measured
   values keep their published digits; the uncertainty may be added so the
   verifier can widen its tolerance (see `VERIFICATION_ARCHITECTURE.md`
   §4).
5. **Atomic weights are conventions too.** IUPAC gives some standard atomic
   weights as intervals and publishes abridged and conventional values.
   CBSE, JEE and NEET questions usually state the molar masses to use, and
   commonly use rounded values (for example 35.5 for chlorine). Rule: a
   value stated in the question always wins; the table is a fallback; the
   entry records whether it holds the abridged or the conventional value.
6. **Exam conventions are exam configuration, not constants.** "Take
   g = 10 m/s²" is question data. A track that habitually uses a rounded
   value (if a reviewer confirms one) is recorded in that track's exam
   configuration, never by changing the constant.

### 4.4 Options for the 52

| Option | What happens | Consequence |
|---|---|---|
| **A (recommended).** Record the two sources as public factual data with the five uses and the conditions in §4.3, after a person reads both sites' terms | The 52 entries can be reviewed in the first round and, once approved, used | Needs the owner's decision on a rights classification, and two reviews per entry |
| B. Wait for a legal review | Nothing changes | The verifier keeps using draft constants only in development (D-L2); no constant can be shown to students |
| C. No constants table: only values stated in the question | No rights question | The solver and verifier lose every question that relies on a standard constant (charge of an electron, Avogadro's number, R) |

## 5. What changes once the owner decides

For D-L1 to D-L4 and §4 option A: a registry change (licence activated,
two sources reclassified, uses trimmed), removal of `ai_retrieval` and
`model_evaluation` from all 115 entries, the checker and seed change that
gates effective uses on `approved` status (with tests), the review-rule
change if D-L3 is A (migration and pgTAP tests), corrected citations for
g_n and the atmosphere, and a reseed. Each is a separate small PR, after
the owner approves the text.
