// "Joey, cheer!" — set when a new milestone is saved on this phone. Home plays it the next time
// it's on screen (after the log sheet has closed), so the cheer is actually seen.
const FRESH_MS = 5 * 60_000;
let pendingSince: number | null = null;

export function celebrate() {
  pendingSince = Date.now();
}

/** True once per milestone, if it was saved in the last few minutes. */
export function takeCelebration(now = Date.now()): boolean {
  const due = pendingSince !== null && now - pendingSince < FRESH_MS;
  pendingSince = null;
  return due;
}
