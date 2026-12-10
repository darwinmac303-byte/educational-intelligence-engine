import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { canSeeQuestions, getQuestion } from "@/server/admin";
import { createUserClient } from "@/server/supabase/server";
import { statusLabel } from "../../format";
import { guardAdminPage } from "../../guard";
import { ORIGIN_LABEL, STATE_TONE } from "../labels";

export const metadata: Metadata = { title: "Question" };

const istDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await createUserClient();
  const staff = await guardAdminPage(client, "admin.access", `/owner/questions/${id}`);
  if (!canSeeQuestions(staff.access)) notFound();
  const question = await getQuestion(client, id);
  if (!question.ok && question.error.code === "not_found") notFound();
  if (!question.ok) return <Notice tone="error">{question.error.message}</Notice>;
  const q = question.value;

  return (
    <div className="flex flex-col gap-8">
      <Link href="/owner/questions" className="text-sm font-medium text-brand hover:underline">
        ← Question bank
      </Link>
      <PageHeader
        eyebrow={`${statusLabel(q.type)} · version ${q.version}`}
        title={q.code}
        description={`${ORIGIN_LABEL[q.origin] ?? q.origin}. Rights: ${statusLabel(q.rights_status)}.`}
        actions={
          <Badge tone={STATE_TONE[q.workflow_state] ?? "neutral"}>
            {statusLabel(q.workflow_state)}
          </Badge>
        }
      />
      {q.origin === "synthetic_fixture" ? (
        <Notice tone="info">
          Synthetic test fixture: written to exercise the software, never shown to students as real
          content.
        </Notice>
      ) : null}

      <Panel title="Question">
        <p className="whitespace-pre-wrap">{q.stem}</p>
        {q.options.length ? (
          <ol className="mt-4 flex flex-col gap-2" aria-label="Options">
            {q.options.map((o) => (
              <li key={o.label} className="flex gap-2">
                <span className="font-semibold">{o.label}.</span>
                <span className="whitespace-pre-wrap">{o.body}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </Panel>

      <Panel
        title="Answer key"
        description="Visible to staff only. Verification is the engine's computation check, not a human review."
      >
        {q.answer ? (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Fact label="Key">
              <code className="text-xs break-all">{JSON.stringify(q.answer.key)}</code>
            </Fact>
            <Fact label="Verification">
              {statusLabel(q.answer.verification)}
              {q.answer.verification_detail ? ` — ${q.answer.verification_detail}` : ""}
            </Fact>
          </dl>
        ) : (
          <p className="text-sm text-ink-muted">No answer key recorded.</p>
        )}
      </Panel>

      <Panel title="Placement">
        {q.tracks.length === 0 && q.topics.length === 0 ? (
          <p className="text-sm text-ink-muted">Not placed in any track or topic.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {q.tracks.length ? (
              <Table caption="Exam tracks" head={["Track", "Difficulty", "Difficulty source"]}>
                {q.tracks.map((t) => (
                  <tr key={t.code}>
                    <Th>{t.name}</Th>
                    <Td>{t.difficulty} of 5</Td>
                    <Td>{statusLabel(t.difficulty_source)}</Td>
                  </tr>
                ))}
              </Table>
            ) : null}
            {q.topics.length ? (
              <Table
                caption="Topics"
                head={["Topic", "Chapter", "Subject", "Primary", "Classified by"]}
              >
                {q.topics.map((t) => (
                  <tr key={t.code}>
                    <Th>{t.name}</Th>
                    <Td>{t.chapter}</Td>
                    <Td>{t.subject}</Td>
                    <Td>{t.is_primary ? "Yes" : "No"}</Td>
                    <Td>{statusLabel(t.classified_by)}</Td>
                  </tr>
                ))}
              </Table>
            ) : null}
          </div>
        )}
      </Panel>

      <Panel title="Explanations">
        {q.explanations.length === 0 ? (
          <p className="text-sm text-ink-muted">No explanation recorded.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {q.explanations.map((e, i) => (
              <li key={i} className="flex flex-col gap-1">
                <span className="text-xs text-ink-muted">
                  {statusLabel(e.workflow_state)}
                  {e.method_label ? ` · ${e.method_label}` : ""}
                  {e.has_reference_solution ? " · has a reference solution" : ""}
                </span>
                <p className="whitespace-pre-wrap">{e.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Review record"
        description="Approvals from someone other than the author count; any rejection voids them. Reviewer names are not shown here."
      >
        <p className="mb-4 text-sm">Independent approvals: {q.independent_approvals}</p>
        {q.reviews.length === 0 ? (
          <p className="text-sm text-ink-muted">No review decisions yet.</p>
        ) : (
          <Table caption="Review decisions" head={["Decision", "Notes", "Who", "When"]}>
            {q.reviews.map((r, i) => (
              <tr key={i}>
                <Th>{statusLabel(r.decision)}</Th>
                <Td>{r.notes ?? "—"}</Td>
                <Td>
                  {r.by_author
                    ? r.by_me
                      ? "You, the author (does not count)"
                      : "The author (does not count)"
                    : r.by_me
                      ? "You"
                      : "Another reviewer"}
                </Td>
                <Td>{istDate(r.created_at)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Panel title="Provenance">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Fact label="Source">
            {q.source ? `${q.source.title} (${q.source.code})` : "None recorded"}
          </Fact>
          <Fact label="Generation record">{q.has_generation_record ? "Recorded" : "None"}</Fact>
          <Fact label="Content hash">
            <span className="font-mono text-xs break-all">{q.content_hash}</span>
          </Fact>
          <Fact label="Last changed">{istDate(q.updated_at)} IST</Fact>
        </dl>
      </Panel>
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
