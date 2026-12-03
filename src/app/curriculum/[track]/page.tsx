import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { StatusBadge } from "@/components/curriculum/StatusBadge";
import { getTrackSyllabus } from "@/server/curriculum";
import { createUserClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Syllabus" };

function classLabel(level: string | null): string {
  if (level === null) return "Class not specified by the official syllabus";
  return level === "dropper" ? "Dropper" : `Class ${level}`;
}

export default async function TrackSyllabusPage({
  params,
  searchParams,
}: PageProps<"/curriculum/[track]">) {
  const { track } = await params;
  const { version } = await searchParams;
  const result = await getTrackSyllabus(
    await createUserClient(),
    track,
    typeof version === "string" ? version : null,
  );

  if (!result.ok) {
    return (
      <div className="flex flex-col gap-4">
        <Link href="/curriculum" className="text-sm underline">
          ← All tracks
        </Link>
        <Notice tone="error">{result.error.message}</Notice>
      </div>
    );
  }
  const s = result.value;

  return (
    <div className="flex flex-col gap-5">
      <Link href="/curriculum" className="text-sm underline">
        ← All tracks
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">
          {s.track.name} · {s.version.examCycle}
        </h1>
        <StatusBadge status={s.version.status} />
      </div>
      <p className="text-sm text-ink-muted">
        {s.counts.units} units, {s.counts.chapters} chapters, {s.counts.topics} topic entries.
      </p>
      {s.version.knownGaps.length > 0 ? (
        <section aria-labelledby="gaps" className="rounded-md border border-line bg-surface p-4">
          <h2 id="gaps" className="mb-2 font-semibold">
            Known gaps
          </h2>
          <ul className="list-disc pl-5 text-sm">
            {s.version.knownGaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {s.subjects.map((subject) => (
        <section key={subject.code} aria-labelledby={`subject-${subject.code}`}>
          <h2 id={`subject-${subject.code}`} className="mb-2 text-xl font-semibold">
            {subject.name}
          </h2>
          {subject.classes.map((group) => (
            <div key={group.classLevel ?? "none"} className="mb-3">
              <h3 className="mb-1 text-sm font-semibold text-ink-muted">
                {classLabel(group.classLevel)}
              </h3>
              <ul className="flex flex-col gap-1">
                {group.units.map((unit) => (
                  <li key={unit.code}>
                    <details className="rounded-md border border-line bg-surface px-3 py-2">
                      <summary className="cursor-pointer font-medium">{unit.name}</summary>
                      <ul className="mt-2 flex flex-col gap-2 pl-2">
                        {unit.chapters.map((chapter) => (
                          <li key={chapter.code}>
                            <p className="font-medium">{chapter.name}</p>
                            {chapter.source ? (
                              <p className="text-xs text-ink-muted">
                                Source: {chapter.source.code}
                                {chapter.source.page ? `, page ${chapter.source.page}` : ""}
                              </p>
                            ) : null}
                            {chapter.topics.length > 0 ? (
                              <ul className="mt-1 list-disc pl-5 text-sm">
                                {chapter.topics.map((topic) => (
                                  <li key={topic.code}>{topic.name}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-sm text-ink-muted">No topics listed.</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      <section aria-labelledby="sources">
        <h2 id="sources" className="mb-2 text-lg font-semibold">
          Official sources
        </h2>
        <ul className="flex flex-col gap-1 text-sm">
          {s.sources.map((src) => (
            <li key={src.code}>
              {src.url ? (
                <a href={src.url} className="underline" rel="noopener noreferrer">
                  {src.title}
                </a>
              ) : (
                src.title
              )}{" "}
              · {src.publisher}
              {src.retrievedOn ? ` · retrieved ${src.retrievedOn}` : ""}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
