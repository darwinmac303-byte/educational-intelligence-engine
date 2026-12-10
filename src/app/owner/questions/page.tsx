import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import {
  canSeeQuestions,
  CONTENT_ORIGINS,
  getAdminExamTracks,
  listQuestions,
  QUESTION_PAGE_SIZE,
  WORKFLOW_STATES,
} from "@/server/admin";
import { createUserClient } from "@/server/supabase/server";
import { statusLabel } from "../format";
import { guardAdminPage } from "../guard";
import { ORIGIN_LABEL, STATE_TONE } from "./labels";

export const metadata: Metadata = { title: "Question bank" };

const SELECT = "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base";

type Search = {
  state?: string;
  origin?: string;
  track?: string;
  q?: string;
  before?: string;
  beforeId?: string;
};

export default async function QuestionBankPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const client = await createUserClient();
  const staff = await guardAdminPage(client, "admin.access", "/owner/questions");
  if (!canSeeQuestions(staff.access)) notFound();
  const sp = await searchParams;
  const filters = {
    ...(sp.state ? { state: sp.state } : {}),
    ...(sp.origin ? { origin: sp.origin } : {}),
    ...(sp.track ? { track: sp.track } : {}),
    ...(sp.q ? { search: sp.q } : {}),
    ...(sp.before ? { before: sp.before } : {}),
    ...(sp.beforeId ? { beforeId: sp.beforeId } : {}),
  };
  const [questions, tracks] = await Promise.all([
    listQuestions(client, filters),
    getAdminExamTracks(client),
  ]);
  const last = questions.ok ? questions.value[questions.value.length - 1] : undefined;
  const next = new URLSearchParams({
    ...(sp.state ? { state: sp.state } : {}),
    ...(sp.origin ? { origin: sp.origin } : {}),
    ...(sp.track ? { track: sp.track } : {}),
    ...(sp.q ? { q: sp.q } : {}),
    ...(last ? { before: last.created_at, beforeId: last.id } : {}),
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Assessment"
        title="Question bank"
        description={
          <>
            Every question with its workflow state, origin and review record. Being listed here says
            nothing about educational correctness: only the review record and verification do.
            Editing and the review queue come in later slices.
          </>
        }
      />

      <Panel title="Filter">
        <form method="get" aria-label="Filter questions" className="grid gap-4 sm:grid-cols-5">
          <Field id="q" label="Code or text">
            <input
              id="q"
              name="q"
              defaultValue={sp.q ?? ""}
              maxLength={100}
              className={SELECT}
              type="search"
            />
          </Field>
          <Field id="state" label="State">
            <select id="state" name="state" defaultValue={sp.state ?? ""} className={SELECT}>
              <option value="">Any</option>
              {WORKFLOW_STATES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="origin" label="Origin">
            <select id="origin" name="origin" defaultValue={sp.origin ?? ""} className={SELECT}>
              <option value="">Any</option>
              {CONTENT_ORIGINS.map((o) => (
                <option key={o} value={o}>
                  {ORIGIN_LABEL[o] ?? o}
                </option>
              ))}
            </select>
          </Field>
          <Field id="track" label="Exam track">
            <select id="track" name="track" defaultValue={sp.track ?? ""} className={SELECT}>
              <option value="">Any</option>
              {tracks.ok
                ? tracks.value.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))
                : null}
            </select>
          </Field>
          <div className="flex items-end">
            <Button type="submit">Apply</Button>
          </div>
        </form>
      </Panel>

      <Panel title="Questions">
        {!questions.ok ? (
          <Notice tone="error">{questions.error.message}</Notice>
        ) : questions.value.length === 0 ? (
          <p className="text-sm text-ink-muted">No questions match these filters.</p>
        ) : (
          <>
            <Table
              caption="Questions"
              head={["Question", "Type", "Origin", "Tracks", "State", "Approvals"]}
            >
              {questions.value.map((q) => (
                <tr key={q.id}>
                  <Th>
                    <Link href={`/owner/questions/${q.id}`} className="text-brand hover:underline">
                      {q.code}
                    </Link>
                    <span className="block max-w-prose truncate text-xs font-normal text-ink-muted">
                      {q.stem_preview}
                    </span>
                  </Th>
                  <Td>{statusLabel(q.type)}</Td>
                  <Td>{ORIGIN_LABEL[q.origin] ?? q.origin}</Td>
                  <Td>{q.tracks.join(", ") || "—"}</Td>
                  <Td>
                    <Badge tone={STATE_TONE[q.workflow_state] ?? "neutral"}>
                      {statusLabel(q.workflow_state)}
                    </Badge>
                  </Td>
                  <Td>{q.independent_approvals}</Td>
                </tr>
              ))}
            </Table>
            {questions.value.length === QUESTION_PAGE_SIZE ? (
              <p className="mt-4 text-sm">
                <Link
                  href={`/owner/questions?${next.toString()}`}
                  className="font-medium text-brand hover:underline"
                >
                  Older questions
                </Link>
              </p>
            ) : null}
          </>
        )}
      </Panel>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
