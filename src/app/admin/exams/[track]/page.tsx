import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import {
  QUESTION_FORMATS,
  TRACK_STATUSES,
  classLevelsFor,
  getExamConfigurations,
  type ExamConfiguration,
} from "@/server/admin";
import { can } from "@/server/authz";
import { createUserClient } from "@/server/supabase/server";
import { statusLabel } from "../../format";
import { guardAdminPage } from "../../guard";
import { TRACK_STATUS_TEXT } from "../track-status";
import { ActionForm } from "../../ActionForm";
import {
  adoptAction,
  createDraftAction,
  discardDraftAction,
  publishAction,
  retireAction,
  saveDraftAction,
  statusAction,
} from "./actions";

export const metadata: Metadata = { title: "Exam configuration" };

const STATE_TONE: Record<ExamConfiguration["state"], BadgeTone> = {
  draft: "warning",
  published: "success",
  retired: "neutral",
};

const FORMAT_LABELS: Record<(typeof QUESTION_FORMATS)[number], string> = {
  mcq_single: "Single-correct MCQ",
  mcq_multi: "Multiple-correct MCQ",
  numerical: "Numerical value",
  integer: "Integer",
  assertion_reason: "Assertion–reason",
  subjective: "Subjective",
};

const classLabel = (l: string) => (l === "dropper" ? "Dropper" : `Class ${l}`);

export default async function ExamConfigurationPage({
  params,
}: {
  params: Promise<{ track: string }>;
}) {
  const { track } = await params;
  const client = await createUserClient();
  const staff = await guardAdminPage(client, "exams.read", `/admin/exams/${track}`);
  const data = await getExamConfigurations(client, track);
  if (!data.ok && data.error.code === "not_found") notFound();
  if (!data.ok) return <Notice tone="error">{data.error.message}</Notice>;
  const { track: t, configurations, syllabus_versions, marking_schemes } = data.value;
  const configure = can(staff.access, "exams.configure");
  const draft = configurations.find((c) => c.state === "draft");
  const status = TRACK_STATUS_TEXT[t.status];

  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin/exams" className="text-sm font-medium text-brand hover:underline">
        ← All examinations
      </Link>
      <PageHeader
        eyebrow="Examinations"
        title={`${t.name} configuration`}
        description={
          <>
            Versioned exam rules for this track: class levels, question formats, answer rules,
            marking schemes and the syllabus version. A configuration is data the engine reads; it
            cannot change how the engine reasons or verifies. Publishing, putting a version into use
            and opening the track are separate steps, and every change is audited. Nothing reads a
            configuration at run time yet: practice and tests still use the track&apos;s marking
            schemes directly.
          </>
        }
        actions={<Badge tone={status.tone}>{status.label}</Badge>}
      />

      <Panel title="Track status" description={status.note}>
        {configure ? (
          <ActionForm
            action={statusAction}
            label="Change track status"
            submit="Change status"
            variant="secondary"
          >
            <input type="hidden" name="track" value={t.code} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="status" className="text-sm font-medium">
                  New status
                </label>
                <select
                  id="status"
                  name="status"
                  defaultValue={t.status}
                  className="min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base"
                >
                  {TRACK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {TRACK_STATUS_TEXT[s].label}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                label="Reason (recorded in the audit log)"
                name="reason"
                id="status-reason"
                minLength={10}
                maxLength={500}
                required
              />
            </div>
            <p className="text-sm text-ink-muted">
              Planned, internal and retired are always allowed, so an incomplete track can be closed
              at once. Beta and active need a version in use whose syllabus a person has confirmed.
            </p>
          </ActionForm>
        ) : (
          <p className="text-sm text-ink-muted">Only the owner can change a track&apos;s status.</p>
        )}
      </Panel>

      <Panel
        title="Versions"
        description="Published versions never change; a change is a new version."
      >
        {configurations.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No configuration has been written for this track yet.
          </p>
        ) : (
          <Table
            caption={`Configuration versions for ${t.name}`}
            head={["Version", "State", "Class levels", "Formats", "Syllabus", "Actions"]}
          >
            {configurations.map((c) => (
              <tr key={c.id}>
                <Th>
                  v{c.version}
                  {c.is_current ? (
                    <span className="ml-2">
                      <Badge tone="brand">In use</Badge>
                    </span>
                  ) : null}
                </Th>
                <Td>
                  <Badge tone={STATE_TONE[c.state]}>{statusLabel(c.state)}</Badge>
                </Td>
                <Td>{c.class_levels.map(classLabel).join(", ") || "—"}</Td>
                <Td>{c.question_formats.length}</Td>
                <Td>{c.syllabus_version ?? "—"}</Td>
                <Td>
                  {configure && c.state === "published" ? (
                    <div className="flex flex-wrap gap-2">
                      {!c.is_current ? (
                        <ActionForm
                          action={adoptAction}
                          label={`Put v${c.version} into use`}
                          submit="Put into use"
                          variant="secondary"
                        >
                          <input type="hidden" name="track" value={t.code} />
                          <input type="hidden" name="id" value={c.id} />
                        </ActionForm>
                      ) : null}
                      {!c.is_current ? (
                        <ActionForm
                          action={retireAction}
                          label={`Retire v${c.version}`}
                          submit="Retire"
                          variant="secondary"
                        >
                          <input type="hidden" name="track" value={t.code} />
                          <input type="hidden" name="id" value={c.id} />
                        </ActionForm>
                      ) : null}
                      {!draft ? (
                        <ActionForm
                          action={createDraftAction}
                          label={`New draft from v${c.version}`}
                          submit="New draft from this"
                          variant="secondary"
                        >
                          <input type="hidden" name="track" value={t.code} />
                          <input type="hidden" name="from" value={c.id} />
                        </ActionForm>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {configure && !draft ? (
          <div className="mt-4">
            <ActionForm
              action={createDraftAction}
              label="Start an empty draft"
              submit="Start an empty draft"
              variant="secondary"
            >
              <input type="hidden" name="track" value={t.code} />
            </ActionForm>
          </div>
        ) : null}
      </Panel>

      {configure && draft ? (
        <DraftEditor
          track={t.code}
          draft={draft}
          syllabusVersions={syllabus_versions}
          markingSchemes={marking_schemes}
        />
      ) : null}
    </div>
  );
}

function DraftEditor({
  track,
  draft,
  syllabusVersions,
  markingSchemes,
}: {
  track: string;
  draft: ExamConfiguration;
  syllabusVersions: { code: string; status: string }[];
  markingSchemes: string[];
}) {
  const rule = (k: string) => {
    const v = draft.answer_rules[k];
    return typeof v === "number" ? String(v) : "";
  };
  return (
    <Panel
      title={`Draft v${draft.version}`}
      description="Values are checked when you save; completeness is checked when you publish."
    >
      <div className="flex flex-col gap-6">
        {draft.problems.length > 0 ? (
          <Notice tone="info">Not ready to publish: {draft.problems.join("; ")}.</Notice>
        ) : null}
        <ActionForm
          action={saveDraftAction}
          label={`Edit draft v${draft.version}`}
          submit="Save draft"
        >
          <input type="hidden" name="track" value={track} />
          <input type="hidden" name="id" value={draft.id} />
          <CheckGroup
            legend="Class levels"
            name="classLevels"
            options={classLevelsFor(track).map((l) => ({ value: l, label: classLabel(l) }))}
            checked={draft.class_levels}
          />
          <CheckGroup
            legend="Question formats"
            name="questionFormats"
            options={QUESTION_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))}
            checked={draft.question_formats}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor="syllabusVersion" className="text-sm font-medium">
              Syllabus version
            </label>
            <select
              id="syllabusVersion"
              name="syllabusVersion"
              defaultValue={draft.syllabus_version ?? ""}
              className="min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base"
            >
              <option value="">None chosen</option>
              {syllabusVersions.map((v) => (
                <option key={v.code} value={v.code}>
                  {v.code} ({statusLabel(v.status)})
                </option>
              ))}
            </select>
          </div>
          {markingSchemes.length > 0 ? (
            <CheckGroup
              legend="Marking schemes"
              name="markingSchemes"
              options={markingSchemes.map((m) => ({ value: m, label: m }))}
              checked={draft.marking_scheme_codes}
            />
          ) : (
            <p className="text-sm text-ink-muted">No marking scheme is recorded for this track.</p>
          )}
          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="mb-2 text-sm font-medium">Answer rules (optional)</legend>
            <Field
              label="Decimal places for numerical answers (0–4)"
              name="numericDecimalPlaces"
              id="rule-dp"
              type="number"
              min={0}
              max={4}
              defaultValue={rule("numeric_decimal_places")}
            />
            <Field
              label="Smallest integer answer"
              name="integerMin"
              id="rule-min"
              type="number"
              defaultValue={rule("integer_min")}
            />
            <Field
              label="Largest integer answer"
              name="integerMax"
              id="rule-max"
              type="number"
              defaultValue={rule("integer_max")}
            />
          </fieldset>
          <div className="flex flex-col gap-1">
            <label htmlFor="notes" className="text-sm font-medium">
              Notes (sources, open questions)
            </label>
            <textarea
              id="notes"
              name="notes"
              maxLength={2000}
              rows={3}
              defaultValue={draft.notes ?? ""}
              className="rounded-md border border-line bg-surface px-3 py-2 text-base"
            />
          </div>
        </ActionForm>
        <div className="flex flex-wrap gap-4 border-t border-line pt-4">
          <ActionForm
            action={publishAction}
            label={`Publish draft v${draft.version}`}
            submit="Publish this version"
          >
            <input type="hidden" name="track" value={track} />
            <input type="hidden" name="id" value={draft.id} />
          </ActionForm>
          <ActionForm
            action={discardDraftAction}
            label={`Discard draft v${draft.version}`}
            submit="Discard draft"
            variant="secondary"
          >
            <input type="hidden" name="track" value={track} />
            <input type="hidden" name="id" value={draft.id} />
          </ActionForm>
        </div>
      </div>
    </Panel>
  );
}

function CheckGroup({
  legend,
  name,
  options,
  checked,
}: {
  legend: string;
  name: string;
  options: { value: string; label: string }[];
  checked: string[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              name={name}
              value={o.value}
              defaultChecked={checked.includes(o.value)}
              className="size-4"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
