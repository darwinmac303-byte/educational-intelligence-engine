import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { ENGINE_CAPABILITIES } from "@/server/platform";
import { createUserClient } from "@/server/supabase/server";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Engine" };

export default async function AdminEnginePage() {
  const client = await createUserClient();
  await guardAdminPage(client, "engine.read", "/admin/engine");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Intelligence"
        title="Engine"
        description={
          <>
            One shared engine for every track. Each capability is a suggestion for a person until
            its release gate is met on a human-reviewed set and you switch it on for a track. No
            gate is met today, so no engine solution, verdict, explanation or difficulty label is
            shown to students, and they are graded only against stored answer keys. Development-set
            figures are regression checks, not evidence, and are not shown here (see{" "}
            <code>docs/phase1/</code> reports).
          </>
        }
        actions={<Badge tone="warning">No release gate met</Badge>}
      />
      <Panel
        title="Capabilities and release gates"
        description="Versions come from the running code."
      >
        <Table
          caption="Engine capabilities, versions, provisional gates and status"
          captionHidden
          head={["Capability", "Version", "Gate (provisional)", "Unlocks", "Status", "Waits on"]}
        >
          {ENGINE_CAPABILITIES.map((c) => (
            <tr key={c.id}>
              <Th>
                <span className="flex flex-col">
                  {c.name}
                  <span className="text-xs font-normal text-ink-muted">{c.id}</span>
                </span>
              </Th>
              <Td>
                <code className="text-xs">{c.version}</code>
              </Td>
              <Td>{c.gate}</Td>
              <Td>{c.unlocks}</Td>
              <Td>
                <span className="flex flex-col items-start gap-1">
                  <Badge tone="warning">
                    {c.status === "not_met" ? "Gate not met" : "Not measured"}
                  </Badge>
                  {c.humanReviewedEvidence ? null : (
                    <span className="text-xs text-ink-muted">No human-reviewed set yet</span>
                  )}
                </span>
              </Td>
              <Td>{c.waitsOn.join("; ")}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
      <Panel
        title="Failed or uncertain solutions"
        description="Abstentions and unverified answers on content in the pipeline."
      >
        <p className="text-sm text-ink-muted">
          Not available yet: the engine is not run on pipeline content until the internal engine
          service exists (planned with question management, PF-5). Nothing is shown rather than
          figures from development sets.
        </p>
      </Panel>
    </div>
  );
}
