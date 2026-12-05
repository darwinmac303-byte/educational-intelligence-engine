import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { Table, Td, Th } from "@/components/ui/Table";
import { notFound } from "next/navigation";
import { can } from "@/server/authz";
import { canSeeIntake, listMaterialUploads } from "@/server/intake";
import { createUserClient } from "@/server/supabase/server";
import { guardAdminPage } from "../guard";
import { formatBytes, PROVENANCE_LABEL, STATUS_TEXT } from "./labels";
import { UploadForm } from "./UploadForm";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const client = await createUserClient();
  const staff = await guardAdminPage(client, "admin.access", "/admin/library");
  if (!canSeeIntake(staff.access)) notFound();
  const mayUpload = can(staff.access, "uploads.create");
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

      {mayUpload ? (
        <Panel
          title="Upload a document"
          description="PDF, plain text or Markdown, up to 50 MB. The type is checked from the file's bytes."
        >
          <UploadForm />
        </Panel>
      ) : null}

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
