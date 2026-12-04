// Works out which notifications a phone should have scheduled. Pure, so it can be tested; the
// phone cancels and schedules to match (src/data/notifications.ts) whenever anything changes.
import type { ActiveTimer, AnyEntry, Baby, EntryType, Reminder, ReminderType, Settings } from '../data/types';
import { nextNapWindow } from './sleep';
import { describeEntry } from './summary';
import { DAY, HOUR, MIN, formatClock, formatDuration, formatShortDate, startOfDay } from './time';
import { elapsed, firstStart, isRunning } from './timer';

export type Planned = {
  /** Stable, so an unchanged notification isn't cancelled and scheduled again. */
  key: string;
  at: number;
  title: string;
  body: string;
  babyId: string;
  reminderId?: string;
  /** Which buttons the notification shows. */
  category: 'feed' | 'medicine' | 'nap' | 'sleepTimer' | 'plain';
  /** Android channel: medicine gets its own so it can be set to come through louder. */
  channel: 'reminders' | 'medicine' | 'timers';
};

export const HORIZON = 2 * DAY;
/** iOS keeps at most 64 pending notifications per app; stay well under. */
export const MAX_PENDING = 40;

const AFTER: Partial<Record<ReminderType, EntryType[]>> = { feed: ['breast', 'bottle'], diaper: ['diaper'], pump: ['pump'] };
const LONG_TIMER: Record<ActiveTimer['type'], number> = { sleep: 4 * HOUR, breast: HOUR, pump: HOUR, activity: HOUR };
const TIMER_WORD: Record<ActiveTimer['type'], string> = { sleep: 'sleep', breast: 'feeding', pump: 'pumping', activity: 'activity' };

export const REMINDER_LABELS: Record<ReminderType, string> = {
  feed: 'Feed',
  diaper: 'Diaper check',
  pump: 'Pumping',
  medicine: 'Medicine',
  nap: 'Nap window',
  appointment: 'Appointment',
  custom: 'Custom',
};

/** "08:30" → minutes after midnight; null if it isn't a time. */
export function parseTime(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

const atMinutes = (day: number, mins: number) => {
  const d = new Date(day);
  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  return d.getTime();
};

/** Moves a time out of quiet hours to when they end. Quiet hours may cross midnight. */
export function afterQuiet(t: number, s: Pick<Settings, 'quietHours' | 'quietStart' | 'quietEnd'>): number {
  const from = parseTime(s.quietStart);
  const to = parseTime(s.quietEnd);
  if (!s.quietHours || from === null || to === null || from === to) return t;
  const d = new Date(t);
  const mins = d.getHours() * 60 + d.getMinutes();
  const day = startOfDay(t);
  if (from < to) return mins >= from && mins < to ? atMinutes(day, to) : t;
  if (mins >= from) return atMinutes(day + DAY, to); // DST shifts at most an hour; fine for this
  if (mins < to) return atMinutes(day, to);
  return t;
}

/** Whether this phone's person gets the reminder. */
export const isForMe = (r: Reminder, meId: string) => r.enabled && (r.recipients.length === 0 || r.recipients.includes(meId));

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function latest(entries: AnyEntry[], babyId: string, types: EntryType[], match?: (e: AnyEntry) => boolean): AnyEntry | null {
  let best: AnyEntry | null = null;
  for (const e of entries) {
    if (e.babyId !== babyId || e.deletedAt || !types.includes(e.type) || (match && !match(e))) continue;
    if (!best || e.startTime > best.startTime) best = e;
  }
  return best;
}

/** When a reminder fires next, before quiet hours. Null when it has nothing to wait for. */
export function nextTimes(r: Reminder, ctx: { entries: AnyEntry[]; timers: ActiveTimer[]; baby: Baby; now: number }): number[] {
  const { entries, timers, baby, now } = ctx;
  const d = r.data;
  const end = now + HORIZON;
  const future = (ts: number[]) => ts.filter((t) => t > now && t <= end);

  if (d.times?.length) {
    const out: number[] = [];
    for (let day = startOfDay(now); day <= end; day += DAY) {
      const date = new Date(day + DAY / 2); // noon, so a DST day still lands on the right date
      if (d.days?.length && !d.days.includes(date.getDay())) continue;
      for (const hhmm of d.times) {
        const mins = parseTime(hhmm);
        if (mins !== null) out.push(atMinutes(startOfDay(date.getTime()), mins));
      }
    }
    return future(out).sort((a, b) => a - b);
  }
  if (r.type === 'appointment' || d.at !== undefined) return future(d.at !== undefined ? [d.at] : []);
  if (r.type === 'nap') {
    if (timers.some((t) => t.babyId === baby.id && t.type === 'sleep')) return [];
    const last = latest(entries, baby.id, ['sleep']);
    if (!last?.endTime) return [];
    return future([nextNapWindow(last.endTime, baby.birthDate, now).start - (d.lead ?? 0) * MIN]);
  }
  if (!d.every) return [];
  const types = r.type === 'medicine' ? (['medicine'] as EntryType[]) : AFTER[r.type];
  if (!types) return [];
  const last = latest(entries, baby.id, types, r.type === 'medicine' && d.medicine ? (e) => e.type === 'medicine' && same(e.data.name, d.medicine!.name) : undefined);
  if (!last) return [];
  return future([(last.endTime ?? last.startTime) + d.every * HOUR]);
}

function text(r: Reminder, baby: Baby, ctx: { entries: AnyEntry[]; settings: Settings }): { title: string; body: string } {
  const { settings } = ctx;
  const clock = (t: number) => formatClock(t, settings.use24h);
  const lastOf = (types: EntryType[]) => latest(ctx.entries, baby.id, types);
  switch (r.type) {
    case 'feed': {
      const e = lastOf(['breast', 'bottle']);
      return { title: `${baby.name} may be hungry`, body: e ? `Last feed at ${clock(e.endTime ?? e.startTime)}: ${describeEntry(e, settings).title}` : 'Time for a feed.' };
    }
    case 'diaper':
      return { title: `Diaper check for ${baby.name}`, body: 'Time to check the diaper.' };
    case 'pump':
      return { title: 'Time to pump', body: r.data.every ? `It's been ${r.data.every}h since the last session.` : 'Time for a pumping session.' };
    case 'medicine': {
      const m = r.data.medicine;
      return { title: `${m?.name ?? 'Medicine'} for ${baby.name}`, body: m ? `${m.dose} ${m.unit}${r.data.every ? ` · next dose allowed now (every ${r.data.every}h)` : ''}` : 'Time for the next dose.' };
    }
    case 'nap':
      return { title: `${baby.name}'s nap window opens soon`, body: 'Age-based estimate. General information only, not medical advice.' };
    case 'appointment':
      return { title: r.data.title || 'Appointment', body: r.data.at ? `${baby.name} · ${formatShortDate(r.data.at)}` : baby.name };
    case 'custom':
      return { title: r.data.title || 'Reminder', body: baby.name };
  }
}

const CATEGORY: Record<ReminderType, Planned['category']> = {
  feed: 'feed',
  diaper: 'plain',
  pump: 'plain',
  medicine: 'medicine',
  nap: 'nap',
  appointment: 'plain',
  custom: 'plain',
};

/** Everything this phone should have scheduled, soonest first. */
export function planNotifications(ctx: {
  reminders: Reminder[];
  babies: Baby[];
  entries: AnyEntry[];
  timers: ActiveTimer[];
  meId: string;
  settings: Settings;
  now: number;
}): Planned[] {
  const { now, settings } = ctx;
  const out: Planned[] = [];
  const byKey = new Set<string>();
  const add = (p: Planned) => {
    if (p.at <= now || byKey.has(p.key)) return;
    byKey.add(p.key);
    out.push(p);
  };
  for (const r of ctx.reminders) {
    const baby = ctx.babies.find((b) => b.id === r.babyId);
    if (!baby || !isForMe(r, ctx.meId)) continue;
    const loud = r.data.loud ?? r.type === 'medicine';
    const t = text(r, baby, ctx);
    for (const raw of nextTimes(r, { ...ctx, baby })) {
      const at = loud ? raw : afterQuiet(raw, settings);
      add({ key: `${r.id}:${r.updatedAt}:${at}`, at, ...t, babyId: baby.id, reminderId: r.id, category: CATEGORY[r.type], channel: r.type === 'medicine' ? 'medicine' : 'reminders' });
    }
  }
  if (settings.timerAlerts) {
    for (const timer of ctx.timers) {
      const baby = ctx.babies.find((b) => b.id === timer.babyId);
      if (!baby || !isRunning(timer.segments)) continue;
      const limit = LONG_TIMER[timer.type];
      const at = now + limit - elapsed(timer.segments, now);
      const started = firstStart(timer.segments) ?? now;
      add({
        key: `timer:${timer.id}:${Math.round(at / MIN)}`,
        at,
        title: `${baby.name}'s ${TIMER_WORD[timer.type]} timer has run ${formatDuration(limit)}`,
        body: timer.type === 'sleep' ? `Started ${formatClock(started, settings.use24h)}. Still asleep?` : 'Still going? Open Joey to finish it.',
        babyId: baby.id,
        category: timer.type === 'sleep' ? 'sleepTimer' : 'plain',
        channel: 'timers',
      });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX_PENDING);
}

/** One line for the reminders list: what it does. */
export function describeReminder(r: Reminder): string {
  const d = r.data;
  const days = d.days?.length && d.days.length < 7 ? ` (${d.days.map((n) => 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[n]).join(', ')})` : '';
  const what = r.type === 'medicine' ? (d.medicine?.name ?? 'Medicine') : r.type === 'custom' || r.type === 'appointment' ? d.title || REMINDER_LABELS[r.type] : REMINDER_LABELS[r.type];
  if (d.times?.length) return `${what} · daily at ${d.times.join(', ')}${days}`;
  if (d.at !== undefined) return `${what} · ${formatShortDate(d.at)}`;
  if (r.type === 'nap') return `${what} · ${d.lead ?? 0} min before it opens`;
  const after = { feed: 'feed', diaper: 'diaper', pump: 'session', medicine: 'dose' }[r.type as 'feed'] ?? 'entry';
  return `${what} · ${d.every ?? '?'}h after the last ${after}`;
}
