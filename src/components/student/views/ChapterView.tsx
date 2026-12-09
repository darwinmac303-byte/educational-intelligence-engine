import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { LinkButton } from "@/components/ui/LinkButton";
import type { ChapterEvidence } from "@/lib/student/evidence";
import { EvidenceMeter } from "../EvidenceMeter";
import { SubjectMark } from "../SubjectMark";
import { Tag } from "../Tag";

export type ChapterTab = "overview" | "notes" | "formulas";

export type ChapterViewProps = {
  readonly basePath: string;
  readonly contextLabel: string;
  readonly learnHref: string;
  readonly subject: { readonly code: string; readonly name: string; readonly href: string };
  readonly chapter: {
    readonly code: string;
    readonly name: string;
    readonly unitName: string;
    readonly topics: readonly { readonly code: string; readonly name: string }[];
  };
  readonly draftSyllabus: string | null;
  readonly evidence: ChapterEvidence;
  readonly answered: number;
  readonly correct: number;
  readonly history: readonly {
    readonly id: string;
    readonly href: string;
    readonly label: string;
    readonly when: string;
    readonly score: string;
  }[];
  readonly practice: ReactNode;
  readonly testHref: string | null;
  readonly tab: ChapterTab;
};

const TABS: readonly { key: ChapterTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "notes", label: "Notes" },
  { key: "formulas", label: "Formulas" },
];

/** S-08: one chapter in one study context. */
export function ChapterView(p: ChapterViewProps) {
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href={p.learnHref} className="hover:text-ink hover:underline">
              Learn
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={p.subject.href} className="hover:text-ink hover:underline">
              {p.subject.name}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink">
            {p.chapter.name}
          </li>
        </ol>
      </nav>

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SubjectMark code={p.subject.code} name={p.subject.name} />
          <span className="text-sm text-ink-muted">· {p.chapter.unitName}</span>
          {p.draftSyllabus ? (
            <Tag
              tone="warning"
              title={`From ${p.draftSyllabus}, not yet confirmed against the official documents.`}
            >
              Draft syllabus
            </Tag>
          ) : null}
        </div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          {p.chapter.name}
        </h1>
        <p className="text-sm text-ink-muted">{p.contextLabel}</p>
      </header>

      <nav aria-label="Chapter sections" className="flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "overview" ? p.basePath : `${p.basePath}?tab=${t.key}`}
            aria-current={p.tab === t.key ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold ${
              p.tab === t.key
                ? "border-brand text-brand"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {p.tab === "notes" ? (
        <EmptyState icon="book" title="Notes are not available yet">
          Chapter notes are shown only after two subject experts have reviewed them. None have been
          reviewed yet, so EIE shows nothing rather than unreviewed text.
        </EmptyState>
      ) : p.tab === "formulas" ? (
        <EmptyState icon="file" title="Formulas are not available yet">
          Formula entries exist as drafts and have not passed human review, so they are not shown to
          students yet.
        </EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <section
              aria-labelledby="evidence-h"
              className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5"
            >
              <h2 id="evidence-h" className="text-base font-semibold text-ink">
                Your evidence
              </h2>
              <EvidenceMeter evidence={p.evidence} />
              <p className="text-sm text-ink-muted">
                {p.answered === 0
                  ? "You have not answered any questions in this chapter yet."
                  : `${p.correct} of ${p.answered} answers right so far (every attempt counts here; the analysis uses first attempts only).`}
              </p>
              <div className="flex flex-wrap gap-2">
                {p.practice}
                {p.testHref ? (
                  <LinkButton href={p.testHref} variant="secondary">
                    Chapter test
                  </LinkButton>
                ) : null}
              </div>
            </section>

            <section aria-labelledby="history-h" className="flex flex-col gap-3">
              <h2 id="history-h" className="text-base font-semibold text-ink">
                History in this chapter
              </h2>
              {p.history.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  No practice sets or tests for this chapter yet.
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                  {p.history.map((h) => (
                    <li key={h.id}>
                      <Link
                        href={h.href}
                        className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-surface-muted"
                      >
                        <span className="flex flex-col">
                          <span className="font-medium text-ink">{h.label}</span>
                          <span className="text-xs text-ink-muted">{h.when}</span>
                        </span>
                        <span className="tabular text-sm font-semibold text-ink">{h.score}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section
            aria-labelledby="scope-h"
            className="flex h-fit flex-col gap-3 rounded-2xl border border-line bg-surface p-5"
          >
            <h2 id="scope-h" className="text-base font-semibold text-ink">
              In the syllabus
            </h2>
            {p.chapter.topics.length === 0 ? (
              <p className="text-sm text-ink-muted">
                The syllabus lists no separate topics for this chapter.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {p.chapter.topics.map((t) => (
                  <li key={t.code}>
                    <Link
                      href={`${p.basePath}/${t.code}`}
                      className="flex min-h-10 items-center justify-between gap-2 rounded-lg px-2 text-sm text-ink hover:bg-surface-muted"
                    >
                      {t.name}
                      <Icon name="chevronRight" className="h-4 w-4 text-ink-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-ink-muted">
              Topic names come from the syllabus. No difficulty or weightage is shown: neither is
              calibrated yet.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
