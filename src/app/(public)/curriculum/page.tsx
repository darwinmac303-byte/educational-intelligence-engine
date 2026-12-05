import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { StatusBadge } from "@/components/curriculum/StatusBadge";
import { listTrackSyllabi } from "@/server/curriculum";
import { createUserClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Curriculum" };

export default async function CurriculumPage() {
  const tracks = await listTrackSyllabi(await createUserClient());

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Curriculum</h1>
      <p className="text-ink-muted">
        Each exam track has its own syllabus, taken from its official documents. Draft syllabi are
        shown as extracted and have not yet been checked against the documents.
      </p>
      {!tracks.ok ? (
        <Notice tone="error">{tracks.error.message}</Notice>
      ) : tracks.value.length === 0 ? (
        <Notice tone="info">
          No exam track is open yet. Tracks open one at a time, once their syllabus has been checked
          against the official documents.
        </Notice>
      ) : (
        tracks.value.map((track) => (
          <Card key={track.code} title={track.name}>
            <p className="mb-2 text-sm text-ink-muted">{track.boardName}</p>
            {track.trackGaps.map((gap) => (
              <p key={gap} className="text-sm">
                {gap}
              </p>
            ))}
            <ul className="flex flex-col gap-2">
              {track.versions.map((v) => (
                <li key={v.code} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/curriculum/${track.code}${v.isCurrent ? "" : `?version=${v.code}`}`}
                    className="font-medium underline"
                  >
                    {v.examCycle}
                  </Link>
                  <StatusBadge status={v.status} />
                  {v.isCurrent ? <span className="text-xs text-ink-muted">current</span> : null}
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}
