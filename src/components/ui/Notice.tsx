import type { ReactNode } from "react";

export function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  const styles = tone === "error" ? "border-danger text-danger" : "border-brand text-brand-strong";
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-md border bg-surface px-3 py-2 text-sm ${styles}`}
    >
      {children}
    </p>
  );
}
