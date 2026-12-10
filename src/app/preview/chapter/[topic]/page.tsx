import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { requirePreviews } from "../../_demo/enabled";

export default function TopicPreview() {
  requirePreviews();
  return (
    <main id="main" className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <EmptyState icon="book" title="Demo topic">
        A topic page lists the topic&apos;s practice and notes. There is no content in the preview.{" "}
        <Link href="/preview/chapter" className="underline">
          Back to the chapter
        </Link>
      </EmptyState>
    </main>
  );
}
