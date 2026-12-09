import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DEMO_NOTICE } from "./_demo/demo-data";
import { requirePreviews } from "./_demo/enabled";

// Read the preview flag on every request (never prerender a preview at build time).
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Preview", robots: { index: false, follow: false } };

/** Dev-only clickable prototypes (FINAL_IMPLEMENTATION_PLAN Stage 0), always labelled as synthetic. */
export default function PreviewLayout({ children }: { children: ReactNode }) {
  requirePreviews();
  return (
    <div data-theme="light" className="min-h-screen bg-canvas text-ink">
      <p className="bg-accent-soft px-4 py-1.5 text-center text-xs font-semibold text-accent">
        {DEMO_NOTICE}
      </p>
      {children}
    </div>
  );
}
