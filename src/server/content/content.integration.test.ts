import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSignedInUser,
  deleteUser,
  grantRole,
  integrationEnabled,
  type TestUser,
} from "@/test/local-supabase";
import { loadManifest, syncRegistry } from "./load-service";
import { buildManifest } from "./pipeline";
import type { Registry, SourceEntry } from "./registry";
import { SYNTHETIC_PAGES, sourceWith } from "./testing/fixtures";

const tag = randomUUID().slice(0, 8);
const raw = {
  pages: SYNTHETIC_PAGES.map((lines, i) => ({
    page: i + 1,
    text: `${lines.join("\n")}\nrun ${tag}`,
    method: "plain_text" as const,
  })),
  tools: [],
  needsOcr: [],
};
const doc = (sha: string) => ({
  fileName: "synthetic.txt",
  sha256: sha,
  sizeBytes: 100,
  mimeType: "text/plain" as const,
  pages: 3,
});

const open: SourceEntry = sourceWith({
  code: `it-open-${tag}`,
  kind: "textbook",
  tier: "open",
  licences: [
    {
      code: `it-open-l-${tag}`,
      basis: "open_licence",
      status: "active",
      licence_name: "CC BY 4.0",
      licence_url: "https://creativecommons.org/licenses/by/4.0/",
      licensor: "Synthetic Press",
      permitted_uses: ["store", "display", "derive_questions", "model_evaluation"],
      conditions: [],
      attribution: "Synthetic Press, CC BY 4.0",
      territory: "worldwide",
      decided_by: "integration test",
      decided_on: "2026-12-02",
    },
  ],
});
const unlicensed: SourceEntry = sourceWith({
  code: `it-unlicensed-${tag}`,
  kind: "textbook",
  tier: "licensed",
  licences: [],
});
const registry: Registry = { registry_version: 1, sources: [open, unlicensed] };

describe.skipIf(!integrationEnabled)("knowledge sources against local Supabase", () => {
  let rights: TestUser;
  let admin: TestUser;
  let student: TestUser;

  beforeAll(async () => {
    rights = await createSignedInUser("Rights Manager");
    admin = await createSignedInUser("Content Admin");
    student = await createSignedInUser("Student");
    await grantRole(rights.id, "rights_manager");
    await grantRole(admin.id, "content_admin");
  });

  afterAll(async () => {
    await deleteUser(rights.id);
    await deleteUser(admin.id);
    await deleteUser(student.id);
  });

  it("only a rights manager can record sources with a tier and licences", async () => {
    const denied = await syncRegistry(admin.client, registry);
    expect(denied.ok).toBe(false);
    const r = await syncRegistry(rights.client, registry);
    expect(r).toMatchObject({ ok: true, value: { sourcesAdded: 2, licencesAdded: 1 } });
    const again = await syncRegistry(rights.client, registry);
    expect(again).toMatchObject({ ok: true, value: { sourcesAdded: 0, licencesAdded: 0 } });
  });

  it("loads a document from a licensed source and refuses an unlicensed one", async () => {
    const m = buildManifest(open, doc(randomUUID().replace(/-/g, "").padEnd(64, "0")), raw, {
      onDate: "2026-12-02",
    });
    const loaded = await loadManifest(admin.client, m, `store/${open.code}.txt`);
    expect(loaded).toMatchObject({ ok: true, value: { segments: m.segments.length } });

    // Built offline as if it were licensed; the database still refuses it.
    const smuggled = buildManifest(
      { ...unlicensed, tier: "synthetic" },
      doc(randomUUID().replace(/-/g, "").padEnd(64, "1")),
      raw,
    );
    const refused = await loadManifest(
      admin.client,
      { ...smuggled, source: { ...smuggled.source, code: unlicensed.code } },
      "store/x.txt",
    );
    expect(refused).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("serves segments only for permitted uses, and never to students", async () => {
    const { data: evalRows } = await admin.client.rpc("segments_for_use", {
      u: "model_evaluation",
      max_rows: 10000,
      via_external_ai: false,
    });
    expect((evalRows ?? []).some((r) => r.source_code === open.code)).toBe(true);
    // Through a hosted model the licence must also grant third_party_ai_processing.
    const { data: hostedRows } = await admin.client.rpc("segments_for_use", {
      u: "model_evaluation",
      max_rows: 10000,
    });
    expect((hostedRows ?? []).some((r) => r.source_code === open.code)).toBe(false);
    const { data: trainRows } = await admin.client.rpc("segments_for_use", {
      u: "ai_training",
      max_rows: 10000,
    });
    expect((trainRows ?? []).some((r) => r.source_code === open.code)).toBe(false);
    const { data: studentRows } = await student.client.rpc("segments_for_use", {
      u: "model_evaluation",
      max_rows: 10000,
    });
    expect(studentRows ?? []).toEqual([]);
    const { data: segs } = await student.client.from("source_segments").select("id").limit(1);
    expect(segs ?? []).toEqual([]);
  });
});
