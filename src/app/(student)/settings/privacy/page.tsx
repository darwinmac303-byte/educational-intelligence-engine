import type { Metadata } from "next";
import { ClearDeviceData } from "@/components/student/ClearDeviceData";
import { requireStudent } from "@/server/student/context";

export const metadata: Metadata = { title: "Privacy and data" };

/** What EIE keeps, where, and what the student can do about it today. */
export default async function PrivacySettings() {
  await requireStudent("/settings/privacy");
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Privacy and data
      </h1>
      <section
        aria-labelledby="account-data"
        className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 id="account-data" className="text-base font-semibold text-ink">
          Stored with your account
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
          <li>Your name, class and sign-in email.</li>
          <li>The exams you chose and your target years.</li>
          <li>Your practice sets and tests: each answer, when you gave it, and the time spent.</li>
        </ul>
        <p className="text-sm text-ink-muted">
          Only you can read your answers. EIE shows no ads in practice, tests or lessons and uses no
          tracking tools.
        </p>
      </section>
      <section
        aria-labelledby="device-data"
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 id="device-data" className="text-base font-semibold text-ink">
          Stored only in this browser
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
          <li>Bookmarks and problem reports.</li>
          <li>Your weekly study target.</li>
          <li>Your theme choice.</li>
          <li>Answers saved while offline, until they reach EIE.</li>
        </ul>
        <ClearDeviceData />
        <p className="text-xs text-ink-muted">
          Answers waiting to be sent are not cleared, so no work is lost.
        </p>
      </section>
      <section
        aria-labelledby="requests"
        className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 id="requests" className="text-base font-semibold text-ink">
          Download or delete your data
        </h2>
        <p className="text-sm text-ink-muted">
          Downloading a copy of your data and deleting your account are not available in this
          development build yet.
        </p>
      </section>
    </>
  );
}
