import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/Icon";

const TRACKS = [
  { name: "CBSE", detail: "Board syllabus, class by class" },
  { name: "JEE Main", detail: "Its own pattern and marking" },
  { name: "JEE Advanced", detail: "Kept separate from JEE Main" },
  { name: "NEET (UG)", detail: "Its own syllabus and scheme" },
];

const PILLARS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "book",
    title: "Learn chapter by chapter",
    body: "Every track follows its own official syllabus, with sources cited and drafts labelled as drafts.",
  },
  {
    icon: "target",
    title: "Practise with server-side grading",
    body: "Your answers are graded on the server against a stored answer key, never by a model's guess, and the key is never sent to your device during a test.",
  },
  {
    icon: "chart",
    title: "See where you stand",
    body: "Progress and weak areas come from your own attempts. With too few attempts, we say so.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col gap-16">
      <section className="flex flex-col gap-6 pt-4 sm:pt-10">
        <p className="text-xs font-semibold tracking-wider text-brand uppercase">
          Educational Intelligence Engine
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          Prepare for your exam with a system built around how you learn.
        </h1>
        <p className="max-w-2xl text-lg leading-8 text-ink-muted">
          Four separate tracks, each with its own syllabus, pattern and marking scheme. This is an
          early development build: some features are not available yet, and it is not open for
          registration.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-on-strong hover:bg-brand-strong"
          >
            Sign in
            <Icon name="arrow" className="h-4 w-4" />
          </Link>
          <Link
            href="/curriculum"
            className="inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            Browse the syllabus
          </Link>
        </div>
      </section>

      <section aria-labelledby="tracks-heading" className="flex flex-col gap-4">
        <h2 id="tracks-heading" className="text-lg font-semibold">
          Four tracks, never mixed
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TRACKS.map((t) => (
            <li key={t.name} className="rounded-2xl border border-line bg-surface p-5">
              <p className="text-base font-semibold text-ink">{t.name}</p>
              <p className="text-sm text-ink-muted">{t.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading" className="text-lg font-semibold">
          How EIE works
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {PILLARS.map((p) => (
            <li
              key={p.title}
              className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Icon name={p.icon} />
              </span>
              <p className="text-base font-semibold text-ink">{p.title}</p>
              <p className="text-sm leading-6 text-ink-muted">{p.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
