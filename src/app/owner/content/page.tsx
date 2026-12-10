import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatTile } from "@/components/ui/StatTile";
import { Table, Td, Th } from "@/components/ui/Table";
import { getAdminExamTracks } from "@/server/admin";
import { can } from "@/server/authz";
import { getContentInventory, type ContentInventory } from "@/server/owner";
import { createUserClient } from "@/server/supabase/server";
import { statusLabel } from "../format";
import { guardAdminPage } from "../guard";
import { STAGES, stageOf, type StageKey } from "./stages";

export const metadata: Metadata = { title: "Content status" };

const ORIGIN_LABELS: Record<string, string> = {
  official_exam: "Official exam papers",
  licensed: "Licensed",
  owner_authored: "Owner-authored",
  ai_generated: "AI-generated (never shown as official)",
  synthetic_fixture: "Synthetic test fixtures",
};

/**
 * Content inventory by review state, straight from the database. This page
 * changes nothing: questions move only through the review pipeline (two
 * human approvals), and uploads never approve themselves.
 */
export default async function ContentPage() {
  const client = await createUserClient();
  const { access } = await guardAdminPage(client, "knowledge.read", "/owner/content");
  const [inventory, tracks] = await Promise.all([
    getContentInventory(client),
    getAdminExamTracks(client),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Curriculum & content"
        title="Content status"
        description="What exists and where it stands in review. Nothing is published from this page; unreviewed content is never published automatically."
        actions={
          <>
            {can(access, "questions.review") || can(access, "questions.publish") ? (
              <Link
                href="/owner/questions"
                className="min-h-10 content-center rounded-md border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Question bank
              </Link>
            ) : null}
            {can(access, "uploads.create") ||
            can(access, "uploads.classify") ||
            can(access, "uploads.review") ? (
              <Link
                href="/owner/library"
                className="min-h-10 content-center rounded-md border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Library
              </Link>
            ) : null}
          </>
        }
      />
      {!inventory.ok ? (
        <Notice tone="error">{inventory.error.message}</Notice>
      ) : (
        <Inventory
          data={inventory.value}
          trackNames={new Map((tracks.ok ? tracks.value : []).map((t) => [t.code, t.name]))}
        />
      )}
    </div>
  );
}

function Inventory({
  data,
  trackNames,
}: {
  data: ContentInventory;
  trackNames: Map<string, string>;
}) {
  const byTrack = new Map<string, Record<StageKey, number>>();
  for (const row of data.questions_by_track_state) {
    const stage = stageOf(row.state);
    if (!stage) continue;
    const t = byTrack.get(row.track) ?? {
      draft: 0,
      review: 0,
      approved: 0,
      published: 0,
      closed: 0,
    };
    t[stage] += row.count;
    byTrack.set(row.track, t);
  }
  const totalQuestions = Object.values(data.questions_by_origin).reduce((a, b) => a + b, 0);
  const materials = Object.values(data.materials_by_status).reduce((a, b) => a + b, 0);
  const knowledge = Object.values(data.knowledge_by_status).reduce((a, b) => a + b, 0);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Questions"
          value={totalQuestions}
          hint={`${data.questions_unmapped} not mapped to any track`}
        />
        <StatTile label="Explanations" value={data.explanations} />
        <StatTile
          label="Uploaded materials"
          value={materials}
          hint="Owner uploads in the Library"
        />
        <StatTile
          label="Knowledge Layer entries"
          value={knowledge}
          hint={`${data.knowledge_by_status.approved ?? 0} approved`}
        />
      </div>

      <Panel
        title="Questions by track and stage"
        description="Counted per track; a question mapped to two tracks appears in both rows."
      >
        {byTrack.size === 0 ? (
          <EmptyState icon="list" title="No questions mapped to a track yet" />
        ) : (
          <Table
            caption="Questions by track and stage"
            captionHidden
            numericColumns={STAGES.map((_, i) => i + 1)}
            head={["Track", ...STAGES.map((s) => s.label)]}
          >
            {[...byTrack.entries()].map(([code, t]) => (
              <tr key={code}>
                <Th>{trackNames.get(code) ?? code}</Th>
                {STAGES.map((s) => (
                  <Td key={s.key} numeric>
                    {t[s.key].toLocaleString("en-IN")}
                  </Td>
                ))}
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-3">
        <Counts
          title="Questions by origin"
          data={data.questions_by_origin}
          labels={ORIGIN_LABELS}
          empty="No questions yet"
        />
        <Counts
          title="Uploaded materials by stage"
          data={data.materials_by_status}
          empty="No uploads yet"
        />
        <Counts
          title="Knowledge Layer by status"
          data={data.knowledge_by_status}
          empty="No entries yet"
        />
      </div>

      <Panel title="Chapter notes" description="Not built in this milestone.">
        <EmptyState icon="file" title="No chapter-notes data model yet">
          Chapter notes need their own reviewed, versioned store before anything can be managed
          here. AI-generated notes are a future integration and are not part of this build.
        </EmptyState>
      </Panel>
    </>
  );
}

function Counts({
  title,
  data,
  labels = {},
  empty,
}: {
  title: string;
  data: Record<string, number>;
  labels?: Record<string, string>;
  empty: string;
}) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <Panel title={title}>
      {entries.length === 0 ? (
        <p className="text-sm text-ink-muted">{empty}</p>
      ) : (
        <dl className="divide-y divide-line">
          {entries.map(([k, n]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2 text-sm">
              <dt className="text-ink-muted">{labels[k] ?? statusLabel(k)}</dt>
              <dd>
                <Badge>{n.toLocaleString("en-IN")}</Badge>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}
