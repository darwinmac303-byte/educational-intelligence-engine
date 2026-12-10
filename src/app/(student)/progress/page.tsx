import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireStudent } from "@/server/student/context";

/** Progress opens in the current study context. */
export default async function ProgressIndex() {
  const session = await requireStudent("/progress");
  if (session.current) redirect(`/progress/${session.current.slug}`);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Progress" title="Progress" />
      <EmptyState
        icon="chart"
        title="Not enough attempts yet"
        action={<LinkButton href="/onboarding">Set up your study plan</LinkButton>}
      >
        Choose your exam and practise; your progress appears here.
      </EmptyState>
    </div>
  );
}
