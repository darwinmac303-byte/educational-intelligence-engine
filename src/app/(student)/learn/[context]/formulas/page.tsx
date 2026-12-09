import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { contextFromSlug, requireStudent } from "@/server/student/context";

export const metadata: Metadata = { title: "Formulas" };

/** Formula sheets: honestly empty until entries pass human review. */
export default async function FormulasPage({ params }: PageProps<"/learn/[context]/formulas">) {
  const { context: slug } = await params;
  const session = await requireStudent(`/learn/${slug}/formulas`);
  const ctx = contextFromSlug(session, slug);
  if (!ctx) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={`Learn · ${ctx.label}`} title="Formula sheets" />
      <EmptyState
        icon="file"
        title="Formula sheets are not available yet"
        action={
          <LinkButton href={`/learn/${ctx.slug}`} variant="secondary">
            Back to Learn
          </LinkButton>
        }
      >
        EIE&apos;s formula entries are drafts that have not been reviewed by subject experts. They
        will appear here, with their sources and conditions of validity, once two reviewers approve
        them.
      </EmptyState>
    </div>
  );
}
