---
name: educational-qa
description: Educational accuracy and quality review for anything a student will see - correctness, track separation, syllabus scope, notation and units, explanation quality, labels and provenance, no fabricated facts or statistics. Use when reviewing questions, explanations, tutor output, curriculum pages or student-facing copy before it is merged or published.
---

# Educational accuracy and quality assurance

Use the checklist on every student-visible change. A single failed blocking
item stops the change. Content review rules: `docs/CONTENT_PIPELINE.md` §4.3.

## Blocking checks

1. **Correct.** Every answer and key is verified by computation where possible
   (`answer-verification`) or against a cited approved source (biology, factual
   chemistry). An unverifiable claim is labelled unverified, not asserted.
2. **One track at a time.** Pattern, marking, difficulty and scope are stated for
   the specific track (CBSE, JEE Main, JEE Advanced, NEET). Nothing borrowed
   implicitly from another track.
3. **In syllabus** for that track's current syllabus version; out-of-syllabus
   material is flagged, not silently included.
4. **Honest provenance and labels.** Origin label shown; AI-generated and
   synthetic items are never "official" or tied to an exam/year; publisher
   content appears only under a licence that allows it.
5. **No fabrication.** No invented syllabus content, sources, citations,
   statistics, benchmark numbers or student data. Empty states are honest.
6. **Notation and units.** SI units unless the track's convention differs;
   significant figures sensible; symbols defined; LaTeX renders.
7. **Explanation quality.** Steps follow from each other, the method is one a
   student of that track is expected to know, common misconceptions addressed,
   no answer-only explanations for multi-step problems.
8. **Language.** English (owner decision), plain, age-appropriate; no shaming
   wording in weakness feedback; preliminary results never called weaknesses
   (`docs/AI_ARCHITECTURE.md` §8.5).

## How to run a QA pass

1. List the student-visible items changed (questions by code, pages by route,
   copy strings).
2. For each, record pass/fail per check with evidence (verifier output, source
   URL and section, screenshot path).
3. Route subject checks to the subject agents (`physics-validator`,
   `chemistry-validator`, `maths-validator`, `biology-validator`) and syllabus
   checks to `curriculum-auditor`; they work independently and in parallel.
4. Summarise: blocking failures first, then advisory notes. Do not soften a
   failure into a suggestion.
