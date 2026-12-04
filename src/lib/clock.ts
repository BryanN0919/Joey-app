// "HH:MM" strings (reminder times, quiet hours) and the epoch values the time pickers use.

/** Today at "HH:MM", for a time picker. */
export function hhmmToTime(hhmm: string, base = Date.now()): number {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(base);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
}

export function timeToHhmm(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
