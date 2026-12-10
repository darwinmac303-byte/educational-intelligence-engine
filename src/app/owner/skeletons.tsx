/** Loading placeholders for console sections (shown while a Suspense boundary waits). */
export function TilesSkeleton({ count }: { count: number }) {
  return (
    <div
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      aria-busy="true"
      aria-label="Loading figures"
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="h-[124px] animate-pulse rounded-2xl border border-line bg-surface"
        />
      ))}
    </div>
  );
}

export function PanelSkeleton({ title }: { title: string }) {
  return (
    <section
      className="rounded-2xl border border-line bg-surface"
      aria-busy="true"
      aria-label={`Loading ${title}`}
    >
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
      </div>
      <div className="flex flex-col gap-3 px-5 py-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-4 animate-pulse rounded bg-surface-muted" />
        ))}
      </div>
    </section>
  );
}
