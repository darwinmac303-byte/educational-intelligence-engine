import type { ReactNode } from "react";
import { SettingsNav } from "@/components/student/SettingsNav";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs font-semibold tracking-wider text-brand uppercase">Settings</p>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13rem_1fr] lg:gap-10">
        <SettingsNav />
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}
