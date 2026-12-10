import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { listAuditLog } from "@/server/admin";
import { createUserClient } from "@/server/supabase/server";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Audit log" };

const fmt = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; entity?: string }>;
}) {
  const client = await createUserClient();
  await guardAdminPage(client, "audit.read", "/owner/audit");
  const params = await searchParams;
  const page = await listAuditLog(client, params);

  const next = (before: number) => {
    const q = new URLSearchParams({ before: String(before) });
    if (params.entity) q.set("entity", params.entity);
    return `/owner/audit?${q.toString()}`;
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Platform"
        title="Audit log"
        description="Every role change, curriculum and content write, newest first. The log is append-only for everyone, including the owner. Entries about people are shown only to staff who manage roles."
      />
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="entity" className="text-sm font-medium">
            Filter by table
          </label>
          <input
            id="entity"
            name="entity"
            defaultValue={params.entity ?? ""}
            placeholder="e.g. chapters"
            pattern="[a-z_]{1,100}"
            className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-sm"
          />
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-on-strong hover:bg-brand-strong"
        >
          Apply
        </button>
        {params.entity || params.before ? (
          <Link
            href="/owner/audit"
            className="min-h-11 content-center px-2 text-sm font-medium text-brand"
          >
            Clear
          </Link>
        ) : null}
      </form>
      {!page.ok ? (
        <Notice tone="error">{page.error.message}</Notice>
      ) : page.value.entries.length === 0 ? (
        <EmptyState icon="database" title="No entries">
          Nothing in the log matches this view.
        </EmptyState>
      ) : (
        <Panel title="Entries" description="Times are India Standard Time.">
          <div className="flex flex-col gap-4">
            <Table
              caption="Audit log entries"
              captionHidden
              head={["When", "Action", "Record", "By", "Change"]}
            >
              {page.value.entries.map((e) => (
                <tr key={e.id}>
                  <Th>
                    <span className="tabular whitespace-nowrap">{fmt.format(new Date(e.at))}</span>
                  </Th>
                  <Td>
                    <code className="text-xs">{e.action}</code>
                  </Td>
                  <Td>
                    <span className="flex flex-col">
                      {e.entity}
                      {e.entityId ? (
                        <code className="text-xs text-ink-muted">{e.entityId.slice(0, 36)}</code>
                      ) : null}
                    </span>
                  </Td>
                  <Td>
                    {e.actorId ? (
                      <code className="text-xs">{e.actorId.slice(0, 8)}…</code>
                    ) : (
                      <span className="text-ink-muted">System</span>
                    )}
                  </Td>
                  <Td>
                    {e.before || e.after ? (
                      <details>
                        <summary className="cursor-pointer text-sm font-medium text-brand">
                          Show
                        </summary>
                        <pre className="mt-2 max-w-md overflow-x-auto rounded-lg bg-surface-muted p-3 text-xs">
                          {JSON.stringify({ before: e.before, after: e.after }, null, 2)}
                        </pre>
                      </details>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
            {page.value.nextBefore ? (
              <Link
                href={next(page.value.nextBefore)}
                className="self-start text-sm font-semibold text-brand"
              >
                Older entries
              </Link>
            ) : null}
          </div>
        </Panel>
      )}
    </div>
  );
}
