import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { listMaterialUploads } from "@/server/intake";
import { createUserClient } from "@/server/supabase/server";
import { ActionForm } from "../ActionForm";
import { guardAdminPage } from "../guard";
import { uploadAction } from "./actions";
import { formatBytes, PROVENANCE_LABEL, STATUS_TEXT } from "./labels";

export const metadata: Metadata = { title: "Library" };

const SELECT = "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base";

export default async function LibraryPage() {
  const client = await createUserClient();
  await guardAdminPage(client, "uploads.create", "/admin/library");
  const uploads = await listMaterialUploads(client);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Knowledge"
        title="Library"
        description={
          <>
            Documents staff have uploaded, kept privately with their hash and claimed provenance.
            Uploading approves nothing: a document waits for a rights record, extraction and two
            independent human approvals, and it never enters the Knowledge Layer from here.
          </>
        }
      />

      <Panel
        title="Upload a document"
        description="PDF, plain text or Markdown, up to 50 MB. The type is checked from the file's bytes."
      >
        <ActionForm action={uploadAction} label="Upload a document" submit="Upload">
          <div className="flex flex-col gap-1">
            <label htmlFor="file" className="text-sm font-medium">
              File
            </label>
            <input
              id="file"
              name="file"
              type="file"
              required
              accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
              className="text-sm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="provenance" className="text-sm font-medium">
                Provenance
              </label>
              <select id="provenance" name="provenance" className={SELECT} defaultValue="">
                <option value="" disabled>
                  Choose one
                </option>
                <option value="official">{PROVENANCE_LABEL.official}</option>
                <option value="third_party_unverified">
                  {PROVENANCE_LABEL.third_party_unverified}
                </option>
                <option value="owner_supplied_pending">
                  {PROVENANCE_LABEL.owner_supplied_pending}
                </option>
              </select>
            </div>
            <Field
              label="Where it came from (publisher, URL or person)"
              name="claimedSource"
              id="claimedSource"
              maxLength={500}
              required
            />
            <Field
              label="Publication date (optional)"
              name="publicationDate"
              id="publicationDate"
              type="date"
            />
            <Field
              label="Licence or terms as stated (optional)"
              name="claimedLicence"
              id="claimedLicence"
              maxLength={2000}
            />
          </div>
          <p className="text-sm text-ink-muted">
            Verified third-party is set later, during classification, and only with an item-by-item
            comparison against an official document. Publicly available does not mean free to reuse.
          </p>
        </ActionForm>
      </Panel>

      <Panel title="Uploaded documents">
        {!uploads.ok ? (
          <Notice tone="error">{uploads.error.message}</Notice>
        ) : uploads.value.length === 0 ? (
          <p className="text-sm text-ink-muted">Nothing has been uploaded yet.</p>
        ) : (
          <Table
            caption="Uploaded documents"
            head={["Document", "Provenance", "Status", "Size", "Uploaded"]}
          >
            {uploads.value.map((u) => (
              <tr key={u.id}>
                <Th>
                  <Link href={`/admin/library/${u.id}`} className="text-brand hover:underline">
                    {u.original_filename}
                  </Link>
                  <span className="block text-xs font-normal text-ink-muted">
                    {u.claimed_source}
                  </span>
                </Th>
                <Td>{u.classification ? PROVENANCE_LABEL[u.classification.provenance] : "—"}</Td>
                <Td>
                  <Badge tone={STATUS_TEXT[u.intake_status]?.tone ?? "neutral"}>
                    {STATUS_TEXT[u.intake_status]?.label ?? u.intake_status}
                  </Badge>
                </Td>
                <Td>{formatBytes(u.size_bytes)}</Td>
                <Td>
                  {new Date(u.created_at).toLocaleDateString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
