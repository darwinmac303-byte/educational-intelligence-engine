import { ScoreSummary, SubjectTable, TimeList } from "@/components/student/outcome/OutcomeSections";
import { Tag } from "@/components/student/Tag";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { PRACTICE_FORMAT_DETAIL, PRACTICE_FORMAT_LABEL } from "@/lib/student/content-label";
import { demoResult } from "../_demo/demo-data";
import { requirePreviews } from "../_demo/enabled";

export const dynamic = "force-dynamic";

/** S-19 with a fixed demo outcome (whatever was answered in the exam preview is not used). */
export default function ResultPreview() {
  requirePreviews();
  const a = demoResult(new Date());
  return (
    <main id="main" className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6">
      <PageHeader
        eyebrow="Test result · demo"
        title="Demo timed test"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>A fixed demo outcome, not your answers.</span>
            <Tag tone="accent" title={PRACTICE_FORMAT_DETAIL}>
              {PRACTICE_FORMAT_LABEL}
            </Tag>
          </span>
        }
        actions={
          <LinkButton href="/preview" variant="secondary">
            All previews
          </LinkButton>
        }
      />
      <ScoreSummary attempt={a} />
      <SubjectTable attempt={a} />
      <TimeList attempt={a} />
      <p className="text-xs text-ink-muted">
        EIE does not show ranks, percentiles or predicted scores: there is no validated basis for
        them.
      </p>
    </main>
  );
}
