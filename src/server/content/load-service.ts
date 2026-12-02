import "server-only";
import type { Json } from "@/lib/database.types";
import { err, ok, type Result } from "@/lib/result";
import { log } from "@/server/log";
import type { UserClient } from "@/server/supabase/types";
import type { Manifest } from "./pipeline.ts";
import type { Registry } from "./registry.ts";

/**
 * Database side of the knowledge infrastructure. Runs as the signed-in user,
 * so RLS and the rights triggers apply: a rights manager records sources and
 * licences, a content admin loads documents, and the database refuses a
 * document whose source does not permit storage, whatever the manifest says.
 */

export type SyncReport = {
  readonly sourcesAdded: number;
  readonly licencesAdded: number;
  readonly licenceStatusChanges: number;
  readonly unchanged: number;
};

/**
 * Brings public.sources and public.licences in line with the registry file.
 * Adds missing sources and licences; for existing licences only a status
 * change is applied (terms are immutable in the database: a change of terms
 * must be a new licence code in the registry).
 */
export async function syncRegistry(
  client: UserClient,
  registry: Registry,
): Promise<Result<SyncReport>> {
  let sourcesAdded = 0;
  let licencesAdded = 0;
  let licenceStatusChanges = 0;
  let unchanged = 0;
  for (const s of registry.sources) {
    const { data: existing, error: selErr } = await client
      .from("sources")
      .select("id, tier")
      .eq("code", s.code)
      .maybeSingle();
    if (selErr) return dbError("content.sync_select_failed", selErr.code);
    let sourceId = existing?.id;
    if (!existing) {
      const { data, error } = await client
        .from("sources")
        .insert({
          code: s.code,
          kind: s.kind,
          title: s.title,
          publisher: s.publisher,
          url: s.url ?? null,
          tier: s.tier,
          material: s.material,
          authors: s.authors,
          edition: s.edition ?? null,
          publication_year: s.publication_year ?? null,
          isbn: s.isbn ? s.isbn.replace(/[\s-]/g, "") : null,
          language: s.language,
          subject_codes: s.subjects,
          track_codes: s.tracks,
          notes: s.notes ?? null,
        })
        .select("id")
        .single();
      if (error) return dbError("content.sync_source_failed", error.code);
      sourceId = data.id;
      sourcesAdded++;
    } else if (existing.tier !== s.tier) {
      const { error } = await client.from("sources").update({ tier: s.tier }).eq("id", existing.id);
      if (error) return dbError("content.sync_tier_failed", error.code);
    }
    for (const l of s.licences) {
      const { data: have, error: lErr } = await client
        .from("licences")
        .select("id, status")
        .eq("code", l.code)
        .maybeSingle();
      if (lErr) return dbError("content.sync_licence_select_failed", lErr.code);
      if (!have) {
        const { error } = await client.from("licences").insert({
          code: l.code,
          source_id: sourceId!,
          basis: l.basis,
          status: l.status,
          licence_name: l.licence_name,
          licence_url: l.licence_url ?? null,
          licensor: l.licensor,
          permitted_uses: l.permitted_uses,
          conditions: l.conditions,
          attribution: l.attribution ?? null,
          territory: l.territory,
          starts_on: l.starts_on ?? null,
          expires_on: l.expires_on ?? null,
          evidence_path: l.evidence_path ?? null,
          evidence_sha256: l.evidence_sha256 ?? null,
          decided_on: l.decided_on ?? null,
          ai_decision_ref: l.ai_decision_ref ?? null,
          notes: l.notes ?? null,
        });
        if (error) return dbError("content.sync_licence_failed", error.code);
        licencesAdded++;
      } else if (have.status !== l.status) {
        const { error } = await client
          .from("licences")
          .update({ status: l.status })
          .eq("id", have.id);
        if (error) return dbError("content.sync_licence_status_failed", error.code);
        licenceStatusChanges++;
      } else unchanged++;
    }
  }
  return ok({ sourcesAdded, licencesAdded, licenceStatusChanges, unchanged });
}

export type LoadReport = { readonly documentId: string; readonly segments: number };

/**
 * Stores a manifest's document record and segments. `storagePath` is where
 * the file sits in the private store; the file itself is not uploaded here.
 */
export async function loadManifest(
  client: UserClient,
  manifest: Manifest,
  storagePath: string,
): Promise<Result<LoadReport>> {
  const { data: source, error: sErr } = await client
    .from("sources")
    .select("id")
    .eq("code", manifest.source.code)
    .maybeSingle();
  if (sErr) return dbError("content.load_source_failed", sErr.code);
  if (!source) return err("not_found", `Source ${manifest.source.code} is not registered.`);

  const { data: doc, error: dErr } = await client
    .from("source_documents")
    .insert({
      source_id: source.id,
      storage_path: storagePath,
      sha256: manifest.document.sha256,
      mime_type: manifest.document.mimeType,
      size_bytes: manifest.document.sizeBytes,
      pages: manifest.document.pages,
      extraction_status: manifest.needsOcr.length > 0 ? "needs_ocr" : "extracted",
      extractor: manifest.extractor as unknown as { [key: string]: Json },
    })
    .select("id")
    .single();
  if (dErr) {
    if (dErr.code === "42501")
      return err(
        "forbidden",
        "The source does not permit storing this document, or you cannot load content.",
      );
    if (dErr.code === "23505") return err("conflict", "This document is already loaded.");
    return dbError("content.load_document_failed", dErr.code);
  }

  const rows = manifest.segments.map((s) => ({
    document_id: doc.id,
    ordinal: s.ordinal,
    kind: s.kind,
    content: s.content,
    content_hash: s.contentHash,
    page_start: s.pageStart,
    page_end: s.pageEnd,
    chapter_label: s.chapterLabel,
    metadata: { ...s.metadata, sectionLabel: s.sectionLabel } as unknown as { [key: string]: Json },
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await client.from("source_segments").insert(rows.slice(i, i + 500));
    if (error) return dbError("content.load_segments_failed", error.code);
  }
  return ok({ documentId: doc.id, segments: rows.length });
}

function dbError(event: string, code: string | undefined): Result<never> {
  log("error", event, { code: code ?? null });
  if (code === "42501") return err("forbidden", "You do not have permission for this change.");
  return err("internal", "The content database rejected the change.");
}
