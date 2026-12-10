import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { getAdminExamTracks } from "@/server/admin";
import { createUserClient } from "@/server/supabase/server";
import { statusLabel } from "../format";
import { guardAdminPage } from "../guard";
import { TRACK_STATUS_TEXT } from "./track-status";

export const metadata: Metadata = { title: "Examinations" };

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export default async function AdminExamsPage() {
  const client = await createUserClient();
  await guardAdminPage(client, "exams.read", "/owner/exams");
  const tracks = await getAdminExamTracks(client);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Assessment"
        title="Examinations"
        description={
          <>
            Each track keeps its own syllabus, pattern and marking, and its own versioned
            configuration (ADR-033). No track is active until you open it: internal tracks are
            visible to staff and synthetic accounts only. CBSE classes 8–10 can be configured but
            are not offered.
          </>
        }
      />
      {!tracks.ok ? (
        <Notice tone="error">{tracks.error.message}</Notice>
      ) : (
        tracks.value.map((t) => {
          const current = t.syllabus_versions.find((v) => v.is_current);
          return (
            <Panel
              key={t.code}
              title={t.name}
              description={`${t.board} · track code ${t.code}`}
              action={
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={TRACK_STATUS_TEXT[t.status].tone}>
                    {TRACK_STATUS_TEXT[t.status].label}
                  </Badge>
                  <Link
                    href={`/owner/exams/${t.code}`}
                    className="text-sm font-medium text-brand hover:underline"
                  >
                    Configuration
                    {t.current_configuration ? ` (v${t.current_configuration} in use)` : ""}
                  </Link>
                </span>
              }
            >
              <div className="flex flex-col gap-5">
                <dl className="grid gap-4 sm:grid-cols-3">
                  <Fact label="Current syllabus">
                    {current ? (
                      <span className="flex flex-wrap items-center gap-2">
                        {current.exam_cycle}
                        <Badge tone={current.status === "confirmed" ? "success" : "warning"}>
                          {statusLabel(current.status)}
                        </Badge>
                      </span>
                    ) : (
                      <span className="text-ink-muted">None loaded</span>
                    )}
                  </Fact>
                  <Fact label="Chapters in current syllabus">
                    {t.chapters_mapped.toLocaleString("en-IN")}
                  </Fact>
                  <Fact label="Questions mapped">
                    {t.questions.toLocaleString("en-IN")}{" "}
                    <span className="text-ink-muted">
                      ({t.questions_published.toLocaleString("en-IN")} published)
                    </span>
                  </Fact>
                </dl>
                {current && current.known_gaps.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-medium text-ink">Known gaps</p>
                    <ul className="list-disc pl-5 text-sm text-ink-muted">
                      {current.known_gaps.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {t.marking_schemes.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    No marking scheme recorded for this track.
                  </p>
                ) : (
                  <Table
                    caption={`Marking schemes for ${t.name}`}
                    numericColumns={[1, 2, 3]}
                    head={["Scheme", "Correct", "Incorrect", "Unanswered", "Official"]}
                  >
                    {t.marking_schemes.map((m) => (
                      <tr key={m.code}>
                        <Th>
                          <span className="flex flex-col">
                            {m.code}
                            <span className="text-xs font-normal text-ink-muted">
                              {m.description}
                            </span>
                          </span>
                        </Th>
                        <Td numeric>{signed(m.correct)}</Td>
                        <Td numeric>{signed(m.incorrect)}</Td>
                        <Td numeric>{signed(m.unanswered)}</Td>
                        <Td>
                          {m.is_official ? (
                            <Badge tone="success">From the bulletin</Badge>
                          ) : (
                            <Badge tone="neutral">Unofficial (practice)</Badge>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </Table>
                )}
              </div>
            </Panel>
          );
        })
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-medium tracking-wide text-ink-muted uppercase">{label}</dt>
      <dd className="text-sm text-ink">{children}</dd>
    </div>
  );
}
