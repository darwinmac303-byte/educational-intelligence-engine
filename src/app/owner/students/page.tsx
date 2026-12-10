import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Table, Td, Th } from "@/components/ui/Table";
import {
  listStudents,
  parseStudentQuery,
  STUDENT_PAGE_SIZE,
  type StudentQuery,
} from "@/server/owner";
import { createUserClient } from "@/server/supabase/server";
import { formatDateTime } from "../format";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const client = await createUserClient();
  await guardAdminPage(client, "students.read_detail", "/owner/students");
  const query = parseStudentQuery(await searchParams);
  const list = await listStudents(client, query);
  const filtered = Boolean(query.q || query.status || query.kind);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="People"
        title="Students"
        description="Student accounts only (staff are listed under Administrators). Dates of birth, answers and scores are never shown here; opening a student is recorded in the audit log."
      />

      <form
        method="get"
        role="search"
        aria-label="Search students"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <div className="flex min-w-56 flex-1 flex-col gap-1">
          <label htmlFor="q" className="text-sm font-medium">
            Name or e-mail
          </label>
          <input
            id="q"
            name="q"
            type="search"
            maxLength={100}
            defaultValue={query.q}
            className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-sm"
          />
        </div>
        <Select
          id="status"
          label="Status"
          value={query.status}
          options={[
            ["", "Any"],
            ["active", "Active"],
            ["suspended", "Suspended"],
          ]}
        />
        <Select
          id="kind"
          label="Account type"
          value={query.kind}
          options={[
            ["", "Any"],
            ["synthetic", "Synthetic"],
            ["real", "Real"],
          ]}
        />
        <button
          type="submit"
          className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-on-strong hover:bg-brand-strong"
        >
          Search
        </button>
        {filtered ? (
          <Link
            href="/owner/students"
            className="min-h-11 content-center px-2 text-sm font-medium text-brand hover:underline"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {!list.ok ? (
        <Notice tone="error">{list.error.message}</Notice>
      ) : list.value.rows.length === 0 ? (
        <EmptyState
          icon="users"
          title={filtered ? "No student matches this search" : "No student accounts yet"}
        >
          {filtered
            ? "Try part of the name or e-mail address, or clear the filters."
            : "Registration is closed. Synthetic student accounts are created with the provisioning script."}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {list.value.total.toLocaleString("en-IN")}{" "}
            {list.value.total === 1 ? "student" : "students"}
            {filtered ? " match" : ""}
          </p>
          <Table
            caption="Student accounts"
            captionHidden
            head={["Student", "Type", "Exam tracks", "Class", "Status", "Last sign-in"]}
          >
            {list.value.rows.map((s) => (
              <tr key={s.id}>
                <Th>
                  <Link
                    href={`/owner/students/${s.id}`}
                    className="font-semibold text-brand hover:underline"
                  >
                    {s.display_name ?? "Unnamed student"}
                  </Link>
                  <span className="block text-xs font-normal text-ink-muted">{s.email}</span>
                </Th>
                <Td>
                  <Badge tone={s.is_synthetic ? "neutral" : "accent"}>
                    {s.is_synthetic ? "Synthetic" : "Real"}
                  </Badge>
                </Td>
                <Td>{s.tracks.length ? s.tracks.join(", ") : "Not chosen"}</Td>
                <Td>{s.class_level ?? "—"}</Td>
                <Td>
                  <Badge tone={s.account_status === "active" ? "success" : "danger"}>
                    {s.account_status === "active" ? "Active" : "Suspended"}
                  </Badge>
                  {!s.confirmed ? (
                    <span className="block text-xs text-ink-muted">E-mail unconfirmed</span>
                  ) : null}
                </Td>
                <Td>{formatDateTime(s.last_sign_in_at)}</Td>
              </tr>
            ))}
          </Table>
          <Pager query={query} total={list.value.total} />
        </>
      )}
    </div>
  );
}

function Select({
  id,
  label,
  value,
  options,
}: {
  id: string;
  label: string;
  value: string | undefined;
  options: readonly (readonly [string, string])[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={id}
        defaultValue={value ?? ""}
        className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-sm"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

function Pager({ query, total }: { query: StudentQuery; total: number }) {
  const pages = Math.max(1, Math.ceil(total / STUDENT_PAGE_SIZE));
  if (pages === 1) return null;
  const href = (page: number) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (query.status) p.set("status", query.status);
    if (query.kind) p.set("kind", query.kind);
    p.set("page", String(page));
    return `/owner/students?${p.toString()}`;
  };
  return (
    <nav aria-label="Pages" className="flex items-center justify-between text-sm">
      {query.page > 1 ? (
        <Link href={href(query.page - 1)} className="font-semibold text-brand hover:underline">
          Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="text-ink-muted">
        Page {query.page} of {pages}
      </span>
      {query.page < pages ? (
        <Link href={href(query.page + 1)} className="font-semibold text-brand hover:underline">
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
