// Plans this phone's reminders from the log: feeds, pumping, medicine doses, doctor follow-ups and
// checkups, with quiet hours. Also words the "Alex logged a bottle" caregiver alerts.
// Pure functions (no React Native), so they can be unit-tested. General information, not medical advice.
import type { AnyEntry, Entry, EntryType, ReminderPrefs } from '../data/types';
import { DAY, HOUR, formatClock, formatDuration, parseISODate, startOfDay } from './time';

export type Planned = { key: string; at: number; title: string; body: string; url: string };

const minutesOf = (t: number) => {
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes();
};

/** True when `t` falls in quiet hours (which may cross midnight, e.g. 10 PM – 6 AM). */
export function inQuietHours(t: number, quiet: ReminderPrefs['quiet']): boolean {
  if (!quiet.on || quiet.start === quiet.end) return false;
  const m = minutesOf(t);
  return quiet.start < quiet.end ? m >= quiet.start && m < quiet.end : m >= quiet.start || m < quiet.end;
}

/** Moves a time inside quiet hours to the moment they end. */
export function afterQuietHours(t: number, quiet: ReminderPrefs['quiet']): number {
  if (!inQuietHours(t, quiet)) return t;
  const end = new Date(t);
  end.setHours(Math.floor(quiet.end / 60), quiet.end % 60, 0, 0);
  return end.getTime() <= t ? end.getTime() + DAY : end.getTime();
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Age-based checkups (AAP schedule), in months. Vaccines are usually given at these visits. */
export const CHECKUP_MONTHS = [1, 2, 4, 6, 9, 12, 15, 18, 24, 30, 36];

function monthsAfter(birthISO: string, months: number): number | null {
  const b = parseISODate(birthISO);
  if (!b) return null;
  return new Date(b.getFullYear(), b.getMonth() + months, b.getDate(), 9, 0).getTime();
}

type PlanInput = {
  entries: AnyEntry[];
  prefs: ReminderPrefs;
  now: number;
  babyName: string;
  birthISO: string;
  use24h: boolean;
};

/**
 * Every reminder that should be scheduled right now, each with a stable key so it can be replaced
 * when the log changes. Anything due in the past is left out.
 */
export function planReminders({ entries, prefs, now, babyName: n, birthISO, use24h }: PlanInput): Planned[] {
  const out: Planned[] = [];
  const live = entries.filter((e) => !e.deletedAt).sort((a, b) => b.startTime - a.startTime);
  const clock = (t: number) => formatClock(t, use24h);
  const add = (p: Planned) => {
    const at = afterQuietHours(p.at, prefs.quiet);
    if (at > now + 30_000) out.push({ ...p, at });
  };

  if (prefs.feed.on) {
    const last = live.find((e) => e.type === 'breast' || e.type === 'bottle');
    if (last) {
      const from = last.type === 'breast' ? (last.endTime ?? last.startTime) : last.startTime;
      add({ key: 'feed', at: from + prefs.feed.hours * HOUR, title: 'Feed due', body: `${n} last fed at ${clock(from)}, ${formatDuration(prefs.feed.hours * HOUR)} ago.`, url: '/log/bottle' });
    }
  }

  if (prefs.pump.on) {
    const last = live.find((e) => e.type === 'pump');
    if (last) {
      const from = last.endTime ?? last.startTime;
      add({ key: 'pump', at: from + prefs.pump.hours * HOUR, title: 'Time to pump', body: `Last pumped at ${clock(from)}.`, url: '/log/pump' });
    }
  }

  if (prefs.medicine) {
    // One reminder per medicine with a minimum gap, for doses in the last day: "next dose allowed".
    const doses = live.filter((e): e is Entry<'medicine'> => e.type === 'medicine');
    const seen: string[] = [];
    for (const d of doses) {
      if (seen.some((s) => same(s, d.data.name))) continue;
      seen.push(d.data.name);
      if (!d.data.minHours || now - d.startTime > DAY) continue;
      const notBefore = d.startTime + d.data.minHours * HOUR;
      add({
        key: `med-${d.data.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        at: notBefore,
        title: `${d.data.name}: next dose allowed`,
        body: `${d.data.minHours}h since ${n}'s last dose (${d.data.dose} ${d.data.unit} at ${clock(d.startTime)}). Only if needed, and check the label.`,
        url: '/log/medicine',
      });
    }
  }

  if (prefs.visits) {
    // Follow-ups from doctor visits: the evening before and the morning of.
    for (const v of live.filter((e): e is Entry<'doctor'> => e.type === 'doctor')) {
      const date = v.data.followUpDate ? parseISODate(v.data.followUpDate) : null;
      if (!date) continue;
      const day = startOfDay(date.getTime());
      if (day < startOfDay(now)) continue;
      const who = v.data.provider ? ` with ${v.data.provider}` : '';
      add({ key: `visit-${v.id}-eve`, at: day - DAY + 18 * HOUR, title: 'Doctor visit tomorrow', body: `${n}'s follow-up${who} is tomorrow.`, url: '/timeline' });
      add({ key: `visit-${v.id}-day`, at: day + 8 * HOUR, title: 'Doctor visit today', body: `${n}'s follow-up${who} is today.`, url: '/timeline' });
    }
    // The next age-based checkup, a week ahead, unless a well visit is already logged near it.
    const wells = live.filter((e): e is Entry<'doctor'> => e.type === 'doctor' && e.data.visitType === 'well');
    for (const m of CHECKUP_MONTHS) {
      const due = monthsAfter(birthISO, m);
      if (due === null || due < now - 7 * DAY) continue;
      const booked = live.some(
        (e) => e.type === 'doctor' && e.data.followUpDate && Math.abs((parseISODate(e.data.followUpDate)?.getTime() ?? 0) - due) < 21 * DAY,
      );
      const done = wells.some((w) => Math.abs(w.startTime - due) < 21 * DAY);
      if (!booked && !done) {
        const label = m >= 24 && m % 12 === 0 ? `${m / 12}-year` : `${m}-month`;
        // A week ahead; if that has passed, the next 9 AM.
        let at = due - 7 * DAY;
        if (at <= now) {
          at = startOfDay(now) + 9 * HOUR;
          if (at <= now) at += DAY;
        }
        add({ key: `checkup-${m}`, at, title: `${label} checkup coming up`, body: `${n}'s ${label} checkup is usually around now, and vaccines are often given at it. Book it if you haven't.`, url: '/log/doctor' });
      }
      break; // only the next one
    }
  }

  return out.sort((a, b) => a.at - b.at);
}

// ---------- caregiver alerts ----------

const VERB: Partial<Record<EntryType, string>> = {
  bottle: 'a bottle',
  breast: 'a breastfeed',
  solids: 'a meal',
  sleep: 'a sleep',
  diaper: 'a diaper',
  pump: 'a pump',
  medicine: 'a medicine dose',
  temperature: 'a temperature',
  symptom: 'symptoms',
  doctor: 'a doctor visit',
  growth: 'a growth measurement',
  milestone: 'a milestone',
  note: 'a note',
  activity: 'an activity',
};

export const ALERT_TYPES: EntryType[] = ['bottle', 'breast', 'solids', 'sleep', 'diaper', 'pump', 'medicine', 'temperature', 'symptom', 'milestone', 'note'];

export function alertLabel(t: EntryType): string {
  const v = VERB[t] ?? t;
  return v.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase());
}

/** "Alex logged a bottle", or one line for a batch: "Alex logged 3 entries". Null when nothing to say. */
export function caregiverAlert(entries: Pick<AnyEntry, 'type' | 'createdBy'>[], prefs: ReminderPrefs['caregivers'], babyName: string): { title: string; body: string } | null {
  if (!prefs.on) return null;
  const wanted = entries.filter((e) => prefs.types.includes(e.type));
  if (!wanted.length) return null;
  const people = [...new Set(wanted.map((e) => e.createdBy))];
  const who = people.length === 1 ? people[0] : `${people.slice(0, -1).join(', ')} and ${people.at(-1)}`;
  if (wanted.length === 1) return { title: `${who} logged ${VERB[wanted[0].type] ?? 'an entry'}`, body: `For ${babyName}. Tap to see the timeline.` };
  return { title: `${who} logged ${wanted.length} entries`, body: `For ${babyName}: ${[...new Set(wanted.map((e) => alertLabel(e.type).toLowerCase()))].join(', ')}.` };
}

/** Minutes after midnight as "10:00 PM". */
export function minutesLabel(m: number, use24h: boolean): string {
  const d = new Date(2026, 0, 1, Math.floor(m / 60), m % 60);
  return formatClock(d.getTime(), use24h);
}

