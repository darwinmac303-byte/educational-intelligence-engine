import type { NextStep } from "@/lib/student/next-step";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";

/** The one next step on Home, with the rule that chose it visible. */
export function NextStepCard({ step }: { step: NextStep }) {
  return (
    <section
      aria-labelledby="next-heading"
      className="relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-brand/30 bg-surface p-5 sm:p-6"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-brand" />
      <p className="text-xs font-semibold tracking-wider text-brand uppercase">Next step</p>
      <h2 id="next-heading" className="font-serif text-2xl font-semibold tracking-tight text-ink">
        {step.title}
      </h2>
      <p className="max-w-prose text-sm leading-6 text-ink-muted">{step.reason}</p>
      <div className="flex flex-wrap items-center gap-3">
        <LinkButton href={step.href}>
          {step.action} <Icon name="arrow" className="h-4 w-4" />
        </LinkButton>
        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer font-medium">How is this chosen?</summary>
          <p className="mt-2 max-w-md leading-5">
            A fixed rule, in order: resume an unfinished set or test; continue a chapter you
            practised in the last 14 days that still needs evidence; review recent mistakes; start
            the next chapter you have not practised. No AI model is involved.
          </p>
        </details>
      </div>
    </section>
  );
}
