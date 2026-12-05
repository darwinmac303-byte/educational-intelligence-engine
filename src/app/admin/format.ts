/** Display a count the database may have suppressed (small group, or hidden to protect another cell). */
export function shownCount(n: number | null): string {
  return n === null ? "Hidden" : n.toLocaleString("en-IN");
}

/** Human labels for status words stored in the database. */
export function statusLabel(s: string): string {
  return s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
