import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "EIE", template: "%s · EIE" },
  description: "Exam preparation for CBSE, JEE Main, JEE Advanced and NEET.",
};

/**
 * Root layout: document and skip link only. Each surface (public, student,
 * admin) has its own layout, navigation and guard
 * (docs/architecture/PLATFORM_ARCHITECTURE.md §2.1).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-surface focus:p-2"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
