import type { IconName } from "@/components/ui/Icon";

export type SettingsSection = {
  readonly href: string;
  readonly label: string;
  readonly description: string;
  readonly icon: IconName;
};

/** Settings sections (S-26). Items marked device-only in their pages are kept in this browser until the Stage 7 tables exist. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { href: "/settings/profile", label: "Profile", description: "Your name and class", icon: "user" },
  {
    href: "/settings/exams",
    label: "Exams",
    description: "The exams you prepare for and your current one",
    icon: "target",
  },
  {
    href: "/settings/study",
    label: "Study",
    description: "Your weekly study target",
    icon: "clock",
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    description: "Reminders and messages",
    icon: "bell",
  },
  {
    href: "/settings/appearance",
    label: "Appearance",
    description: "Light or dark theme",
    icon: "sun",
  },
  {
    href: "/settings/privacy",
    label: "Privacy and data",
    description: "What EIE stores and clearing this device",
    icon: "shield",
  },
  {
    href: "/settings/security",
    label: "Sign-in and security",
    description: "Sign out and your sign-in method",
    icon: "lock",
  },
];
