import type { NavGroup } from "@/components/shell/nav";

/**
 * Student navigation. Only built pages are links; planned ones are shown as
 * such (PLATFORM_ARCHITECTURE §2.3, §6).
 */
export const STUDENT_NAV: readonly NavGroup[] = [
  {
    items: [
      { href: "/dashboard", label: "Home", icon: "home" },
      { href: "/curriculum", label: "Syllabus", icon: "book" },
      { href: "/practice", label: "Practice", icon: "target" },
      {
        href: "/progress",
        label: "Progress",
        icon: "chart",
        unavailable: { kind: "planned", note: "Planned in milestone PF-7" },
      },
      {
        href: "/mocks",
        label: "Mock exams",
        icon: "exam",
        unavailable: {
          kind: "blocked",
          note: "Needs confirmed exam patterns and the exam-configuration decision (ADR-033)",
        },
      },
    ],
  },
];
