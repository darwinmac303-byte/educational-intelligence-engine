import type { Metadata } from "next";
import { SelectField } from "@/components/student/SelectField";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { CLASS_OPTIONS } from "@/lib/student/contexts";
import { requireStudent } from "@/server/student/context";
import { updateProfileAction } from "../actions";

export const metadata: Metadata = { title: "Profile" };

const ERRORS: Record<string, string> = {
  invalid_input: "Some details were not valid. Please check and try again.",
};

export default async function ProfileSettings({ searchParams }: PageProps<"/settings/profile">) {
  const session = await requireStudent("/settings/profile");
  const sp = await searchParams;
  const p = session.profile;
  const hasCbse = session.enrollments.some((e) => e.trackCode === "CBSE");
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Profile
      </h1>
      {sp.saved ? <Notice tone="info">Saved.</Notice> : null}
      {typeof sp.error === "string" ? (
        <Notice tone="error">{ERRORS[sp.error] ?? "Could not save. Please try again."}</Notice>
      ) : null}
      <form
        action={updateProfileAction}
        className="flex max-w-md flex-col gap-4 rounded-2xl border border-line bg-surface p-5"
      >
        <Field
          label="Your name"
          name="displayName"
          defaultValue={p?.displayName ?? ""}
          maxLength={80}
          autoComplete="name"
        />
        <SelectField
          label="Class"
          name="classLevel"
          defaultValue={p?.classLevel ?? ""}
          hint={hasCbse ? "Your CBSE chapters follow this class." : undefined}
        >
          <option value="">Not set</option>
          {CLASS_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
        <div>
          <Button type="submit">Save profile</Button>
        </div>
      </form>
      <p className="text-sm text-ink-muted">
        Signed in as {session.email ?? "an account without an email address"}.
      </p>
    </>
  );
}
