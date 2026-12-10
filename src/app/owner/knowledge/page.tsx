import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { getKnowledgeCoverage } from "@/server/admin";
import { createUserClient } from "@/server/supabase/server";
import { statusLabel } from "../format";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Knowledge Layer" };

const STATUSES = [
  "draft",
  "agent_prechecked",
  "reviewed",
  "adjudicated",
  "approved",
  "retired",
] as const;

export default async function AdminKnowledgePage() {
  const client = await createUserClient();
  await guardAdminPage(client, "knowledge.read", "/owner/knowledge");
  const coverage = await getKnowledgeCoverage(client);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Knowledge"
        title="Knowledge Layer"
        description={
          <>
            Concepts, formulas, constants, facts and solutions shared by every track, with each
            track&apos;s use recorded through explicit mappings. The canonical copy lives in the
            repository (<code>knowledge/</code>); this view reads the database mirror. Only human
            reviewers move an entry past “agent prechecked”, and nothing here is editable from the
            app. Promotion of uploaded material waits for the Knowledge Layer licence decision.
          </>
        }
        actions={<Badge tone="warning">Read-only · licence decision pending</Badge>}
      />
      {!coverage.ok ? (
        <Notice tone="error">{coverage.error.message}</Notice>
      ) : coverage.value.by_store_status.length === 0 ? (
        <EmptyState icon="layers" title="No entries in the database mirror">
          Run the knowledge seed to mirror <code>knowledge/*.yaml</code> into the database.
        </EmptyState>
      ) : (
        <>
          <Panel
            title="Entries by store and status"
            description={
              coverage.value.knowledge_version
                ? `Mirror built from knowledge files version ${coverage.value.knowledge_version}.`
                : undefined
            }
          >
            <Table
              caption="Knowledge Layer entries by store and validation status"
              captionHidden
              numericColumns={[1, 2, 3, 4, 5, 6, 7]}
              head={["Store", ...STATUSES.map(statusLabel), "Total"]}
            >
              {[...new Set(coverage.value.by_store_status.map((r) => r.store))].map((store) => {
                const rows = coverage.value.by_store_status.filter((r) => r.store === store);
                const n = (s: string) => rows.find((r) => r.status === s)?.count ?? 0;
                return (
                  <tr key={store}>
                    <Th>{statusLabel(store)}</Th>
                    {STATUSES.map((s) => (
                      <Td key={s} numeric>
                        {n(s)}
                      </Td>
                    ))}
                    <Td numeric>{rows.reduce((a, r) => a + r.count, 0)}</Td>
                  </tr>
                );
              })}
            </Table>
          </Panel>
          <Panel
            title="Coverage by track"
            description="Entries mapped to chapters of each track's syllabus."
          >
            <Table
              caption="Knowledge Layer coverage by exam track"
              captionHidden
              numericColumns={[1, 2]}
              head={["Track", "Entries mapped", "Chapters covered"]}
            >
              {coverage.value.by_track.map((t) => (
                <tr key={t.code}>
                  <Th>{t.name}</Th>
                  <Td numeric>{t.entries}</Td>
                  <Td numeric>{t.chapters}</Td>
                </tr>
              ))}
            </Table>
          </Panel>
        </>
      )}
    </div>
  );
}
