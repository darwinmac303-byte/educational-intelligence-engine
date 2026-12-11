import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export type Crumb = { readonly label: string; readonly href?: string };

/** Where the student is in Study › Subject › Short notes › Chapter. The last crumb is the current page. */
export function Breadcrumbs({ items }: { items: readonly Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((c, i) => (
          <li key={`${c.label}-${i}`} className="flex items-center gap-1">
            {i > 0 ? <Icon name="chevronRight" className="h-3.5 w-3.5" /> : null}
            {c.href && i < items.length - 1 ? (
              <Link href={c.href} className="rounded hover:text-brand hover:underline">
                {c.label}
              </Link>
            ) : (
              <span aria-current={i === items.length - 1 ? "page" : undefined} className="text-ink">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
