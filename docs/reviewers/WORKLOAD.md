# Reviewer workload: where the 45–85 hours per physics reviewer come from

**Status: estimate (2026-12-04).** Every time per item below is an
assumption until the calibration round measures real minutes. The sample
sizes are exact calculations. Nothing here lowers any gate. Where a way to
reduce the work is listed, it is marked with whether it keeps the standard
unchanged; options that would lower the standard are named as such and not
recommended.

## 1. The physics first round, line by line

Each item is done by **both** physics reviewers independently, so every
figure below is per reviewer, and the project total is twice it.

| Work | Items per reviewer | Minutes per item (assumed) | Hours per reviewer | Why this many |
|---|---|---|---|---|
| Knowledge Layer entries (25 formulas, 4 sub-concepts, 3 misconceptions) | 32 | 2–10 | 1.1–5.3 | Every EIE-drafted physics entry the solver can use. Constants wait for a rights decision |
| EIE-03/EIE-04 held-out set: blind solve, then key and checklist | 300 | 8–15 | 40–75 | §2: about 300 answered items are needed for the 1 % gate, and the engine answers about half of what it sees; the physics share of a ~600-item set is about 300, because 25 of the solver's 35 formulas are physics |
| EIE-01 parse blind set (format, quantities, target) | 40 | 3–5 | 2.0–3.3 | 40 items per track, as for blind v1 and v2 |
| EIE-02 placement on the same items | (same 40) | +1–2 | 0.7–1.3 | Shares the EIE-01 items |
| **Total** | | | **43.8–84.9** | Rounded to 45–85 hours |

The held-out set is 88–91 % of the total. Everything else is small.

Not included: **writing** the held-out items. Someone other than the
engine's author must write about 600–750 original items with keys and
solutions before review starts (`README.md` §6). Who writes them (people,
or an independent agent whose items the reviewers then check) is an open
owner choice; it is a separate workload from reviewing.

What one held-out item involves for a reviewer:

1. Read the question and solve it on paper without the key (blind part),
   write the answer, and note the minutes. Assumed 5–10 minutes for a
   Class 11–12, JEE Main or NEET numerical.
2. Open the key sheet; complete the eight-point checklist (clear wording,
   one defensible answer, sufficient data, key correct, solution correct,
   in syllabus, difficulty right, no copied text) and accept, revise or
   reject with a reason. Assumed 3–5 minutes.

The comparisons are done by the tool, not by the reviewer: for each item it
compares each blind answer with the key (two comparisons) and the two
reviewers' decisions with each other (one pair). For 300 items that is 600
key comparisons and 300 decision pairs, at no reviewer time.

## 2. How the 1 % gate is measured

**Gate (provisional, `docs/PHASE1_APPROVAL.md` §2):** EIE-03 wrong among
answered ≤ 1 %. "Answered" excludes abstentions. A wrong answer includes an
answer where the reviewed key says the engine should have abstained.

**Measurement.** After the set is reviewed, adjudicated and frozen (the
owner signs the freeze manifest), the frozen engine is run once. The
statistic is the exact (Clopper–Pearson) one-sided 95 % upper confidence
bound on the wrong-answer rate among answered items. The gate is met when
that bound is at most 1 %. A point estimate under 1 % is not enough: with 1
wrong out of 100 answered, the point estimate is 1 % but the true rate
could be as high as 4.7 %.

Answered items needed, and the bound they give:

| Answered items | 0 wrong | 1 wrong | 2 wrong | 3 wrong |
|---|---|---|---|---|
| 100 | 2.95 % | 4.66 % | 6.16 % | 7.57 % |
| 200 | 1.49 % | 2.35 % | 3.11 % | 3.83 % |
| **299** | **1.00 %** | 1.58 % | 2.09 % | 2.57 % |
| 473 | 0.63 % | **1.00 %** | 1.33 % | 1.63 % |
| 628 | 0.48 % | 0.75 % | **1.00 %** | 1.23 % |

So 299 answered items with no wrong answer is the smallest set that can
pass. With one wrong answer the set must have 473 answered items, with
two, 628.

**From answered items to items reviewed.** On held-out v2 (60 agent-written items,
measured on solver `eie-03/2`, not the current `eie-03/7`) the solver
answered 28 of 60 items (47 %). At that rate, 299 answered items need about
640 reviewed items; at 40 % about 750; at 55 % about 545. The ~600 figure
assumes roughly half and could be short; the owner can add items in packets
until the answered count is reached.

## 3. Whether this sample gives enough confidence

**If the set passes, the confidence is sound:** with 299 answered and 0
wrong, we are 95 % confident the true wrong rate is at most 1 %, under the
conditions in §4.

**But a 299-item plan often fails even for a good engine.** The chance of
passing depends on the engine's true wrong rate:

| True wrong rate | Pass with 299 answered (0 wrong allowed) | 473 (1 allowed) | 628 (2 allowed) | 1,000 (4 allowed) |
|---|---|---|---|---|
| 0.1 % | 74.1 % | 91.8 % | 97.4 % | 99.6 % |
| 0.2 % | 55.0 % | 75.6 % | 86.7 % | 94.8 % |
| 0.5 % | 22.3 % | 31.5 % | 39.2 % | 44.0 % |
| 1.0 % | 5.0 % | 5.0 % | 5.0 % | 2.9 % |

So 299 is the minimum to *demonstrate* ≤ 1 %, not a size that reliably
does so. An engine that is genuinely five times better than the gate
(0.2 %) fails the 299 plan almost half the time; 628 answered items give it
an 87 % chance. The last row is the safeguard: an engine exactly at 1 %
passes at most 5 % of the time, exactly 5 % only at the boundary sizes
299, 473 and 628.

**Recommendation.** Plan for 299 answered items, and if one or two wrong
answers appear, continue to 473 or 628 rather than declaring failure. This
is a pre-registered rule, decided before the run: the final size is fixed
by the number of wrong answers, not by looking at the bound and stopping
when it looks good. Stopping as soon as the bound dips under 1 % would
inflate the error rate and is not allowed.

## 4. Conditions the statistics rely on

1. **Independent items.** The bound assumes each answered item is an
   independent trial. Items that are near copies of each other (the same
   template with different numbers) are not independent. Rule: no more than
   about 5 % of items per formula-and-wording template, and items from
   several authors. Without this, the effective sample is smaller than the
   count.
2. **Correct keys.** A wrong key can hide a wrong engine answer or invent
   one. Two blind solves plus adjudication make a surviving key error
   unlikely: if each reviewer independently misses a key error 5 % of the
   time, both miss it 0.25 % of the time; at 10 %, 1 %. The second figure
   would be as large as the gate itself, which is why both blind solves and
   adjudication are required and why one reviewer per item is not enough.
3. **Representative wording.** The set must read like real CBSE, JEE Main
   and NEET questions. An agent-written set in one style can pass while
   real wording fails (seven independent reviews in P1-M8 found such
   wording). Items should be written by several people or agents, and the
   reviewers' "in syllabus" and "clear wording" checks apply.
4. **One run on a frozen set.** The engine is frozen before the set is
   seen by anyone who works on it, and run once. A second run after a fix
   needs a new set.
5. **Per track or overall.** `PHASE1_APPROVAL.md` §2 says results are
   reported per track. If the owner reads the 1 % gate as applying to each
   track separately, every track needs its own 299+ answered items: about
   three times the work for three tracks. **This needs the owner's
   ruling.** Recommended: overall gate for the first release, with per-track
   counts reported and a per-track gate before a track is marketed on
   solver accuracy.

## 5. Adjudication workload

Adjudication is expected on 10–20 % of items (an estimate; calibration
measures it). An item goes to adjudication when the reviewers' decisions
differ, a blind answer does not match the key, or either recognised the
item.

| Set | Items | Adjudications (10–20 %) | Minutes each (assumed) | Adjudicator hours |
|---|---|---|---|---|
| Physics held-out | 300 | 30–60 | 10–20 | 5–20 |
| Physics Knowledge Layer entries | 32 | 3–6 | 10–20 | 0.5–2 (owner only) |
| Physics parse set | 40 | 4–8 | 5–10 | 0.3–1.3 |

For Knowledge Layer entries only the owner's ruling settles a disagreement
(`src/server/knowledge/check.ts`). A revised item goes back to two fresh
reviews, which adds to the reviewers' totals.

## 6. Ways to reduce the work

| Option | Effect on work | Effect on the standard | Recommendation |
|---|---|---|---|
| **Sealed run before review.** Run the frozen engine once on the unreviewed set, seal its outputs (hashes recorded, nobody looks), then have reviewers blind-solve only the items the engine answered. The gate counts only answered items, so abstained items do not need review for it | Held-out review roughly halves: about 300 reviewed items in all instead of about 600, so about 150 per physics reviewer, about 24–47 hours in total. Authors still write about 600–750 items | Unchanged for the 1 % gate: the same answered items get the same two blind solves and adjudication. Abstention quality (whether the engine abstained where it could have answered) is then not measured on this set; it is not a gate | **Recommended, as an owner decision**, because it changes the order of steps in the protocol |
| **Fail fast.** Review in packets; if three wrong answers appear before 628 answered, stop: the gate cannot be met on this set | Saves work only when the engine fails | Unchanged | Recommended |
| **Calibrate first.** A 20-item calibration packet measures real minutes per item and the answer rate | Better estimates | Unchanged | Recommended (planned) |
| One reviewer per item instead of two | Halves the work | **Lowers it**: a missed key error becomes 5–10 % instead of 0.25–1 % (§4.2) | Not recommended |
| Accept the point estimate (≤ 1 % observed) instead of the bound | 100 items could pass | **Lowers it**: true rate could be 4.7 % | Not recommended |
| Fewer, harder items | — | **Lowers it**: the bound is about count, not difficulty | Not recommended |

## 7. The other subjects, by the same method

| Subject | Knowledge entries | Held-out items | Parse items | Hours per reviewer (estimate) |
|---|---|---|---|---|
| Physics | 32 | ~300 | 40 | 45–85 |
| Chemistry | 9 | ~200 | 40 | 30–55 |
| Mathematics | 5 | ~100 | 40 | 16–32, plus the convention session |
| Biology | 17 fact cards | — (no solver scope) | 40 | 3–8 |

With the sealed-run option, the held-out hours fall by about half in each
subject. The split between subjects follows the solver's formula coverage
and changes when coverage changes.
