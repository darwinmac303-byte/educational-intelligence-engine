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
  type ArchivedOfficial,
  type ThirdPartyCatalogueEntry,
  type OwnerSupplied,
  countBySourceClass,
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
  archived_official: [],
  third_party_catalogue: [],
  owner_supplied: [],
  ...o,
});
const arc = (o: Partial<ArchivedOfficial> = {}): ArchivedOfficial => ({
  id: "arc-test",
  exam: "JEE_ADV",
  authority: "IIT Roorkee",
  official_status: "archived_official_no_longer_served",
  document_type: "syllabus",
  title: "Syllabus",
  version_label: "only version",
  subjects: ["physics"],
  academic_year: null,
  exam_year: 2026,
  original_url: "https://jeeadv.ac.in/documents/x.pdf",
  live_status_on_retrieval: 404,
  archive_url: "https://web.archive.org/web/20251215085933id_/https://jeeadv.ac.in/documents/x.pdf",
  archive_capture: "2025-12-15T08:59:33Z",
  archive_digest_sha1_base32: "C3B4AV43L5K3YDK3A7G5VWR5SKQ3RRZJ",
  digest_matches_retrieved_bytes: true,
  complete_file: true,
  original_publication_date: null,
  original_publication_date_basis: "not stated in the document",
  original_server_last_modified: null,
  pdf_creation_date: null,
  pdf_modification_date: null,
  retrieved_on: "2026-12-05",
  bytes: 10,
  sha256: "c".repeat(64),
  stored_copy: null,
  version_status: "last_known",
  authenticity: "attributable_to_authority",
  authenticity_basis: ["archive digest matches the bytes"],
  licence: { status: "all_rights_reserved", basis: "Notice in the document. [LEGAL REVIEW]" },
  legal_review: true,
  knowledge_layer: "excluded",
  notes: null,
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
  source_class: "unverified_third_party",
  verification: null,
  licence: { status: "no_terms_found", basis: "None found. [LEGAL REVIEW]" },
  legal_review: true,
  knowledge_layer: "excluded",
  notes: null,
  ...o,
});
const check = (o: Partial<NonNullable<UnverifiedCopy["verification"]>> = {}) => ({
  against: ["cbse-test-doc"],
  scope: "answer_key" as const,
  compared_on: "2026-12-05",
  method: "question by question against the official key",
  items_compared: 3,
  items_agreeing: 3,
  differences: [],
  not_covered: "worked solutions and explanations",
  ...o,
});
const cat = (o: Partial<ThirdPartyCatalogueEntry> = {}): ThirdPartyCatalogueEntry => ({
  id: "cat-test",
  provider: "Example Coaching",
  provider_kind: "coaching_institute",
  exams: ["JEE_ADV"],
  url: "https://example.com/answer-key",
  materials: ["answer_keys", "solutions"],
  access: "free_direct_download",
  checked_on: "2026-12-05",
  copyright_notice: "All rights reserved",
  publication_date: null,
  copies: [],
  findings: ["direct PDF links on the page"],
  source_class: "unverified_third_party",
  licence: { status: "all_rights_reserved", basis: "Site footer. [LEGAL REVIEW]" },
  legal_review: true,
  knowledge_layer: "excluded",
  ...o,
});
const own = (o: Partial<OwnerSupplied> = {}): OwnerSupplied => ({
  id: "own-test",
  received_on: "2026-12-01",
  received_via: "owner upload in the project chat",
  file_ref: "uploads/hearth/x",
  description: "A syllabus PDF",
  bytes: 10,
  sha256: "a".repeat(64),
  identical_to: "cbse-test-doc",
  source_class: "owner_supplied_awaiting_review",
  review_status: "awaiting_review",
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

  it("keeps archived official copies distinct and attributable only on evidence", () => {
    expect(errors(reg([], { archived_official: [arc()] }))).toEqual([]);
    expect(
      errors(
        reg([], {
          archived_official: [
            arc({
              original_url: "https://example.com/documents/x.pdf",
              archive_url:
                "https://web.archive.org/web/20251215085933id_/https://example.com/documents/x.pdf",
            }),
          ],
        }),
      ),
    ).toEqual(["original_url host example.com is not an authority host"]);
    expect(
      errors(reg([], { archived_official: [arc({ live_status_on_retrieval: 200 })] })),
    ).toEqual(["the authority still serves this URL: register the live file under documents"]);
    expect(
      errors(reg([], { archived_official: [arc({ digest_matches_retrieved_bytes: false })] })),
    ).toEqual(["attribution needs the archive digest to match the retrieved bytes"]);
    expect(
      errors(reg([], { archived_official: [arc({ archive_capture: "2025-12-16T08:59:33Z" })] })),
    ).toEqual(["archive_capture does not match the archive_url timestamp"]);
    expect(
      errors(
        reg([], {
          archived_official: [
            arc({ complete_file: false, authenticity: "unverified", stored_copy: "EIEARC__x.pdf" }),
          ],
        }),
      ),
    ).toEqual(["an incomplete capture is not stored"]);
  });

  it("calls a third-party copy verified only when every compared item agrees", () => {
    const v = (o: Partial<UnverifiedCopy>) =>
      errors(reg([doc()], { unverified_copies: [copy(o)] }));
    expect(v({ source_class: "verified_third_party", verification: check() })).toEqual([]);
    expect(v({ source_class: "verified_third_party" })).toEqual([
      "verified_third_party needs a recorded verification",
    ]);
    expect(
      v({
        source_class: "verified_third_party",
        verification: check({
          items_agreeing: 2,
          differences: [{ item: "Q2", third_party: "A", official: "B", note: null }],
        }),
      }),
    ).toEqual(["verified_third_party needs every compared item to agree"]);
    expect(
      v({
        verification: check({
          items_agreeing: 2,
          differences: [{ item: "Q2", third_party: "A", official: "B", note: null }],
        }),
      }),
    ).toEqual([]);
    expect(v({ verification: check({ items_agreeing: 2 }) })).toEqual([
      "items_agreeing plus recorded differences must equal items_compared",
    ]);
    expect(v({ verification: check({ against: ["tp-other"] }) })).toEqual([
      "verification against tp-other, which is not an official document here",
    ]);
    expect(
      v({
        source_class: "verified_third_party",
        verification: check(),
        assessment: "unconfirmed",
      }),
    ).toEqual(["verified_third_party needs a consistent_with_cross_check assessment"]);
  });

  it("never retrieves from a gated source and keeps the catalogue unverified", () => {
    expect(errors(reg([], { third_party_catalogue: [cat()] }))).toEqual([]);
    expect(errors(reg([], { third_party_catalogue: [cat({ copies: ["tp-missing"] })] }))).toEqual([
      "unknown copy tp-missing: hashed files go in unverified_copies",
    ]);
    expect(
      errors(
        reg([], {
          unverified_copies: [copy()],
          third_party_catalogue: [cat({ access: "login_otp_required", copies: ["tp-test-copy"] })],
        }),
      ),
    ).toEqual([
      "nothing behind a form, login or paywall is retrieved: a gated source has no copies",
    ]);
    expect(
      errors(reg([], { third_party_catalogue: [cat({ url: "https://neet.nta.nic.in/x" })] })),
    ).toEqual(["neet.nta.nic.in is an examining-authority host: register it under documents"]);
    expect(() =>
      examSourceRegistrySchema.parse(
        reg([], {
          third_party_catalogue: [
            { ...cat(), source_class: "verified_third_party" as "unverified_third_party" },
          ],
        }),
      ),
    ).toThrow();
  });

  it("keeps owner uploads awaiting review even when they equal an official file", () => {
    expect(errors(reg([doc()], { owner_supplied: [own()] }))).toEqual([]);
    expect(errors(reg([doc()], { owner_supplied: [own({ identical_to: null })] }))).toEqual([
      "bytes equal official document cbse-test-doc: set identical_to",
    ]);
    expect(errors(reg([doc()], { owner_supplied: [own({ sha256: "f".repeat(64) })] }))).toEqual([
      "identical_to names a document whose bytes differ",
    ]);
    expect(() =>
      examSourceRegistrySchema.parse(
        reg([doc()], { owner_supplied: [{ ...own(), review_status: "approved" as never }] }),
      ),
    ).toThrow();
    expect(() =>
      examSourceRegistrySchema.parse(
        reg([doc()], { owner_supplied: [{ ...own(), knowledge_layer: "included" as never }] }),
      ),
    ).toThrow();
    const counts = countBySourceClass(
      reg([doc()], {
        owner_supplied: [own()],
        unverified_copies: [copy({ source_class: "verified_third_party", verification: check() })],
        third_party_catalogue: [cat()],
      }),
    );
    expect(counts).toEqual({
      official: 1,
      verified_third_party: 1,
      unverified_third_party: 1,
      owner_supplied_awaiting_review: 1,
    });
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
    expect(
      r.archived_official.every((a) => a.knowledge_layer === "excluded" && a.legal_review),
    ).toBe(true);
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
    expect(r.owner_supplied.length).toBeGreaterThanOrEqual(7);
    expect(r.owner_supplied.every((o) => o.review_status === "awaiting_review")).toBe(true);
  });

  it("calls a third-party copy verified only with a full, agreeing comparison", () => {
    for (const u of r.unverified_copies.filter((x) => x.source_class === "verified_third_party")) {
      expect(u.verification, u.id).not.toBeNull();
      expect(u.verification?.differences, u.id).toEqual([]);
    }
    expect(r.third_party_catalogue.every((c) => c.knowledge_layer === "excluded")).toBe(true);
  });
});
