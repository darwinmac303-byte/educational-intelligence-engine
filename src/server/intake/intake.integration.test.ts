import { randomUUID } from "node:crypto";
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
  getMaterialUpload,
  listMaterialUploads,
  materialDownloadUrl,
  uploadMaterial,
} from "./index";

// PF-4 through the service and the real storage API (local stack only).
describe.skipIf(!integrationEnabled)("material intake against local Supabase", () => {
  let content: TestUser;
  let student: TestUser;
  beforeAll(async () => {
    content = await createSignedInUser("PF4 Content");
    student = await createSignedInUser("PF4 Student");
    await grantRole(content.id, "content_admin");
  });
  afterAll(async () => {
    for (const u of [content, student]) await deleteUser(u.id);
  });

  const meta = {
    provenance: "official",
    claimedSource: "Synthetic test document",
    publicationDate: "",
    claimedLicence: "",
  };
  const pdf = () =>
    new File([`%PDF-1.4\n% synthetic ${randomUUID()}\n`], "../../synthetic.pdf", {
      type: "application/pdf",
    });

  it("refuses students and disguised files", async () => {
    const refused = await uploadMaterial(student.client, pdf(), meta);
    expect(refused.ok ? "ok" : refused.error.code).toBe("forbidden");
    const exe = new File([new Uint8Array([0x4d, 0x5a, 0x00, 0x00])], "x.pdf");
    const disguised = await uploadMaterial(content.client, exe, meta);
    expect(disguised.ok ? "ok" : disguised.error.message).toContain("Only PDF");
  });

  it("stores, deduplicates by hash, classifies and links privately", async () => {
    const file = pdf();
    const first = await uploadMaterial(content.client, file, meta);
    if (!first.ok) throw new Error(first.error.message);
    expect(first.value.duplicate).toBe(false);
    const again = await uploadMaterial(content.client, file, meta);
    expect(again.ok && again.value).toEqual({ id: first.value.id, duplicate: true });

    const detail = await getMaterialUpload(content.client, first.value.id);
    if (!detail.ok) throw new Error(detail.error.message);
    expect(detail.value.original_filename).toBe("synthetic.pdf");
    expect(detail.value.intake_status).toBe("uploaded");

    const version = await classifyMaterialUpload(content.client, first.value.id, {
      provenance: "official",
      curriculumKind: "ncert_material",
      materialType: "textbook",
      trackCodes: ["CBSE"],
      classLevels: ["8"],
      subjectCodes: [],
      verificationEvidence: "",
      notes: "synthetic",
    });
    expect(version.ok && version.value).toBe(2);
    const list = await listMaterialUploads(content.client);
    const row = list.ok ? list.value.find((u) => u.id === first.value.id) : undefined;
    expect(row?.intake_status).toBe("awaiting_rights");
    expect(row?.classification?.curriculum_kind).toBe("ncert_material");

    const url = await materialDownloadUrl(content.client, first.value.id);
    if (!url.ok) throw new Error(url.error.message);
    expect(new URL(url.value).pathname).toContain("/storage/v1/object/sign/intake/");
    const res = await fetch(url.value);
    expect(res.status).toBe(200);
    expect((await res.text()).startsWith("%PDF-")).toBe(true);

    const peek = await student.client.storage.from("intake").list();
    expect(peek.data ?? []).toEqual([]);
  });
});
