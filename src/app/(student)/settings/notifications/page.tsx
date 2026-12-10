import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireStudent } from "@/server/student/context";

export const metadata: Metadata = { title: "Notifications" };

/** Honest state: there is no notification service yet, so there is nothing to switch on or off. */
export default async function NotificationSettings() {
  await requireStudent("/settings/notifications");
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Notifications
      </h1>
      <EmptyState icon="bell" title="No notifications yet">
        EIE does not send email, SMS or push notifications yet. Your unfinished practice and tests
        are shown on Home instead. When reminders arrive, you will choose them here, and they will
        be off until you turn them on.
      </EmptyState>
    </>
  );
}
