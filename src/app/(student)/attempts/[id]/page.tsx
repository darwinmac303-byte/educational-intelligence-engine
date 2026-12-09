import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ExamRunner } from "@/components/student/runner/ExamRunner";
import { PracticeRunner } from "@/components/student/runner/PracticeRunner";
import { getAttempt } from "@/server/exams";
import { requireStudent } from "@/server/student/context";
import { attemptTitle } from "@/server/student/titles";

export const metadata: Metadata = { title: "Attempt" };

/** The runner (focus mode). Closed attempts go to their summary or result. */
export default async function AttemptPage({ params }: PageProps<"/attempts/[id]">) {
  const { id } = await params;
  const session = await requireStudent(`/attempts/${id}`);
  const attempt = await getAttempt(session.client, id);
  if (!attempt.ok) notFound();
  const a = attempt.value;
  if (a.status !== "in_progress")
    redirect(`/attempts/${a.id}/${a.mode === "exam" ? "result" : "summary"}`);
  const view = { ...a, title: await attemptTitle(session.client, a) };
  return a.mode === "exam" ? <ExamRunner attempt={view} /> : <PracticeRunner attempt={view} />;
}
