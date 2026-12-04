import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  checkExamSourceRegistry,
  examSourceRegistrySchema,
  parseExamSourceRegistry,
  type ExamDocument,
  type ExamSourceRegistry,
  type UnverifiedCopy,
} from "./examSources";

const doc = (o: Partial<ExamDocument> = {}): ExamDocument => ({
  id: "cbse-test-doc",
  exam: "CBSE",
  authority: "CBSE",
  official: true,
  document_type: "syllabus",
  title: "Test syllabus",
  subjects: ["physics"],
  classes: [11],
  academic_year: "2026-27",
  exam_year: 2027,
  source_url: "https://cbseacademic.nic.in/x.pdf",
  source_page: null,
  retrieved_on: "2026-12-04",
  retrieval: "hashed",
  http_status: 200,
  format: "pdf",
  bytes: 10,
  sha256: "a".repeat(64),
  server_last_modified: null,
  pdf_creation_date: null,
  pdf_modification_date: null,
  stored_copy: null,
  version_status: "current",
  licence: { status: "no_terms_found", basis: "No reuse terms published. [LEGAL REVIEW]" },
  legal_review: true,
  knowledge_layer: "excluded",
  notes: null,
  ...o,
});
const reg = (
  documents: ExamDocument[],
  o: Partial<ExamSourceRegistry> = {},
): ExamSourceRegistry => ({
  registry_version: 1,
  retrieved_on: "2026-12-04",
  method: "hashed in a browser session",
  quarantine: "outside the repository",
  documents,
  gaps: [],
  discrepancies: [],
  third_party: [],
  unverified_copies: [],
  ...o,
});
const copy = (o: Partial<UnverifiedCopy> = {}): UnverifiedCopy => ({
  id: "tp-test-copy",
  exam: "JEE_ADV",
  claims_to_be: "A syllabus",
  claimed_authority: null,
  url: "https://example.com/x.pdf",
  found_via: "web search",
  publisher: "Example",
  publisher_kind: "coaching_or_news_site",
  official: false,
  retrieved_on: "2026-12-04",
  retrieval: "hashed",
  http_status: 200,
  bytes: 10,
  sha256: "b".repeat(64),
  server_last_modified: null,
  pdf_metadata: null,
  stored_copy: null,
  relation: "extract_of_official",
  cross_checks: ["compared word by word with another copy"],
  assessment: "consistent_with_cross_check",
  licence: { status: "no_terms_found", basis: "None found. [LEGAL REVIEW]" },
  legal_review: true,
  knowledge_layer: "excluded",
  notes: null,
  ...o,
});
const errors = (r: ExamSourceRegistry) => checkExamSourceRegistry(r).map((i) => i.message);

describe("examination source registry rules", () => {
  it("accepts a well-formed official document", () => {
    expect(errors(reg([doc()]))).toEqual([]);
  });

  it("refuses a document placed in the Knowledge Layer", () => {
    expect(() =>
      examSourceRegistrySchema.parse(reg([{ ...doc(), knowledge_layer: "approved" } as never])),
    ).toThrow();
  });

  it("has no licence status that expresses permission", () => {
    expect(() =>
      examSourceRegistrySchema.parse(
        reg([doc({ licence: { status: "cleared" as never, basis: "owner said ok somewhere" } })]),
      ),
    ).toThrow();
  });

  it("only lets examining-authority hosts be marked official", () => {
    expect(
      errors(reg([doc({ source_url: "https://www.example-coaching.com/jee.pdf" })])),
    ).toContain("official: true but www.example-coaching.com is not an examining-authority host");
  });

  it("requires legal review on official documents", () => {
    expect(errors(reg([doc({ legal_review: false })]))).toContain(
      "official documents must carry legal_review: true",
    );
  });

  it("requires a hash for obtained documents and none for unavailable ones", () => {
    expect(errors(reg([doc({ sha256: null })]))).toContain(
      "hashed documents need sha256 and bytes",
    );
    expect(errors(reg([doc({ retrieval: "unavailable", http_status: 404 })]))).toEqual(
      expect.arrayContaining([
        "an unavailable document cannot have a hash or stored copy",
        "an unavailable document cannot be current",
      ]),
    );
  });

  it("catches the same file registered twice and dangling discrepancy references", () => {
    const r = reg([doc(), doc({ id: "cbse-test-doc-2" })], {
      discrepancies: [
        {
          id: "disc-x",
          exams: ["CBSE"],
          summary: "two files disagree here",
          documents: ["nope"],
          status: "open",
          recommended_action: "check",
        },
      ],
    });
    expect(errors(r)).toEqual(
      expect.arrayContaining([
        "same SHA-256 as cbse-test-doc: one file registered twice",
        "unknown document nope",
      ]),
    );
  });

  it("keeps unverified third-party copies apart from official documents", () => {
    expect(() =>
      examSourceRegistrySchema.parse(
        reg([], { unverified_copies: [{ ...copy(), official: true as false }] }),
      ),
    ).toThrow();
    expect(() =>
      examSourceRegistrySchema.parse(
        reg([], { unverified_copies: [{ ...copy(), knowledge_layer: "included" as "excluded" }] }),
      ),
    ).toThrow();
    expect(
      errors(reg([], { unverified_copies: [copy({ url: "https://jeeadv.ac.in/x.pdf" })] })),
    ).toEqual(["jeeadv.ac.in is an examining-authority host: register it under documents"]);
    expect(errors(reg([doc()], { unverified_copies: [copy({ sha256: "a".repeat(64) })] }))).toEqual(
      ["same SHA-256 as cbse-test-doc: one file registered twice"],
    );
  });

  it("does not let a prediction or an unchecked copy pass as consistent", () => {
    expect(
      errors(
        reg([], {
          unverified_copies: [copy({ relation: "prediction", assessment: "unconfirmed" })],
        }),
      ),
    ).toEqual(["a prediction written before the official release is unreliable by definition"]);
    expect(errors(reg([], { unverified_copies: [copy({ cross_checks: [] })] }))).toEqual([
      "a consistent assessment needs at least one recorded cross-check",
    ]);
    expect(
      errors(reg([], { unverified_copies: [copy({ retrieval: "unavailable", bytes: null })] })),
    ).toEqual(["an unavailable copy cannot have a hash or stored copy"]);
  });

  it("keeps stored copies out of the repository", () => {
    expect(() =>
      examSourceRegistrySchema.parse(reg([doc({ stored_copy: "content/official/x.pdf" })])),
    ).toThrow();
  });
});

describe("content/registry/exam_sources.yaml", () => {
  const r = parseExamSourceRegistry(
    parse(readFileSync("content/registry/exam_sources.yaml", "utf8")),
  );

  it("passes every cross-field check", () => {
    expect(checkExamSourceRegistry(r)).toEqual([]);
  });

  it("keeps every document out of the Knowledge Layer and flagged for legal review", () => {
    expect(r.documents.every((d) => d.knowledge_layer === "excluded")).toBe(true);
    expect(r.documents.filter((d) => d.official).every((d) => d.legal_review)).toBe(true);
    expect(r.unverified_copies.every((u) => !u.official && u.knowledge_layer === "excluded")).toBe(
      true,
    );
  });

  it("records the official files the owner uploaded on 2026-12-01 with the same hashes", () => {
    const byPrefix = (p: string) => r.documents.find((d) => d.sha256?.startsWith(p));
    for (const p of [
      "9e32271cf5a8",
      "5610f09d357d",
      "5bf4105d4076",
      "3a5767515b41",
      "823ec5afaf30",
      "c2532df2a228",
      "8b16375b6143",
    ])
      expect(byPrefix(p), p).toBeDefined();
  });
});
