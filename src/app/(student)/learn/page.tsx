import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireStudent } from "@/server/student/context";

/** Learn opens in the current study context. */
export default async function LearnIndex() {
  const session = await requireStudent("/learn");
  if (session.current) redirect(`/learn/${session.current.slug}`);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Learn" title="Learn" />
      <EmptyState
        icon="book"
        title="Choose your exam first"
        action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
      >
        Learn shows the chapters of the exam you are preparing for.
      </EmptyState>
    </div>
  );
}
