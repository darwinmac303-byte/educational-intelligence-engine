import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "EIE", template: "%s · EIE" },
  description: "Exam preparation for CBSE, JEE Main, JEE Advanced and NEET.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:p-2">
          Skip to content
        </a>
        <header className="border-b border-line bg-surface">
          <nav
            aria-label="Main"
            className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3"
          >
            <Link href="/" className="text-lg font-bold text-brand-strong">
              EIE
            </Link>
            <div className="flex gap-4">
              <Link href="/curriculum" className="text-sm font-medium underline">
                Curriculum
              </Link>
              <Link href="/practice" className="text-sm font-medium underline">
                Practice
              </Link>
              <Link href="/dashboard" className="text-sm font-medium underline">
                Dashboard
              </Link>
            </div>
          </nav>
        </header>
        <main id="main" className="mx-auto max-w-3xl px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
