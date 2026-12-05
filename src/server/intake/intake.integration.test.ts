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
  finishUpload,
  getMaterialUpload,
  listMaterialUploads,
  materialDownloadUrl,
  startUpload,
} from "./index";

// PF-4 through the service and the real local Storage API: the same three
// steps the browser takes (start, PUT to the signed URL, finish).
describe.skipIf(!integrationEnabled)("material intake against local Supabase", () => {
  let content: TestUser;
  let contributor: TestUser;
  let reviewer: TestUser;
  let student: TestUser;
  beforeAll(async () => {
    content = await createSignedInUser("PF4 Content");
    contributor = await createSignedInUser("PF4 Contributor");
    reviewer = await createSignedInUser("PF4 Reviewer");
    student = await createSignedInUser("PF4 Student");
    await grantRole(content.id, "content_admin");
    await grantRole(contributor.id, "contributor");
    await grantRole(reviewer.id, "reviewer");
  });
  afterAll(async () => {
    for (const u of [content, contributor, reviewer, student]) await deleteUser(u.id);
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
  ) {
    const client = user.client;
    const start = await startUpload(client, claimed, bytes.byteLength);
    if (!start.ok || start.value.kind === "duplicate") return start;
    const put = await fetch(start.value.signedUrl, {
      method: "PUT",
      headers: { "content-type": "application/pdf" },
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
});
