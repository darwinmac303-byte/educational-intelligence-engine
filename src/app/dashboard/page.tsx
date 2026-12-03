import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { getTrackAnalysis } from "@/server/analytics";
import { CLASS_LEVELS, getOwnProfile, getSessionUser, listOwnEnrollments } from "@/server/auth";
import { listActiveTracks } from "@/server/curriculum";
import { createUserClient } from "@/server/supabase/server";
import { enrollAction, updateProfileAction } from "./actions";
import { AnalysisPanel } from "./AnalysisPanel";

export const metadata: Metadata = { title: "Dashboard" };

const NOTICES: Record<string, string> = {
  enrolled: "Exam track added.",
  profile: "Profile saved.",
};
const ERRORS: Record<string, string> = {
  invalid_input: "Some details were not valid. Please check and try again.",
  conflict: "You are already enrolled in that track.",
  internal: "Something went wrong. Please try again.",
};
const CLASS_LABELS: Record<(typeof CLASS_LEVELS)[number], string> = {
  "9": "Class 9",
  "10": "Class 10",
  "11": "Class 11",
  "12": "Class 12",
  dropper: "Dropper / repeat year",
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect("/login?next=/dashboard");

  const [profile, enrollments, tracks, params] = await Promise.all([
    getOwnProfile(client, user.value.id),
    listOwnEnrollments(client),
    listActiveTracks(client),
    searchParams,
  ]);

  const notice = params.notice ? NOTICES[params.notice] : undefined;
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.internal) : undefined;
  const enrolledIds = new Set(enrollments.ok ? enrollments.value.map((e) => e.trackId) : []);
  const availableTracks = tracks.ok ? tracks.value.filter((t) => !enrolledIds.has(t.id)) : [];
  const name = profile.ok ? profile.value.displayName : null;
  const analyses = await Promise.all(
    (enrollments.ok ? enrollments.value : []).map(async (e) => ({
      trackName: e.trackName,
      report: await getTrackAnalysis(client, e.trackCode),
    })),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{name ? `Welcome, ${name}` : "Welcome"}</h1>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="secondary">
            Sign out
          </Button>
        </form>
      </div>
      {notice ? <Notice tone="info">{notice}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <Card title="Your exam tracks">
        {!enrollments.ok ? (
          <Notice tone="error">{enrollments.error.message}</Notice>
        ) : enrollments.value.length === 0 ? (
          <p className="text-ink-muted">You haven&apos;t chosen an exam track yet.</p>
        ) : (
          <ul className="mb-4 flex flex-col gap-2">
            {enrollments.value.map((e) => (
              <li key={e.id} className="flex items-center gap-2">
                <span className="font-medium">{e.trackName}</span>
                {e.targetYear ? <span className="text-ink-muted">· {e.targetYear}</span> : null}
                {e.isPrimary ? (
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold">
                    Primary
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {availableTracks.length > 0 ? (
          <form action={enrollAction} className="mt-4 flex flex-col gap-3 sm:max-w-sm">
            <div className="flex flex-col gap-1">
              <label htmlFor="trackId" className="text-sm font-medium">
                Add an exam track
              </label>
              <select
                id="trackId"
                name="trackId"
                required
                className="min-h-11 rounded-md border border-line bg-surface px-3 py-2"
              >
                {availableTracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label="Target exam year (optional)"
              name="targetYear"
              type="number"
              min={2025}
              max={2100}
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isPrimary" className="h-5 w-5" />
              Make this my main track
            </label>
            <Button type="submit">Add track</Button>
          </form>
        ) : null}
      </Card>

      <Card title="Your profile">
        {profile.ok ? (
          <form action={updateProfileAction} className="flex flex-col gap-3 sm:max-w-sm">
            <Field
              label="Name"
              name="displayName"
              defaultValue={profile.value.displayName ?? ""}
              maxLength={80}
              autoComplete="name"
            />
            <div className="flex flex-col gap-1">
              <label htmlFor="classLevel" className="text-sm font-medium">
                Class
              </label>
              <select
                id="classLevel"
                name="classLevel"
                defaultValue={profile.value.classLevel ?? ""}
                className="min-h-11 rounded-md border border-line bg-surface px-3 py-2"
              >
                <option value="">Not set</option>
                {CLASS_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {CLASS_LABELS[level]}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit">Save profile</Button>
          </form>
        ) : (
          <Notice tone="error">{profile.error.message}</Notice>
        )}
      </Card>

      <Card title="Your progress">
        {analyses.length === 0 ? (
          <p className="text-ink-muted">
            Not enough attempts yet. Add an exam track to see your analysis.
          </p>
        ) : (
          <div className="flex flex-col gap-6">
            {analyses.map((a) =>
              a.report.ok ? (
                <AnalysisPanel key={a.trackName} trackName={a.trackName} report={a.report.value} />
              ) : (
                <Notice key={a.trackName} tone="error">
                  {a.report.error.message}
                </Notice>
              ),
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
