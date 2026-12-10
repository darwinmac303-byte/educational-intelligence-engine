import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { getAdminExamTracks } from "@/server/admin";
import { can } from "@/server/authz";
import { getCurriculum, type Curriculum } from "@/server/owner";
import { createUserClient } from "@/server/supabase/server";
import { confirmSyllabusAction } from "../actions";
import { ActionForm } from "../ActionForm";
import { formatDate, statusLabel } from "../format";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Curriculum" };

const VERSION_TONE: Record<string, BadgeTone> = {
  draft: "warning",
  confirmed: "success",
  superseded: "neutral",
  retired: "neutral",
};

/**
 * Curriculum by track (tracks are never mixed): syllabus versions with their
 * official sources, and the class → subject → unit → chapter → topic tree of
 * one version. Content comes only from the cited syllabus seeds; nothing is
 * authored here. Confirming a draft version is the Owner's decision.
 */
export default async function CurriculumPage({
  searchParams,
}: {
  searchParams: Promise<{ track?: string; version?: string }>;
}) {
  const client = await createUserClient();
  const { access } = await guardAdminPage(client, "curriculum.manage", "/owner/curriculum");
  const params = await searchParams;
  const tracks = await getAdminExamTracks(client);
  const trackList = tracks.ok ? tracks.value : [];
  const code = params.track ?? trackList[0]?.code ?? "CBSE";
  const data = await getCurriculum(client, code, params.version);
  if (!data.ok && data.error.code === "not_found") notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Curriculum & content"
        title="Curriculum"
        description="Each examination track has its own syllabus versions; nothing is shared between tracks unless a mapping says so. Draft versions are unconfirmed transcriptions of the official documents."
      />

      <nav aria-label="Examination tracks" className="flex flex-wrap gap-2">
        {trackList.map((t) => (
          <Link
            key={t.code}
            href={`/owner/curriculum?track=${t.code}`}
            aria-current={t.code === code ? "page" : undefined}
            className={`min-h-10 content-center rounded-full border px-4 text-sm font-semibold ${t.code === code ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface text-ink-muted hover:text-ink"}`}
          >
            {t.name}
          </Link>
        ))}
      </nav>
      {!tracks.ok ? <Notice tone="error">{tracks.error.message}</Notice> : null}

      {!data.ok ? (
        <Notice tone="error">{data.error.message}</Notice>
      ) : (
        <>
          <Versions data={data.value} canConfirm={can(access, "exams.configure")} />
          <Tree data={data.value} />
        </>
      )}
    </div>
  );
}

function Versions({ data, canConfirm }: { data: Curriculum; canConfirm: boolean }) {
  if (data.versions.length === 0) {
    return (
      <EmptyState icon="book" title={`No syllabus recorded for ${data.track.name}`}>
        A syllabus enters only from a cited official document, through the curriculum seed.
      </EmptyState>
    );
  }
  return (
    <Panel
      title="Syllabus versions"
      description="The version marked current is the one students see."
    >
      <ul className="divide-y divide-line">
        {data.versions.map((v) => (
          <li key={v.id} className="flex flex-col gap-2 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/owner/curriculum?track=${data.track.code}&version=${v.id}`}
                aria-current={v.id === data.selected ? "true" : undefined}
                className="font-semibold text-brand hover:underline"
              >
                {v.exam_cycle}
              </Link>
              <code className="text-xs text-ink-muted">{v.code}</code>
              <Badge tone={VERSION_TONE[v.status] ?? "neutral"}>{statusLabel(v.status)}</Badge>
              {v.is_current ? <Badge tone="brand">Current</Badge> : null}
              {v.confirmed_on ? (
                <span className="text-xs text-ink-muted">
                  Confirmed {formatDate(v.confirmed_on)}
                </span>
              ) : null}
            </div>
            {v.sources.length ? (
              <p className="text-xs text-ink-muted">
                Source: {v.sources.map((s) => s.title).join("; ")}
              </p>
            ) : (
              <p className="text-xs text-warning">No source document linked.</p>
            )}
            {v.known_gaps.length ? (
              <p className="text-xs text-ink-muted">Known gaps: {v.known_gaps.join("; ")}</p>
            ) : null}
            {v.status === "draft" && canConfirm ? (
              <details className="rounded-lg border border-line bg-surface-muted px-3 py-2">
                <summary className="cursor-pointer text-sm font-semibold text-ink">
                  Confirm this version…
                </summary>
                <div className="pt-3">
                  <ActionForm
                    action={confirmSyllabusAction}
                    label={`Confirm ${v.code}`}
                    submit="Confirm version"
                  >
                    <input type="hidden" name="versionId" value={v.id} />
                    <p className="text-sm text-ink-muted">
                      Confirm only after checking the transcription against the official document. A
                      confirmed version is frozen; any later correction needs a new version. Type{" "}
                      <code className="font-semibold text-ink">{v.code}</code> to confirm.
                    </p>
                    <label htmlFor={`typed-${v.id}`} className="sr-only">
                      Version code
                    </label>
                    <input
                      id={`typed-${v.id}`}
                      name="typedCode"
                      required
                      autoComplete="off"
                      className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-sm"
                    />
                  </ActionForm>
                </div>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Tree({ data }: { data: Curriculum }) {
  if (data.units.length === 0) {
    return (
      <EmptyState icon="layers" title="This version has no units yet">
        Units and chapters arrive from the official syllabus through the curriculum seed.
      </EmptyState>
    );
  }
  const groups = new Map<string, Curriculum["units"]>();
  for (const u of data.units) {
    const key = `${u.class_level ? `Class ${u.class_level}` : "All classes"} · ${u.subject_name}`;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  const chapters = data.units.reduce((n, u) => n + u.chapters.length, 0);
  const topics = data.units.reduce(
    (n, u) => n + u.chapters.reduce((m, c) => m + c.topics.length, 0),
    0,
  );
  return (
    <Panel
      title="Structure"
      description={`${data.units.length} units · ${chapters} chapters · ${topics} topics in this version.`}
    >
      <div className="flex flex-col gap-6">
        {[...groups.entries()].map(([label, units]) => (
          <section key={label} aria-label={label} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-ink">{label}</h3>
            <ul className="flex flex-col gap-2">
              {units.map((u) => (
                <li key={u.code}>
                  <details className="rounded-lg border border-line bg-surface">
                    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 text-sm">
                      <span className="font-medium text-ink">{u.name}</span>
                      <span className="shrink-0 text-xs text-ink-muted">
                        {u.chapters.length} chapters
                      </span>
                    </summary>
                    <ul className="divide-y divide-line border-t border-line">
                      {u.chapters.map((c) => (
                        <li key={c.code} className="flex flex-col gap-1 px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span
                              className={c.removed ? "text-ink-muted line-through" : "text-ink"}
                            >
                              {c.name}
                            </span>
                            {c.removed ? <Badge tone="neutral">Removed from syllabus</Badge> : null}
                            {c.weight !== null ? (
                              <span className="text-xs text-ink-muted">Weight {c.weight}</span>
                            ) : null}
                            <span className="text-xs text-ink-muted">
                              {c.topics.length} topics · {c.questions} questions
                            </span>
                          </div>
                          {c.topics.length ? (
                            <p className="text-xs leading-5 text-ink-muted">
                              {c.topics.map((t) => t.name).join(" · ")}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}
