import type { SourceEntry } from "../registry.ts";

/**
 * SYNTHETIC test material, written for these tests. It imitates the layout
 * of a study module (running header, chapter, sections, worked example,
 * exercise with options, answer key) but copies no published book.
 */
export const SYNTHETIC_PAGES: readonly string[][] = [
  [
    "EIE Synthetic Module - Physics",
    "CHAPTER 3",
    "Motion in a Straight Line",
    "3.1 Uniform Acceleration",
    "A body moving with constant acceleration a obeys v = u + a×t and",
    "v² = u² + 2as, where u is the initial velocity and s the displacement.",
    "Example 1 A car starts from rest and accelerates at 2 m/s² for 5 s. Find its final velocity.",
    "Solution: v = u + at = 0 + 2 × 5 = 10 m/s.",
    "3",
  ],
  [
    "EIE Synthetic Module - Physics",
    "3.2 Free Fall",
    "Near the surface of the Earth a freely falling body has acceleration g, and",
    "the time to fall a height h from rest is t = √(2h/g).",
    "Exercises",
    "1. A stone is dropped from a height of 20 m. Taking g = 10 m/s², the time to reach the ground is",
    "(a) 1 s (b) 2 s (c) 3 s (d) 4 s",
    "2. Which of the following quantities is a vector?",
    "(a) speed",
    "(b) distance",
    "(c) displacement",
    "(d) time",
    "3. Calculate the distance covered in 4 s by a body starting from rest with acceleration 3 m/s².",
    "4",
  ],
  [
    "EIE Synthetic Module - Physics",
    "4. Prove that the area under a velocity-time graph gives the displacement.",
    "Answer Key",
    "1. (b) 2. (c) 3. 24",
    "5",
  ],
];

export const SYNTHETIC_SOURCE: SourceEntry = {
  code: "synthetic-physics-module",
  kind: "owner",
  material: "module",
  tier: "synthetic",
  title: "EIE Synthetic Module - Physics (test fixture)",
  publisher: "EIE (synthetic)",
  authors: [],
  edition: null,
  publication_year: null,
  isbn: null,
  language: "en",
  url: null,
  subjects: ["physics"],
  tracks: ["JEE_MAIN"],
  class_levels: [11],
  chapters: [],
  metadata_verified: true,
  licences: [],
  notes: "Test fixture",
};

export function sourceWith(overrides: Partial<SourceEntry>): SourceEntry {
  return { ...SYNTHETIC_SOURCE, ...overrides };
}
