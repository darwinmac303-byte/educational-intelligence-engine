import type { Metadata } from "next";
import { StudyTargetForm } from "@/components/student/StudyTargetForm";
import { requireStudent } from "@/server/student/context";

export const metadata: Metadata = { title: "Study" };

export default async function StudySettings() {
  await requireStudent("/settings/study");
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Study
      </h1>
      <p className="max-w-prose text-sm text-ink-muted">
        Choose how many days a week you aim to study. Home shows your week against this target.
      </p>
      <StudyTargetForm />
    </>
  );
}
