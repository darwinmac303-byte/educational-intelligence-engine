import Link from "next/link";
import { EvidenceMeter } from "@/components/student/EvidenceMeter";
import { NextStepCard } from "@/components/student/NextStepCard";
import { WeekRhythmView } from "@/components/student/WeekRhythmView";
import { PageHeader } from "@/components/ui/PageHeader";
import { chapterEvidence } from "@/lib/student/evidence";
import { weekRhythm } from "@/lib/student/week";
import { requirePreviews } from "../_demo/enabled";

export const dynamic = "force-dynamic";

/** S-05 with demo activity: two study days this week and two demo chapters. */
export default function HomePreview() {
  requirePreviews();
  const now = new Date();
  const rhythm = weekRhythm([now, new Date(now.getTime() - 86_400_000)], now, 4);
  const chapters = [
    {
      name: "Motion (demo chapter)",
      evidence: chapterEvidence({ items: 9, sessions: 2, correct: 6 }),
    },
    {
      name: "Moles (demo chapter)",
      evidence: chapterEvidence({ items: 16, sessions: 3, correct: 12 }),
    },
  ];
  return (
    <main id="main" className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <PageHeader
        eyebrow="Home · Demo exam"
        title="Hello, Demo student"
        description="Preparing for a demo exam."
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <NextStepCard
          step={{
            kind: "continue_chapter",
            title: "Continue Motion (demo chapter)",
            reason:
              "You practised it yesterday and it still needs more answers before EIE can say anything about it.",
            href: "/preview/chapter",
            action: "Open chapter",
          }}
        />
        <section
          aria-labelledby="week-heading"
          className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5"
        >
          <h2 id="week-heading" className="text-base font-semibold text-ink">
            This week
          </h2>
          <WeekRhythmView rhythm={rhythm} />
          <p className="text-xs text-ink-muted">
            A study day is any day you answer a question. No streaks: a missed day costs nothing.
          </p>
        </section>
      </div>
      <section aria-labelledby="continue-heading" className="flex flex-col gap-3">
        <h2 id="continue-heading" className="text-base font-semibold text-ink">
          Continue learning
        </h2>
        <ul className="grid gap-3 lg:grid-cols-2">
          {chapters.map((c) => (
            <li key={c.name}>
              <Link
                href="/preview/chapter"
                className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
              >
                <span className="font-medium text-ink">{c.name}</span>
                <EvidenceMeter compact evidence={c.evidence} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
