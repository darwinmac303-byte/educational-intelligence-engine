import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { can } from "@/server/authz";
import { getStudent, type StudentDetail } from "@/server/owner";
import { createUserClient } from "@/server/supabase/server";
import { setStudentStatusAction } from "../../actions";
import { ActionForm } from "../../ActionForm";
import { formatDate, formatDateTime } from "../../format";
import { guardAdminPage } from "../../guard";

export const metadata: Metadata = { title: "Student" };

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await createUserClient();
  const { access } = await guardAdminPage(client, "students.read_detail", `/owner/students/${id}`);
  const student = await getStudent(client, id);
  if (!student.ok) {
    if (student.error.code === "not_found") notFound();
    return <Notice tone="error">{student.error.message}</Notice>;
  }
  const s = student.value;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/owner/students" className="text-sm font-medium text-brand hover:underline">
        ← All students
      </Link>
      <PageHeader
        eyebrow="Student account"
        title={s.display_name ?? "Unnamed student"}
        description={s.email ?? undefined}
        actions={
          <>
            <Badge tone={s.is_synthetic ? "neutral" : "accent"}>
              {s.is_synthetic ? "Synthetic" : "Real"}
            </Badge>
            <Badge tone={s.account_status === "active" ? "success" : "danger"}>
              {s.account_status === "active" ? "Active" : "Suspended"}
            </Badge>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Account">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <Row label="Created" value={formatDateTime(s.created_at)} />
            <Row label="Last sign-in" value={formatDateTime(s.last_sign_in_at)} />
            <Row label="E-mail confirmed" value={s.confirmed ? "Yes" : "No"} />
            <Row label="Onboarding" value={s.onboarded ? "Completed" : "Not completed"} />
            <Row label="Class" value={s.class_level ?? "Not set"} />
            <Row
              label="Minor"
              value={s.is_minor === null ? "Unknown (no date of birth)" : s.is_minor ? "Yes" : "No"}
            />
          </dl>
        </Panel>

        <Panel
          title="Examination context"
          description="Each track is separate; the primary one is the student's current context."
        >
          {s.enrollments.length === 0 ? (
            <p className="text-sm text-ink-muted">No exam chosen yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {s.enrollments.map((e) => (
                <li
                  key={e.track_code}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <span className="font-medium text-ink">{e.track_name}</span>
                  <span className="flex items-center gap-2 text-ink-muted">
                    {e.target_year ? `Target ${e.target_year}` : null}
                    {e.is_primary ? <Badge tone="brand">Current</Badge> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Activity"
          description="Counts only. Answers, scores and results stay private to the student."
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <Row label="Practice sessions" value={s.attempts.practice.toLocaleString("en-IN")} />
            <Row label="Tests" value={s.attempts.exam.toLocaleString("en-IN")} />
            <Row label="Submitted" value={s.attempts.submitted.toLocaleString("en-IN")} />
            <Row label="Last started" value={formatDateTime(s.attempts.last_started_at)} />
          </dl>
        </Panel>

        <Panel title="Access">
          {can(access, "students.manage_access") ? (
            <StatusForm student={s} />
          ) : (
            <p className="text-sm text-ink-muted">
              Your role can view this account but not change its access.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </>
  );
}

function StatusForm({ student: s }: { student: StudentDetail }) {
  if (s.account_status === "suspended") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink">
          Suspended {formatDate(s.status_changed_at)}
          {s.status_reason ? `: ${s.status_reason}` : ""}
        </p>
        <ActionForm
          action={setStudentStatusAction}
          label="Reactivate account"
          submit="Reactivate account"
          variant="secondary"
        >
          <input type="hidden" name="userId" value={s.id} />
          <input type="hidden" name="status" value="active" />
        </ActionForm>
      </div>
    );
  }
  return (
    <ActionForm
      action={setStudentStatusAction}
      label="Suspend account"
      submit="Suspend account"
      variant="danger"
    >
      <input type="hidden" name="userId" value={s.id} />
      <input type="hidden" name="status" value="suspended" />
      <p className="text-sm text-ink-muted">
        Suspending blocks sign-in and ends every current session. It can be undone here. Use it only
        for a clear reason; the reason is stored in the audit log.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor="reason" className="text-sm font-medium">
          Reason (required)
        </label>
        <textarea
          id="reason"
          name="reason"
          required
          minLength={3}
          maxLength={500}
          rows={3}
          className="rounded-md border border-line-strong bg-surface px-3 py-2 text-sm"
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" value="yes" required className="mt-1 h-4 w-4" />
        <span>I understand this signs the student out everywhere and blocks sign-in.</span>
      </label>
    </ActionForm>
  );
}
