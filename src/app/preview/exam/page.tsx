import { ExamRunner } from "@/components/student/runner/ExamRunner";
import { DEMO_KEYS, demoAttempt } from "../_demo/demo-data";
import { requirePreviews } from "../_demo/enabled";

export const dynamic = "force-dynamic";

export default function ExamPreview() {
  requirePreviews();
  return (
    <ExamRunner
      attempt={demoAttempt("exam", new Date())}
      demo={{ keys: DEMO_KEYS, resultHref: "/preview/result", exitHref: "/preview" }}
    />
  );
}
