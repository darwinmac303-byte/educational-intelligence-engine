import { PracticeRunner } from "@/components/student/runner/PracticeRunner";
import { DEMO_KEYS, demoAttempt } from "../_demo/demo-data";
import { requirePreviews } from "../_demo/enabled";

export const dynamic = "force-dynamic";

export default function PracticePreview() {
  requirePreviews();
  return (
    <PracticeRunner
      attempt={demoAttempt("practice", new Date())}
      demo={{ keys: DEMO_KEYS, resultHref: "/preview?done=practice", exitHref: "/preview" }}
    />
  );
}
