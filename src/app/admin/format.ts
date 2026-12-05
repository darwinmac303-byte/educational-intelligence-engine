/** Display a count that the database may have suppressed (fewer than five real students). */
export function shownCount(n: number | null): string {
  return n === null ? "Fewer than 5" : n.toLocaleString("en-IN");
}

/** Human labels for status words stored in the database. */
export function statusLabel(s: string): string {
  return s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
