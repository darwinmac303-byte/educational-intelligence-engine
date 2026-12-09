import { ChapterView, type ChapterTab } from "@/components/student/views/ChapterView";
import { Button } from "@/components/ui/Button";
import { chapterEvidence } from "@/lib/student/evidence";
import { requirePreviews } from "../_demo/enabled";

const TABS: readonly ChapterTab[] = ["overview", "notes", "formulas"];

/** S-08 with demo numbers: 9 answers over 2 sessions, so evidence is still building. */
export default async function ChapterPreview({ searchParams }: PageProps<"/preview/chapter">) {
  requirePreviews();
  const sp = await searchParams;
  const tab = TABS.find((t) => t === sp.tab) ?? "overview";
  return (
    <main id="main" className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <ChapterView
        basePath="/preview/chapter"
        contextLabel="Demo exam"
        learnHref="/preview"
        subject={{ code: "physics", name: "Physics", href: "/preview" }}
        chapter={{
          code: "demo-motion",
          name: "Motion (demo chapter)",
          unitName: "Demo unit",
          topics: [
            { code: "speed", name: "Speed and velocity (demo topic)" },
            { code: "acceleration", name: "Acceleration (demo topic)" },
          ],
        }}
        draftSyllabus={null}
        evidence={chapterEvidence({ items: 9, sessions: 2, correct: 6 })}
        answered={9}
        correct={6}
        history={[
          {
            id: "h1",
            href: "/preview/result",
            label: "Practice · Motion (demo)",
            when: "Demo date",
            score: "4 / 5",
          },
          {
            id: "h2",
            href: "/preview/result",
            label: "Practice · Motion (demo)",
            when: "Demo date",
            score: "2 / 4",
          },
        ]}
        practice={
          <form action="/preview/practice">
            <Button type="submit">Practise this chapter</Button>
          </form>
        }
        testHref="/preview/exam"
        tab={tab}
      />
    </main>
  );
}
