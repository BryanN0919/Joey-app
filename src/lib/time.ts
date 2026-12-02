// Pure time helpers (no React Native imports, so they can be unit-tested with Node).

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** "1h 42m", "12m", "0m". With seconds: "8m 42s". */
export function formatDuration(ms: number, opts: { seconds?: boolean } = {}): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (opts.seconds && h === 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** "24:18" under an hour, "1:02:03" above. */
export function formatTimer(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "just now", "12m ago", "2h 10m ago", "3d ago". */
export function formatAgo(then: number, now: number): string {
  const diff = now - then;
  if (diff < MIN) return 'just now';
  if (diff >= 2 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return `${formatDuration(diff)} ago`;
}

export function formatClock(t: number | Date, use24h: boolean): string {
  const d = typeof t === 'number' ? new Date(t) : t;
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  if (use24h) return `${String(h).padStart(2, '0')}:${m}`;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

export function startOfDay(t: number | Date): number {
  const d = new Date(typeof t === 'number' ? t : t.getTime());
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDays(dayStart: number, n: number): number {
  const d = new Date(dayStart);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatLongDate(t: number): string {
  const d = new Date(t);
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatShortDate(t: number): string {
  const d = new Date(t);
  return `${DAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

export function dayLabel(dayStart: number, now: number): string {
  const today = startOfDay(now);
  if (dayStart === today) return 'Today';
  if (dayStart === addDays(today, -1)) return 'Yesterday';
  return formatShortDate(dayStart);
}

/** Parses "YYYY-MM-DD" as a local date. */
export function parseISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ageInDays(birthISO: string, now: number): number {
  const b = parseISODate(birthISO);
  if (!b) return 0;
  return Math.max(0, Math.floor((startOfDay(now) - b.getTime()) / DAY));
}

/** "6 d", "3 wk 2 d", "4 mo 2 wk", "1 yr 3 mo". */
export function formatAge(birthISO: string, now: number): string {
  const b = parseISODate(birthISO);
  if (!b) return '';
  const n = new Date(now);
  let months = (n.getFullYear() - b.getFullYear()) * 12 + (n.getMonth() - b.getMonth());
  if (n.getDate() < b.getDate()) months -= 1;
  if (months < 1) {
    const days = ageInDays(birthISO, now);
    const w = Math.floor(days / 7);
    const d = days % 7;
    if (w === 0) return `${d} d`;
    return d ? `${w} wk ${d} d` : `${w} wk`;
  }
  if (months >= 24) {
    const y = Math.floor(months / 12);
    const mo = months % 12;
    return mo ? `${y} yr ${mo} mo` : `${y} yr`;
  }
  const anchor = new Date(b.getFullYear(), b.getMonth() + months, b.getDate());
  const weeks = Math.floor((startOfDay(now) - anchor.getTime()) / (7 * DAY));
  return weeks > 0 ? `${months} mo ${weeks} wk` : `${months} mo`;
}

export function overlapMs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}
