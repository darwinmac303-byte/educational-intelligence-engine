import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { requirePreviews } from "./_demo/enabled";

const PREVIEWS = [
  {
    href: "/preview/home",
    label: "Home (S-05)",
    detail: "Next step, this week, continue learning.",
  },
  {
    href: "/preview/chapter",
    label: "Chapter (S-08)",
    detail: "Overview, evidence, practice and history.",
  },
  {
    href: "/preview/practice",
    label: "Practice runner (S-13)",
    detail: "Check each answer, see the key and explanation.",
  },
  {
    href: "/preview/exam",
    label: "Timed test runner (S-17)",
    detail: "Palette, mark for review, timer, submit.",
  },
  {
    href: "/preview/result",
    label: "Test result (S-19)",
    detail: "Score, subjects and time, with no rank or prediction.",
  },
];

export default async function PreviewIndex({ searchParams }: PageProps<"/preview">) {
  requirePreviews();
  const sp = await searchParams;
  return (
    <main id="main" className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <PageHeader
        eyebrow="Development previews"
        title="Student screens with demo data"
        description="These pages show the student interface with six simple synthetic demo questions. Nothing here is saved, and nothing is a real result."
      />
      {sp.done === "practice" ? (
        <p
          role="status"
          className="rounded-xl border border-brand bg-surface px-3 py-2 text-sm text-brand-strong"
        >
          Demo practice set finished. Nothing was saved.
        </p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {PREVIEWS.map((p) => (
          <li key={p.href}>
            <Link
              href={p.href}
              className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
            >
              <span className="font-semibold text-ink">{p.label}</span>
              <span className="text-sm text-ink-muted">{p.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
