import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { readTheme, requireStudent } from "@/server/student/context";
import { setThemeAction } from "../../shell-actions";

export const metadata: Metadata = { title: "Appearance" };

const OPTIONS = [
  { value: "light", label: "Light", detail: "Warm paper background." },
  { value: "dark", label: "Dark", detail: "Easier on the eyes at night." },
  {
    value: "system",
    label: "Match this device",
    detail: "Follows your phone or computer setting.",
  },
] as const;

export default async function AppearanceSettings({
  searchParams,
}: PageProps<"/settings/appearance">) {
  await requireStudent("/settings/appearance");
  const [theme, sp] = await Promise.all([readTheme(), searchParams]);
  return (
    <>
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Appearance
      </h1>
      {sp.saved ? <Notice tone="info">Saved for this browser.</Notice> : null}
      <form
        action={setThemeAction}
        className="flex max-w-md flex-col gap-4 rounded-2xl border border-line bg-surface p-5"
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">Theme</legend>
          {OPTIONS.map((o) => (
            <label
              key={o.value}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-strong p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
            >
              <input
                type="radio"
                name="theme"
                value={o.value}
                defaultChecked={theme === o.value}
                className="mt-1 h-4 w-4 accent-brand"
              />
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-ink">{o.label}</span>
                <span className="text-xs text-ink-muted">{o.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div>
          <Button type="submit">Save</Button>
        </div>
      </form>
    </>
  );
}
