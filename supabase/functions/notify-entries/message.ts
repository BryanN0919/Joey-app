// Builds Expo push messages for the caregivers claim_push returned. No imports, so the same file
// runs in the Edge Function (Deno) and in the app's tests (Node).

export type Target = {
  token: string;
  alerts_on: boolean;
  alert_types: string[];
  quiet_on: boolean;
  quiet_start: number | null;
  quiet_end: number | null;
  time_zone: string;
  entries: { type: string; baby: string; by: string }[];
};

export type ExpoMessage = {
  to: string;
  title?: string;
  body?: string;
  sound?: 'default';
  data: Record<string, string>;
  contentAvailable: boolean;
  priority: 'high' | 'normal';
  threadId?: string;
};

const VERB: Record<string, string> = {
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

/** Entry types that move a reminder (feed, pump, medicine, visits) or the nap window. */
const MOVES_REMINDERS = new Set(['bottle', 'breast', 'pump', 'medicine', 'doctor', 'sleep']);

/** Minutes after midnight in a time zone. Falls back to UTC for an unknown zone. */
export function localMinutes(at: number, timeZone: string): number {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(at));
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(at));
  }
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return (get('hour') % 24) * 60 + get('minute');
}

function quiet(t: Target, at: number): boolean {
  if (!t.quiet_on || t.quiet_start === null || t.quiet_end === null || t.quiet_start === t.quiet_end) return false;
  const m = localMinutes(at, t.time_zone);
  return t.quiet_start < t.quiet_end ? m >= t.quiet_start && m < t.quiet_end : m >= t.quiet_start || m < t.quiet_end;
}

export function buildMessages(targets: Target[], at: number): ExpoMessage[] {
  const out: ExpoMessage[] = [];
  for (const t of targets) {
    const shown = t.alerts_on && !quiet(t, at) ? t.entries.filter((e) => t.alert_types.includes(e.type)) : [];
    if (shown.length) {
      const people = [...new Set(shown.map((e) => e.by))];
      const who = people.length === 1 ? people[0] : `${people.slice(0, -1).join(', ')} and ${people[people.length - 1]}`;
      const babies = [...new Set(shown.map((e) => e.baby))].join(' and ');
      out.push({
        to: t.token,
        title: shown.length === 1 ? `${who} logged ${VERB[shown[0].type] ?? 'an entry'}` : `${who} logged ${shown.length} entries`,
        body: shown.length === 1 ? `For ${babies}. Tap to see the timeline.` : `For ${babies}: ${[...new Set(shown.map((e) => (VERB[e.type] ?? e.type).replace(/^an? /, '')))].join(', ')}.`,
        sound: 'default',
        data: { kind: 'caregiver', url: '/timeline' },
        // Also wakes Joey in the background to sync and move its own reminders.
        contentAvailable: true,
        priority: 'high',
        threadId: 'caregivers',
      });
    } else if (t.entries.some((e) => MOVES_REMINDERS.has(e.type))) {
      // Nothing to show, but this phone's feed or medicine reminder may need to move.
      out.push({ to: t.token, data: { kind: 'refresh' }, contentAvailable: true, priority: 'normal' });
    }
  }
  return out;
}
