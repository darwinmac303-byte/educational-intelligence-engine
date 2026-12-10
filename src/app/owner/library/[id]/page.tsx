import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { getAdminExamTracks } from "@/server/admin";
import { can } from "@/server/authz";
import { listSubjects } from "@/server/curriculum";
import {
  canExtract,
  canSeeIntake,
  CURRICULUM_KINDS,
  getMaterialUpload,
  INTAKE_CLASS_LEVELS,
  listIntakeSources,
  listMaterialSegments,
  MATERIAL_TYPES,
  PROVENANCE_CLASSES,
} from "@/server/intake";
import { createUserClient } from "@/server/supabase/server";
import { ActionForm } from "../../ActionForm";
import { statusLabel } from "../../format";
import { guardAdminPage } from "../../guard";
import {
  classifyAction,
  closeAction,
  downloadAction,
  extractAction,
  reviewAction,
  rightsAction,
} from "../actions";
import {
  CURRICULUM_KIND_LABEL,
  formatBytes,
  PROVENANCE_LABEL,
  RUN_STATUS_LABEL,
  SEGMENT_KIND_LABEL,
  STATUS_TEXT,
} from "../labels";

export const metadata: Metadata = { title: "Library document" };

const SELECT = "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base";
const istDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

export default async function LibraryDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ duplicate?: string; after?: string }>;
}) {
  const { id } = await params;
  const { duplicate, after: afterParam } = await searchParams;
  const after = Number.isInteger(Number(afterParam)) ? Math.max(-1, Number(afterParam)) : -1;
  const client = await createUserClient();
  const staff = await guardAdminPage(client, "admin.access", `/owner/library/${id}`);
  if (!canSeeIntake(staff.access)) notFound();
  const upload = await getMaterialUpload(client, id);
  if (!upload.ok && upload.error.code === "not_found") notFound();
  if (!upload.ok) return <Notice tone="error">{upload.error.message}</Notice>;
  const u = upload.value;
  const c = u.classification;
  const closed = u.intake_status === "withdrawn" || u.intake_status === "rejected";
  const classify = can(staff.access, "uploads.classify") && !closed;
  const [tracks, subjects] = classify
    ? await Promise.all([getAdminExamTracks(client), listSubjects(client)])
    : [null, null];
  const status = STATUS_TEXT[u.intake_status];
  const recordRights = can(staff.access, "rights.manage") && u.intake_status === "awaiting_rights";
  const extract = canExtract(staff.access) && u.intake_status === "rights_recorded";
  const review =
    can(staff.access, "uploads.review") &&
    (u.intake_status === "extracted" || u.intake_status === "in_review") &&
    !u.review.decided_by_me &&
    u.review.may_review &&
    u.review.version_hash !== null;
  const [sources, segments] = await Promise.all([
    recordRights ? listIntakeSources(client) : null,
    u.document_id ? listMaterialSegments(client, u.id, after) : null,
  ]);

  return (
    <div className="flex flex-col gap-8">
      <Link href="/owner/library" className="text-sm font-medium text-brand hover:underline">
        ← Library
      </Link>
      <PageHeader
        eyebrow="Library"
        title={u.original_filename}
        description={u.claimed_source}
        actions={<Badge tone={status?.tone ?? "neutral"}>{status?.label ?? u.intake_status}</Badge>}
      />
      {duplicate ? (
        <Notice tone="info">
          This file had already been uploaded (same SHA-256), so nothing new was stored.
        </Notice>
      ) : null}
      {u.status_reason ? <Notice tone="info">Reason: {u.status_reason}</Notice> : null}

      <Panel
        title="File"
        description="Approval comes later and needs two independent people; this record is not approved material."
      >
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Fact label="SHA-256">
            <span className="font-mono text-xs break-all">{u.sha256}</span>
          </Fact>
          <Fact label="Type and size">
            {u.mime_type} · {formatBytes(u.size_bytes)}
          </Fact>
          <Fact label="Uploaded">{istDate(u.created_at)} IST</Fact>
          <Fact label="Publication date">{u.publication_date ?? "Not given"}</Fact>
          <Fact label="Licence or terms as stated">{u.claimed_licence ?? "Not given"}</Fact>
          <Fact label="Provenance (current)">{c ? PROVENANCE_LABEL[c.provenance] : "—"}</Fact>
        </dl>
        <div className="mt-4">
          <ActionForm
            action={downloadAction}
            label="Open the stored file"
            submit="Open file (link valid 60 s)"
            variant="secondary"
          >
            <input type="hidden" name="id" value={u.id} />
          </ActionForm>
        </div>
      </Panel>

      {classify ? (
        <Panel
          title="Classify"
          description="Each save is a new version; earlier versions are kept. Classifying moves a new upload to “awaiting rights”."
        >
          <ActionForm
            action={classifyAction}
            label="Classify this document"
            submit="Save classification"
          >
            <input type="hidden" name="id" value={u.id} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Select
                id="provenance"
                label="Provenance"
                value={c?.provenance}
                options={PROVENANCE_CLASSES.map((p) => [p, PROVENANCE_LABEL[p] ?? p])}
              />
              <Select
                id="curriculumKind"
                label="Kind of material"
                value={c?.curriculum_kind}
                options={CURRICULUM_KINDS.map((k) => [k, CURRICULUM_KIND_LABEL[k] ?? k])}
              />
              <Select
                id="materialType"
                label="Document type"
                value={c?.material_type}
                options={MATERIAL_TYPES.map((m) => [m, statusLabel(m)])}
              />
            </div>
            {tracks?.ok ? (
              <Checks
                legend="Exam tracks"
                name="trackCodes"
                options={tracks.value.map((t) => [t.code, t.name])}
                checked={c?.track_codes ?? []}
              />
            ) : null}
            <Checks
              legend="Class levels"
              name="classLevels"
              options={INTAKE_CLASS_LEVELS.map((l) => [
                l,
                l === "dropper" ? "Dropper" : `Class ${l}`,
              ])}
              checked={c?.class_levels ?? []}
            />
            {subjects?.ok ? (
              <Checks
                legend="Subjects"
                name="subjectCodes"
                options={subjects.value.map((s) => [s.code, s.name])}
                checked={c?.subject_codes ?? []}
              />
            ) : null}
            <TextArea
              id="verifiedAgainst"
              label="Official document it was compared with (registry id or upload) — verified third-party only"
              value={c?.verified_against ?? ""}
              max={200}
            />
            <TextArea
              id="verificationEvidence"
              label="Item-by-item comparison (required for verified third-party)"
              value={c?.verification_evidence ?? ""}
              max={4000}
            />
            <TextArea id="notes" label="Notes" value={c?.notes ?? ""} max={2000} />
          </ActionForm>
        </Panel>
      ) : null}

      <Panel title="Classification history">
        <Table
          caption="Classification history"
          head={["Version", "Provenance", "Kind", "Tracks", "Classes", "Comparison", "Saved"]}
        >
          {u.history.map((h) => (
            <tr key={h.version}>
              <Th>v{h.version}</Th>
              <Td>{PROVENANCE_LABEL[h.provenance]}</Td>
              <Td>{CURRICULUM_KIND_LABEL[h.curriculum_kind]}</Td>
              <Td>{h.track_codes.join(", ") || "—"}</Td>
              <Td>{h.class_levels.join(", ") || "—"}</Td>
              <Td>
                {h.verification_evidence
                  ? `${h.verified_against ?? ""}: ${h.verification_evidence}`
                  : "—"}
              </Td>
              <Td>{istDate(h.created_at)}</Td>
            </tr>
          ))}
        </Table>
      </Panel>

      <Panel
        title="Rights"
        description="Nothing is extracted until a rights manager links this file to a registered source whose active licence permits storing it. Publicly available is not the same as reusable; without such a licence the file stays awaiting rights."
      >
        {u.source ? (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Fact label="Source">
              {u.source.title} <span className="font-mono text-xs">({u.source.code})</span>
            </Fact>
            <Fact label="Rights recorded">
              {u.rights_recorded_at ? `${istDate(u.rights_recorded_at)} IST` : "—"}
            </Fact>
          </dl>
        ) : (
          <p className="text-sm text-ink-muted">No source linked yet.</p>
        )}
        {recordRights && sources?.ok ? (
          sources.value.some((s) => s.permits_store) ? (
            <div className="mt-4">
              <ActionForm action={rightsAction} label="Record rights" submit="Record rights">
                <input type="hidden" name="id" value={u.id} />
                <Select
                  id="sourceId"
                  label="Registered source with a licence that permits storing"
                  value={undefined}
                  options={sources.value
                    .filter((s) => s.permits_store)
                    .map((s) => [s.id, `${s.title} (${s.code})`])}
                />
              </ActionForm>
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink-muted">
              No registered source has an active licence that permits storing material. Record the
              licence first; this upload waits here until then.
            </p>
          )
        ) : null}
      </Panel>

      <Panel
        title="Extraction"
        description="Text is extracted with the open-source pipeline (Poppler for PDFs; no OCR here). Every attempt is recorded. Extracted segments are for review only and cannot be used until two independent people approve them."
      >
        {u.runs.length ? (
          <Table
            caption="Extraction runs"
            head={["Run", "Result", "Pages", "Segments", "Exact duplicates", "Extractor", "When"]}
          >
            {u.runs.map((r) => (
              <tr key={r.run_number}>
                <Th>{r.run_number}</Th>
                <Td>
                  {RUN_STATUS_LABEL[r.status] ?? r.status}
                  {r.needs_ocr_pages.length
                    ? ` (pages needing OCR: ${r.needs_ocr_pages.slice(0, 10).join(", ")}${r.needs_ocr_pages.length > 10 ? "…" : ""})`
                    : ""}
                  {r.error ? ` — ${r.error}` : ""}
                </Td>
                <Td>{r.page_count}</Td>
                <Td>{r.segment_count}</Td>
                <Td>{r.exact_duplicate_count}</Td>
                <Td>
                  {String(r.extractor.name ?? "")} {String(r.extractor.version ?? "")}
                </Td>
                <Td>{istDate(r.created_at)}</Td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="text-sm text-ink-muted">Not extracted yet.</p>
        )}
        {extract ? (
          <div className="mt-4">
            <ActionForm action={extractAction} label="Extract text" submit="Extract text">
              <input type="hidden" name="id" value={u.id} />
            </ActionForm>
          </div>
        ) : null}
      </Panel>

      {segments ? (
        <Panel
          title="Segments"
          description="100 segments at a time, in document order. Text and extracted details are fixed; only the chapter mapping can change, and a correction will be a new version. Exact duplicates are segments with the same SHA-256 in another stored document; near duplicates are not checked yet."
        >
          {!segments.ok ? (
            <Notice tone="error">{segments.error.message}</Notice>
          ) : (
            <Table caption="Segments" head={["#", "Kind", "Pages", "Text", "Exact duplicates"]}>
              {segments.value.map((s) => (
                <tr key={s.ordinal}>
                  <Th>{s.ordinal}</Th>
                  <Td>{SEGMENT_KIND_LABEL[s.kind] ?? s.kind}</Td>
                  <Td>
                    {s.page_start ?? "—"}
                    {s.page_end && s.page_end !== s.page_start ? `–${s.page_end}` : ""}
                  </Td>
                  <Td>
                    {s.content.length > 600 ? (
                      <details>
                        <summary className="cursor-pointer whitespace-pre-wrap">
                          {s.content.slice(0, 600)} … (show all {s.content.length} characters)
                        </summary>
                        <span className="whitespace-pre-wrap">{s.content}</span>
                      </details>
                    ) : (
                      <span className="whitespace-pre-wrap">{s.content}</span>
                    )}
                  </Td>
                  <Td>
                    {s.duplicates.length
                      ? s.duplicates.map((d) => `${d.source_code} #${d.ordinal}`).join(", ")
                      : "None"}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          {segments.ok ? (
            <nav aria-label="Segment pages" className="mt-4 flex gap-4 text-sm">
              {after >= 0 ? (
                <Link
                  href={`/owner/library/${u.id}`}
                  className="font-medium text-brand hover:underline"
                >
                  First segments
                </Link>
              ) : null}
              {segments.value.length === 100 ? (
                <Link
                  href={`/owner/library/${u.id}?after=${segments.value[segments.value.length - 1]?.ordinal ?? -1}`}
                  className="font-medium text-brand hover:underline"
                >
                  Next 100 segments
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Panel>
      ) : null}

      {u.document_id ? (
        <Panel
          title="Review"
          description="Two people other than the uploader, the person who extracted it and the project owner must each approve this exact version (its hash covers every segment's text and extracted details; the chapter mapping is frozen once review starts). Compare every segment page with the stored file before approving. Approval makes the segments available only for the uses their licence permits. It is not Knowledge Layer approval: that stays blocked until the Knowledge Layer licence is decided."
        >
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <Fact label="Version hash">
              <span className="font-mono text-xs break-all">{u.review.version_hash ?? "—"}</span>
            </Fact>
            <Fact label="Segments">{u.review.segment_count}</Fact>
            <Fact label="Independent approvals">{u.review.counting_approvals} of 2</Fact>
          </dl>
          {!u.review.owner_accounts_listed ? (
            <p className="mt-4 text-sm text-ink-muted">
              No account is recorded as the project owner&apos;s yet, so the owner exclusion cannot
              be checked on this build.
            </p>
          ) : null}
          {u.review.decisions.length ? (
            <div className="mt-4">
              <Table
                caption="Review decisions"
                head={["Decision", "What was checked", "Version", "When"]}
              >
                {u.review.decisions.map((d, i) => (
                  <tr key={i}>
                    <Th>
                      {d.decision === "approve" ? "Approved" : "Rejected"}
                      {d.by_me ? " (you)" : ""}
                    </Th>
                    <Td>{d.notes}</Td>
                    <Td>{d.current_version ? "Current" : "Earlier version"}</Td>
                    <Td>{istDate(d.created_at)}</Td>
                  </tr>
                ))}
              </Table>
            </div>
          ) : null}
          {review ? (
            <div className="mt-4">
              <ActionForm
                action={reviewAction}
                label="Review this version"
                submit="Record decision"
              >
                <input type="hidden" name="id" value={u.id} />
                <input type="hidden" name="versionHash" value={u.review.version_hash ?? ""} />
                <Select
                  id="decision"
                  label="Decision"
                  value="approve"
                  options={[
                    ["approve", "Approve this version"],
                    ["reject", "Reject (closes the upload)"],
                  ]}
                />
                <TextArea
                  id="notes"
                  label="What you checked (for example: every segment against the stored file)"
                  value=""
                  max={4000}
                />
              </ActionForm>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {!closed ? (
        <Panel
          title="Withdraw or reject"
          description="Closing is permanent and recorded with its reason."
        >
          <ActionForm
            action={closeAction}
            label="Close this upload"
            submit="Close upload"
            variant="secondary"
          >
            <input type="hidden" name="id" value={u.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                id="status"
                label="Action"
                value="withdrawn"
                options={[
                  ["withdrawn", "Withdraw (uploader or classifier)"],
                  ["rejected", "Reject (reviewer)"],
                ]}
              />
              <TextArea id="reason" label="Reason" value="" max={1000} />
            </div>
          </ActionForm>
        </Panel>
      ) : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-medium tracking-wide text-ink-muted uppercase">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

function Select({
  id,
  label,
  value,
  options,
}: {
  id: string;
  label: string;
  value: string | undefined;
  options: readonly (readonly [string, string])[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select id={id} name={id} defaultValue={value} className={SELECT}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

function Checks({
  legend,
  name,
  options,
  checked,
}: {
  legend: string;
  name: string;
  options: readonly (readonly [string, string])[];
  checked: readonly string[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map(([v, l]) => (
          <label key={v} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              name={name}
              value={v}
              defaultChecked={checked.includes(v)}
              className="size-4"
            />
            {l}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TextArea({
  id,
  label,
  value,
  max,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        name={id}
        maxLength={max}
        rows={3}
        defaultValue={value}
        className="rounded-md border border-line bg-surface px-3 py-2 text-base"
      />
    </div>
  );
}
