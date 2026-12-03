/** Small git helpers for the hooks and CI checks. Never throws. */
import { execFileSync } from "node:child_process";

export function git(args, cwd) {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

/** The first ref that exists, to compare against: origin/main, then main. */
export function mainRef(cwd) {
  for (const ref of ["origin/main", "main"])
    if (git(["rev-parse", "--verify", "--quiet", ref], cwd)) return ref;
  return null;
}

export function existsOnRef(ref, path, cwd) {
  return ref ? git(["cat-file", "-e", `${ref}:${path}`], cwd) !== null : false;
}

/** Files changed in the working tree (staged, unstaged and untracked) relative to HEAD. */
export function uncommittedFiles(cwd) {
  const out = git(["status", "--porcelain=v1", "-uall", "--no-renames"], cwd) ?? "";
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(3).replace(/^"|"$/g, ""));
}

/** Files changed between base and HEAD (three-dot: since they diverged). */
export function changedSince(base, cwd) {
  const out = git(["diff", "--name-only", `${base}...HEAD`], cwd);
  return out === null ? null : out.split("\n").filter(Boolean);
}
