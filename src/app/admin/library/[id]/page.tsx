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
  canSeeIntake,
  CURRICULUM_KINDS,
  getMaterialUpload,
  INTAKE_CLASS_LEVELS,
  MATERIAL_TYPES,
  PROVENANCE_CLASSES,
} from "@/server/intake";
import { createUserClient } from "@/server/supabase/server";
import { ActionForm } from "../../ActionForm";
import { statusLabel } from "../../format";
import { guardAdminPage } from "../../guard";
import { classifyAction, closeAction, downloadAction } from "../actions";
import { CURRICULUM_KIND_LABEL, formatBytes, PROVENANCE_LABEL, STATUS_TEXT } from "../labels";

export const metadata: Metadata = { title: "Library document" };

const SELECT = "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base";
const istDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

export default async function LibraryDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ duplicate?: string }>;
}) {
  const { id } = await params;
  const { duplicate } = await searchParams;
  const client = await createUserClient();
  const staff = await guardAdminPage(client, "admin.access", `/admin/library/${id}`);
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

  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin/library" className="text-sm font-medium text-brand hover:underline">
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
