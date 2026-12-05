import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import {
  classifyMaterialUpload,
  closeMaterialUpload,
  extractMaterialUpload,
  finishUpload,
  getMaterialUpload,
  listIntakeSources,
  listMaterialSegments,
  listMaterialUploads,
  materialDownloadUrl,
  recordMaterialRights,
  reviewMaterialUpload,
  startUpload,
} from "./index";

// PF-4 through the service and the real local Storage API: the same three
// steps the browser takes (start, PUT to the signed URL, finish).
describe.skipIf(!integrationEnabled)("material intake against local Supabase", () => {
  let content: TestUser;
  let contributor: TestUser;
  let reviewer: TestUser;
  let student: TestUser;
  let rights: TestUser;
  let reviewer2: TestUser;
  beforeAll(async () => {
    reviewer2 = await createSignedInUser("PF4 Reviewer 2");
    await grantRole(reviewer2.id, "senior_reviewer");
    rights = await createSignedInUser("PF4 Rights");
    await grantRole(rights.id, "rights_manager");
    content = await createSignedInUser("PF4 Content");
    contributor = await createSignedInUser("PF4 Contributor");
    reviewer = await createSignedInUser("PF4 Reviewer");
    student = await createSignedInUser("PF4 Student");
    await grantRole(content.id, "content_admin");
    await grantRole(contributor.id, "contributor");
    await grantRole(reviewer.id, "reviewer");
  });
  afterAll(async () => {
    for (const u of [content, contributor, reviewer, student, rights, reviewer2])
      await deleteUser(u.id);
  });

  const meta = {
    provenance: "official",
    claimedSource: "Synthetic test document",
    publicationDate: "",
    claimedLicence: "",
  };
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  const pdfBytes = () => new TextEncoder().encode(`%PDF-1.4\n% synthetic ${randomUUID()}\n`);

  async function upload(
    user: TestUser,
    bytes: Uint8Array,
    name = "../../synthetic.pdf",
    claimed = sha(bytes),
    contentType = "application/pdf",
  ) {
    const client = user.client;
    const start = await startUpload(client, claimed, bytes.byteLength);
    if (!start.ok || start.value.kind === "duplicate") return start;
    const put = await fetch(start.value.signedUrl, {
      method: "PUT",
      headers: { "content-type": contentType },
      body: Buffer.from(bytes),
    });
    expect(put.status).toBe(200);
    return finishUpload(client, start.value.path, name, meta);
  }

  it("refuses students, disguised files and a lying hash", async () => {
    const refused = await startUpload(student.client, "a".repeat(64), 10);
    expect(refused.ok ? "ok" : refused.error.code).toBe("forbidden");
    const exe = new Uint8Array([0x4d, 0x5a, 0x00, 0x00, ...new TextEncoder().encode(randomUUID())]);
    const disguised = await upload(content, exe, "x.pdf");
    expect(disguised.ok ? "ok" : disguised.error.message).toContain("Only PDF");
    const bytes = pdfBytes();
    const lying = await upload(content, bytes, "x.pdf", "b".repeat(64));
    expect(lying.ok ? "ok" : lying.error.code).toBe("invalid_input");
  });

  it("stores, deduplicates by hash, classifies, links privately and lets a reviewer reject", async () => {
    const bytes = pdfBytes();
    const first = await upload(content, bytes);
    if (!first.ok || !("id" in first.value)) throw new Error("upload failed");
    const id = first.value.id;
    const again = await startUpload(content.client, sha(bytes), bytes.byteLength);
    expect(again.ok && again.value).toEqual({ kind: "duplicate", id });

    const detail = await getMaterialUpload(content.client, id);
    if (!detail.ok) throw new Error(detail.error.message);
    expect(detail.value.original_filename).toBe("synthetic.pdf");
    expect(detail.value.mime_type).toBe("application/pdf");
    expect(detail.value.intake_status).toBe("uploaded");

    const selfVerify = await classifyMaterialUpload(content.client, id, {
      provenance: "third_party_verified",
      curriculumKind: "coaching_material",
      materialType: "solutions",
      trackCodes: [],
      classLevels: [],
      subjectCodes: [],
      verificationEvidence: "Compared every item with the official key; all forty agree.",
      verifiedAgainst: "EIESRC__test",
      notes: "",
    });
    expect(selfVerify.ok ? "ok" : selfVerify.error.message).toContain("other than the uploader");

    const version = await classifyMaterialUpload(content.client, id, {
      provenance: "official",
      curriculumKind: "ncert_material",
      materialType: "textbook",
      trackCodes: ["CBSE"],
      classLevels: ["8"],
      subjectCodes: [],
      verificationEvidence: "",
      verifiedAgainst: "",
      notes: "synthetic",
    });
    expect(version.ok && version.value).toBe(2);
    const list = await listMaterialUploads(reviewer.client);
    const row = list.ok ? list.value.find((u) => u.id === id) : undefined;
    expect(row?.intake_status).toBe("awaiting_rights");
    expect(row?.classification?.curriculum_kind).toBe("ncert_material");

    const url = await materialDownloadUrl(content.client, id);
    if (!url.ok) throw new Error(url.error.message);
    const res = await fetch(url.value);
    expect(res.status).toBe(200);
    expect((await res.text()).startsWith("%PDF-")).toBe(true);

    const peek = await student.client.storage.from("intake").list();
    expect(peek.error === null && (peek.data ?? []).length === 0).toBe(true);

    const notMine = await closeMaterialUpload(contributor.client, id, {
      status: "withdrawn",
      reason: "trying to close someone else's",
    });
    expect(notMine.ok ? "ok" : notMine.error.code).toBe("forbidden");
    const rejected = await closeMaterialUpload(reviewer.client, id, {
      status: "rejected",
      reason: "synthetic test rejection",
    });
    expect(rejected.ok).toBe(true);

    // A closed record does not block a corrected re-upload of the same bytes.
    const reupload = await startUpload(content.client, sha(bytes), bytes.byteLength);
    expect(reupload.ok && reupload.value.kind).toBe("upload");
  });

  function idOf(r: Awaited<ReturnType<typeof upload>>): string {
    if (!r.ok) throw new Error(r.error.message);
    if (!("id" in r.value)) throw new Error("expected a new upload");
    return r.value.id;
  }

  const classification = {
    provenance: "owner_supplied_pending",
    curriculumKind: "iit_foundation",
    materialType: "notes",
    trackCodes: [],
    classLevels: ["8"],
    subjectCodes: [],
    verificationEvidence: "",
    verifiedAgainst: "",
    notes: "",
  };

  it("records rights only against a licence that permits storing, then extracts once", async () => {
    // A synthetic source and licence, recorded by the rights manager.
    const code = `pf4-${randomUUID().slice(0, 8)}`;
    const src = await rights.client
      .from("sources")
      .insert({
        code,
        kind: "textbook",
        title: "Synthetic notes",
        publisher: "Synthetic",
        tier: "open",
      })
      .select("id")
      .single();
    if (src.error) throw new Error(src.error.message);
    const bare = await rights.client
      .from("sources")
      .insert({
        code: `${code}-x`,
        kind: "textbook",
        title: "No licence",
        publisher: "Synthetic",
        tier: "restricted",
      })
      .select("id")
      .single();
    if (bare.error) throw new Error(bare.error.message);
    const lic = await rights.client.from("licences").insert({
      code: `${code}-l`,
      source_id: src.data.id,
      basis: "open_licence",
      status: "active",
      licence_name: "CC BY 4.0",
      licence_url: "https://creativecommons.org/licenses/by/4.0/",
      licensor: "Synthetic",
      permitted_uses: ["store"],
      decided_on: new Date().toISOString().slice(0, 10),
    });
    if (lic.error) throw new Error(lic.error.message);

    const text = new TextEncoder().encode(
      `Chapter 1 Motion\n\nSynthetic paragraph ${randomUUID()} about speed and distance.\n`,
    );
    const id = idOf(await upload(contributor, text, "notes.txt", sha(text), "text/plain"));
    expect((await classifyMaterialUpload(content.client, id, classification)).ok).toBe(true);

    const notRights = await recordMaterialRights(content.client, id, src.data.id);
    expect(notRights.ok ? "ok" : notRights.error.code).toBe("forbidden");
    const sources = await listIntakeSources(rights.client);
    expect(sources.ok && sources.value.find((s) => s.id === bare.data.id)?.permits_store).toBe(
      false,
    );
    const unlicensed = await recordMaterialRights(rights.client, id, bare.data.id);
    expect(unlicensed.ok ? "ok" : unlicensed.error.message).toContain("stays awaiting rights");
    expect((await recordMaterialRights(rights.client, id, src.data.id)).ok).toBe(true);

    const byContributor = await extractMaterialUpload(contributor.client, id);
    expect(byContributor.ok ? "ok" : byContributor.error.code).toBe("forbidden");
    const byRights = await extractMaterialUpload(rights.client, id);
    expect(byRights.ok ? "ok" : byRights.error.code).toBe("forbidden");
    const run = await extractMaterialUpload(content.client, id);
    if (!run.ok) throw new Error(run.error.message);
    expect(run.value.status).toBe("extracted");
    expect(run.value.segments).toBeGreaterThan(0);
    const detail = await getMaterialUpload(content.client, id);
    expect(detail.ok && detail.value.intake_status).toBe("extracted");
    expect(detail.ok && detail.value.runs[0]?.extractor.name).toBe("eie-content-extract");
    const segs = await listMaterialSegments(reviewer.client, id);
    expect(segs.ok && segs.value.some((s) => s.content.includes("Synthetic paragraph"))).toBe(true);
    const again = await extractMaterialUpload(content.client, id);
    expect(again.ok ? "ok" : again.error.code).toBe("invalid_input");

    // Two independent approvals of the exact version mark it reviewed.
    const extracted = await getMaterialUpload(reviewer.client, id);
    if (!extracted.ok) throw new Error(extracted.error.message);
    const versionHash = extracted.value.review.version_hash ?? "";
    expect(versionHash).toMatch(/^[0-9a-f]{64}$/);
    const stale = await reviewMaterialUpload(reviewer.client, id, {
      versionHash: "0".repeat(64),
      decision: "approve",
      notes: "Checked against the stored file.",
    });
    expect(stale.ok ? "ok" : stale.error.code).toBe("invalid_input");
    const byContent = await reviewMaterialUpload(content.client, id, {
      versionHash,
      decision: "approve",
      notes: "Checked against the stored file.",
    });
    expect(byContent.ok ? "ok" : byContent.error.code).toBe("forbidden");
    const first = await reviewMaterialUpload(reviewer.client, id, {
      versionHash,
      decision: "approve",
      notes: "Checked every segment against the stored file.",
    });
    expect(first.ok && first.value).toEqual({ status: "in_review", approvals: 1 });
    const twice = await reviewMaterialUpload(reviewer.client, id, {
      versionHash,
      decision: "approve",
      notes: "Approving a second time.",
    });
    expect(twice.ok ? "ok" : twice.error.message).toContain("already recorded");
    const second = await reviewMaterialUpload(reviewer2.client, id, {
      versionHash,
      decision: "approve",
      notes: "Read the segments against the stored file.",
    });
    expect(second.ok && second.value).toEqual({ status: "reviewed", approvals: 2 });

    // A file the tools cannot read is recorded as a failed run and can be retried.
    const junk = pdfBytes();
    const junkId = idOf(await upload(contributor, junk, "broken.pdf"));
    expect((await classifyMaterialUpload(content.client, junkId, classification)).ok).toBe(true);
    expect((await recordMaterialRights(rights.client, junkId, src.data.id)).ok).toBe(true);
    const failed = await extractMaterialUpload(content.client, junkId);
    expect(failed.ok && failed.value.status).not.toBe("extracted");
    const after = await getMaterialUpload(content.client, junkId);
    expect(after.ok && after.value.intake_status).toBe("rights_recorded");
    expect(after.ok && after.value.runs).toHaveLength(1);

    // A text file with no text is a failed run, not "needs OCR".
    const blank = new TextEncoder().encode(
      `   \n\n  ${" ".repeat(Math.floor(Math.random() * 50))}\n`,
    );
    const blankId = idOf(await upload(contributor, blank, "blank.txt", sha(blank), "text/plain"));
    expect((await classifyMaterialUpload(content.client, blankId, classification)).ok).toBe(true);
    expect((await recordMaterialRights(rights.client, blankId, src.data.id)).ok).toBe(true);
    const none = await extractMaterialUpload(content.client, blankId);
    expect(none.ok && none.value.status).toBe("failed");
    const blankDetail = await getMaterialUpload(content.client, blankId);
    expect(blankDetail.ok && blankDetail.value.runs[0]?.error).toContain("No text");
    // Withdrawn, so the same whitespace bytes can be uploaded on a later run.
    const withdrawn = await closeMaterialUpload(content.client, blankId, {
      status: "withdrawn",
      reason: "synthetic test cleanup",
    });
    expect(withdrawn.ok).toBe(true);
  });
});
