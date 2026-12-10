import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * Permission-denied state inside the console (HTTP 403): the caller is
 * active staff, but their role does not include this section. Students and
 * signed-out visitors never see this page (404 and sign-in instead).
 */
export default function OwnerForbidden() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <EmptyState
        icon="lock"
        title="You do not have permission to open this section"
        action={
          <Link href="/owner" className="text-sm font-semibold text-brand hover:underline">
            Back to the overview
          </Link>
        }
      >
        Your role does not include it. The Owner assigns roles under Administrators; nobody can
        change their own.
      </EmptyState>
    </div>
  );
}
