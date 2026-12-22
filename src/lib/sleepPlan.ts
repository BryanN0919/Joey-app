// Personalized sleep plan: a short questionnaire, a 4-week plan built from the answers, the baby's
// age and learned rhythm, and weekly check-ins that compare the log with where the plan started.
// Pure functions (no React Native), so they can be unit-tested. General information, not medical advice.
import type { AnyEntry, Entry } from '../data/types';
import { DAY, HOUR, MIN, ageInDays, startOfDay } from './time';
import type { Rhythm } from './insights';

// ---------- questionnaire ----------

export type Goal = 'nights' | 'naps' | 'bedtime' | 'schedule';
export type FallAsleep = 'feed' | 'held' | 'pacifier' | 'drowsy' | 'own';
export type Wakings = '0' | '1' | '2-3' | '4+';
export type Approach = 'gentle' | 'middle' | 'checks';
export type Where = 'crib-own' | 'crib-shared' | 'bassinet' | 'bed';

export type PlanAnswers = {
  goal: Goal;
  fallAsleep: FallAsleep;
  wakings: Wakings;
  approach: Approach;
  /** Morning wake-up, minutes after midnight. */
  wakeTime: number;
  where: Where;
};

type Option<V> = { value: V; label: string; hint?: string };
export type Question<K extends keyof PlanAnswers = keyof PlanAnswers> = { key: K; title: (name: string) => string; options: Option<PlanAnswers[K]>[] };

export const QUESTIONS: Question[] = [
  {
    key: 'goal',
    title: () => 'What would help most right now?',
    options: [
      { value: 'nights', label: 'Fewer night wakings' },
      { value: 'naps', label: 'Longer, easier naps' },
      { value: 'bedtime', label: 'Easier bedtimes' },
      { value: 'schedule', label: 'A predictable day' },
    ],
  },
  {
    key: 'fallAsleep',
    title: (n) => `How does ${n} usually fall asleep?`,
    options: [
      { value: 'feed', label: 'Feeding' },
      { value: 'held', label: 'Rocked or held' },
      { value: 'pacifier', label: 'With a pacifier' },
      { value: 'drowsy', label: 'Put down drowsy' },
      { value: 'own', label: 'On their own' },
    ],
  },
  {
    key: 'wakings',
    title: (n) => `How often does ${n} wake at night?`,
    options: [
      { value: '0', label: 'Rarely' },
      { value: '1', label: 'Once' },
      { value: '2-3', label: '2–3 times' },
      { value: '4+', label: '4 or more' },
    ],
  },
  {
    key: 'approach',
    title: () => 'Which approach feels right for your family?',
    options: [
      { value: 'gentle', label: 'Stay close, go slowly', hint: 'Sit beside the crib and move a little farther away every few nights. Least crying, takes 2–3 weeks.' },
      { value: 'middle', label: 'Hands-on comfort', hint: 'Pick up to soothe, put back down awake. Some crying, about 1–2 weeks.' },
      { value: 'checks', label: 'Brief check-ins', hint: 'Short, timed visits to reassure. Some crying, often works within a week.' },
    ],
  },
  {
    key: 'wakeTime',
    title: () => 'What time should the day start?',
    options: [6 * 60, 6.5 * 60, 7 * 60, 7.5 * 60, 8 * 60].map((m) => ({ value: m, label: clock(m) })),
  },
  {
    key: 'where',
    title: (n) => `Where does ${n} sleep at night?`,
    options: [
      { value: 'crib-shared', label: 'Crib in our room' },
      { value: 'crib-own', label: 'Crib in own room' },
      { value: 'bassinet', label: 'Bassinet' },
      { value: 'bed', label: 'In our bed' },
    ],
  },
];

function clock(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = Math.round(mins % 60);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// ---------- the plan ----------

/** 'foundations' is for babies under 4 months, who aren't ready for sleep training. */
export type Method = 'foundations' | 'chair' | 'pick-up' | 'checks';

export const METHOD_NAMES: Record<Method, string> = {
  foundations: 'Healthy foundations',
  chair: 'Stay close (chair method)',
  'pick-up': 'Pick up, put down',
  checks: 'Brief check-ins',
};

export const TRAINING_MIN_DAYS = 120;
export const PLAN_WEEKS = 4;

export type PlanWeek = { title: string; focus: string; steps: string[] };

export type SleepStats = {
  /** Nights with sleep logged in the period. */
  nights: number;
  nightWakings: number | null;
  longestMs: number | null;
  sleepPerDayMs: number | null;
  napMs: number | null;
  /** How much bedtime varies, ± minutes. */
  bedtimeSpreadMin: number | null;
};

export type CheckIn = {
  at: number;
  week: number;
  feeling: Feeling;
  stuck: Stuck;
  stats: SleepStats;
  decision: 'next' | 'repeat' | 'finish';
};
export type Feeling = 'better' | 'same' | 'harder';
export type Stuck = 'most' | 'some' | 'rarely';

export type SleepPlan = {
  version: 1;
  babyId: string;
  createdAt: number;
  answers: PlanAnswers;
  method: Method;
  weeks: PlanWeek[];
  /** 0-based index into weeks. */
  week: number;
  weekStartedAt: number;
  baseline: SleepStats;
  checkIns: CheckIn[];
  finishedAt: number | null;
};

export function methodFor(answers: PlanAnswers, birthISO: string, now: number): Method {
  if (ageInDays(birthISO, now) < TRAINING_MIN_DAYS) return 'foundations';
  return answers.approach === 'gentle' ? 'chair' : answers.approach === 'middle' ? 'pick-up' : 'checks';
}

export function buildPlan(o: { babyId: string; name: string; birthISO: string; answers: PlanAnswers; entries: AnyEntry[]; now: number }): SleepPlan {
  const method = methodFor(o.answers, o.birthISO, o.now);
  return {
    version: 1,
    babyId: o.babyId,
    createdAt: o.now,
    answers: o.answers,
    method,
    weeks: planWeeks(o.name, o.answers, method),
    week: 0,
    weekStartedAt: o.now,
    baseline: sleepStats(o.entries, o.now - 7 * DAY, o.now),
    checkIns: [],
    finishedAt: null,
  };
}

function planWeeks(n: string, a: PlanAnswers, method: Method): PlanWeek[] {
  const routine =
    a.fallAsleep === 'feed'
      ? `Same 20–30 minute bedtime routine every night. Move the feed to the start (feed, bath, pajamas, book, song, bed), so ${n} isn't falling asleep while feeding.`
      : `Same 20–30 minute bedtime routine every night, in the same order: for example bath, pajamas, feed, book, song, bed.`;

  const week1: PlanWeek = {
    title: 'Set the foundations',
    focus: 'A steady day makes sleep easier to learn.',
    steps: [
      `Start the day at ${clock(a.wakeTime)} every morning, even after a rough night.`,
      routine,
      `Follow the nap and bedtime times on this plan. They use ${n}'s own wake windows and update as you log.`,
      'Dark room for sleep, steady white noise, and a cool, comfortable room (about 68–72°F / 20–22°C).',
      ...(a.fallAsleep === 'held' || a.fallAsleep === 'feed' ? [`Notice sleepy cues (yawning, rubbing eyes, looking away) and start winding down then.`] : []),
    ],
  };

  const week2: PlanWeek =
    method === 'foundations'
      ? {
          title: 'Practice drowsy but awake',
          focus: `Gentle practice. Under 4 months, ${n} isn't expected to fall asleep alone yet.`,
          steps: [
            `Once a day, usually bedtime or the first nap, put ${n} down drowsy but awake.`,
            `If ${n} gets upset, help them to sleep however works, and try again tomorrow. No crying it out at this age.`,
            'Keep night feeds calm, dim and quiet, with no play, so nights and days feel different.',
          ],
        }
      : method === 'chair'
        ? {
            title: 'Falling asleep on their own',
            focus: 'Stay close while they learn, then slowly step back.',
            steps: [
              `After the routine, put ${n} in the crib awake. Sit in a chair beside it and offer calm shushing and a hand on the tummy until they're asleep.`,
              'Every 3 nights, move the chair farther away: halfway to the door, then the doorway, then just outside.',
              `If ${n} gets very upset, pick them up to calm down, then put them back awake and sit down again.`,
            ],
          }
        : method === 'pick-up'
          ? {
              title: 'Falling asleep on their own',
              focus: 'Comfort with your arms, then let the crib do the rest.',
              steps: [
                `After the routine, put ${n} in the crib awake and stay in the room.`,
                `If ${n} cries, pick them up and comfort until calm (not asleep), then put them back down.`,
                'Repeat as many times as needed. The first nights can take many rounds; it gets quicker within a few days.',
              ],
            }
          : {
              title: 'Falling asleep on their own',
              focus: 'Short, calm visits let them know you are close.',
              steps: [
                `After the routine, put ${n} in the crib awake, say goodnight and leave the room.`,
                'If crying continues, check in after 3 minutes, then 5, then 10 for each check after that. Keep checks under a minute: calm voice, a pat, no picking up.',
                'Each night, make the first wait a little longer (night 2: 5, 10, 12 minutes; night 3: 10, 12, 15).',
              ],
            };

  const respond = method === 'foundations' ? 'calmly and quickly' : 'the same way you do at bedtime';
  const week3: PlanWeek =
    a.goal === 'naps'
      ? {
          title: 'Better naps',
          focus: 'Bring the same approach to daytime sleep.',
          steps: [
            'Use the same approach for naps, with a shorter 5–10 minute routine in the dark.',
            `If a nap ends before 30 minutes, give ${n} up to 10 minutes to resettle before getting them up.`,
            'Get the first nap of the day right first: it is usually the easiest.',
          ],
        }
      : a.goal === 'bedtime'
        ? {
            title: 'Smooth bedtimes',
            focus: 'Asleep within about 20 minutes of lights out.',
            steps: [
              `If ${n} takes longer than 20–30 minutes to fall asleep, move bedtime 15 minutes later for 3 nights, then back 15 minutes earlier.`,
              'Keep the last 30 minutes before bed calm and screen-free, with dim lights.',
              'Same words, same order, every night: the routine itself becomes the sleepy cue.',
            ],
          }
        : a.goal === 'schedule'
          ? {
              title: 'A predictable day',
              focus: 'Same times every day, weekends too.',
              steps: [
                'Keep wake-up, naps and bedtime within 30 minutes of the plan every day.',
                `Log every sleep, so Joey's nap windows keep learning ${n}'s rhythm.`,
                'If a nap is short, bring the next nap or bedtime a little earlier rather than skipping it.',
              ],
            }
          : {
              title: 'Fewer night wakings',
              focus: 'Respond to night wakings the same way you do at bedtime.',
              steps: [
                `When ${n} wakes at night, respond ${respond}.`,
                ...(method === 'foundations' ? [] : [`Wait a few minutes before going in: babies often resettle on their own.`]),
                `If ${n} still needs night feeds (check with your doctor), keep them dim and quiet, and put ${n} back down awake.`,
              ],
            };

  const week4: PlanWeek = {
    title: 'Make it stick',
    focus: 'Consistency is what makes new habits last.',
    steps: [
      'Keep the routine and the approach the same with every caregiver, and when traveling.',
      'Teething, illness, a new skill or a trip can upset sleep for a few days. When it passes, go back to week 2 steps for a few nights.',
      'At your last check-in, finish the plan or repeat a week if it needs more time.',
    ],
  };
  return [week1, week2, week3, week4];
}

/** Notes always shown with the plan. */
export function planNotes(n: string, plan: SleepPlan): string[] {
  const notes: string[] = [];
  if (plan.method === 'foundations') notes.push(`${n} is under 4 months, so this plan builds healthy habits instead of sleep training. Retake the questionnaire after 4 months for a training plan.`);
  if (plan.answers.where === 'bed')
    notes.push(`Safe sleep: the AAP recommends ${n} sleeps on their back, on a firm, flat surface of their own, such as a crib or bassinet in your room, for at least the first 6 months.`);
  notes.push(`Talk to your doctor before starting if ${n} snores loudly, pauses in breathing, was born early, has reflux or isn't gaining weight well, and any time you're worried.`);
  return notes;
}

// ---------- daily schedule ----------

export type ScheduleItem = { label: string; at: number; kind: 'wake' | 'nap' | 'bedtime' };

/**
 * Wake-up, naps and bedtime, in minutes after midnight. Bedtime is about 12 hours after wake-up
 * (between 6:30 and 8 PM); the number of naps is whichever makes the wake windows closest to the
 * baby's learned window, with the last stretch before bed a little longer.
 */
export function dailySchedule(wakeTime: number, rhythm: Pick<Rhythm, 'mid' | 'napMin'>): ScheduleItem[] {
  const bed = Math.min(20 * 60, Math.max(18.5 * 60, wakeTime + 12 * 60));
  const LAST = 1.15; // the last window is 15% longer
  let best = { naps: 1, window: (bed - wakeTime - rhythm.napMin) / (2 + LAST - 1) };
  for (let naps = 1; naps <= 6; naps++) {
    const awake = bed - wakeTime - naps * rhythm.napMin;
    if (awake <= 0) break;
    const window = awake / (naps + LAST);
    // Ties go to more naps: an overtired baby sleeps worse than an undertired one.
    if (Math.abs(window - rhythm.mid) <= Math.abs(best.window - rhythm.mid)) best = { naps, window };
  }
  const out: ScheduleItem[] = [{ label: 'Wake up', at: wakeTime, kind: 'wake' }];
  let t = wakeTime;
  for (let i = 0; i < best.naps; i++) {
    const start = t + best.window;
    out.push({ label: `Nap ${i + 1}`, at: round5(start), kind: 'nap' });
    t = start + rhythm.napMin;
  }
  out.push({ label: 'Bedtime', at: round5(bed), kind: 'bedtime' });
  return out;
}

const round5 = (m: number) => Math.round(m / 5) * 5;

export { clock as formatMinutes };

// ---------- measuring progress ----------

const isSleep = (e: AnyEntry): e is Entry<'sleep'> => e.type === 'sleep' && !e.deletedAt && !!e.endTime && e.endTime > e.startTime;

/** The evening a night sleep belongs to (sleeps starting after midnight count for the evening before). */
const nightOf = (t: number) => startOfDay(t - 12 * HOUR);

/** Sleep numbers for [from, to). Each stays null until there's enough logged to say. */
export function sleepStats(entries: AnyEntry[], from: number, to: number): SleepStats {
  const sleeps = entries.filter(isSleep).filter((e) => e.startTime >= from && e.startTime < to);
  const nights = new Map<number, Entry<'sleep'>[]>();
  for (const e of sleeps) {
    if (e.data.kind !== 'night') continue;
    const k = nightOf(e.startTime);
    nights.set(k, [...(nights.get(k) ?? []), e]);
  }
  const groups = [...nights.values()].map((g) => g.sort((a, b) => a.startTime - b.startTime));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  const naps = sleeps.filter((e) => e.data.kind === 'nap').map((e) => e.endTime! - e.startTime);
  const days = new Set(sleeps.map((e) => startOfDay(e.startTime))).size;
  const total = sleeps.reduce((s, e) => s + (e.endTime! - e.startTime), 0);

  // Bedtime as minutes after noon, so 7 PM and 12:30 AM sit on one line.
  const bedtimes = groups.map((g) => (g[0].startTime - startOfDay(g[0].startTime - 12 * HOUR) - 12 * HOUR) / MIN);
  const mean = avg(bedtimes);
  const spread = mean === null || bedtimes.length < 3 ? null : Math.sqrt(bedtimes.reduce((s, b) => s + (b - mean) ** 2, 0) / bedtimes.length);

  return {
    nights: groups.length,
    nightWakings: groups.length >= 3 ? avg(groups.map((g) => g.length - 1)) : null,
    longestMs: groups.length >= 3 ? avg(groups.map((g) => Math.max(...g.map((e) => e.endTime! - e.startTime)))) : null,
    sleepPerDayMs: days >= 3 ? total / days : null,
    napMs: naps.length >= 3 ? avg(naps) : null,
    bedtimeSpreadMin: spread === null ? null : Math.round(spread),
  };
}

// ---------- check-ins ----------

export function checkInDue(plan: SleepPlan): number {
  return plan.weekStartedAt + 7 * DAY;
}

export function isCheckInReady(plan: SleepPlan, now: number): boolean {
  return plan.finishedAt === null && now >= checkInDue(plan);
}

export type Progress = { label: string; before: string; now: string; better: boolean | null };

/** What changed since the plan started, for the check-in screen. */
export function compareStats(base: SleepStats, now: SleepStats, fmt: (ms: number) => string): Progress[] {
  const rows: Progress[] = [];
  const add = (label: string, a: number | null, b: number | null, show: (v: number) => string, higherIsBetter: boolean, tolerance: number) => {
    if (b === null) return;
    const better = a === null || Math.abs(b - a) < tolerance ? null : b > a === higherIsBetter;
    rows.push({ label, before: a === null ? '—' : show(a), now: show(b), better });
  };
  add('Night wakings', base.nightWakings, now.nightWakings, (v) => `${v.toFixed(1)} a night`, false, 0.3);
  add('Longest night stretch', base.longestMs, now.longestMs, fmt, true, 20 * MIN);
  add('Sleep a day', base.sleepPerDayMs, now.sleepPerDayMs, fmt, true, 20 * MIN);
  add('Average nap', base.napMs, now.napMs, fmt, true, 10 * MIN);
  add('Bedtime varies by', base.bedtimeSpreadMin, now.bedtimeSpreadMin, (v) => `±${Math.round(v)} min`, false, 10);
  return rows;
}

/** Suggests moving on, repeating the week, or finishing. The parent always has the last word. */
export function recommend(plan: SleepPlan, feeling: Feeling, stuck: Stuck): CheckIn['decision'] {
  if (feeling === 'harder' || stuck === 'rarely') return 'repeat';
  return plan.week >= plan.weeks.length - 1 ? 'finish' : 'next';
}

export function recordCheckIn(plan: SleepPlan, c: { feeling: Feeling; stuck: Stuck; decision: CheckIn['decision']; stats: SleepStats; now: number }): SleepPlan {
  const checkIn: CheckIn = { at: c.now, week: plan.week, feeling: c.feeling, stuck: c.stuck, stats: c.stats, decision: c.decision };
  const last = plan.weeks.length - 1;
  return {
    ...plan,
    checkIns: [...plan.checkIns, checkIn],
    week: c.decision === 'next' ? Math.min(last, plan.week + 1) : plan.week,
    weekStartedAt: c.now,
    finishedAt: c.decision === 'finish' ? c.now : null,
  };
}

export function decisionText(n: string, plan: SleepPlan, d: CheckIn['decision']): string {
  if (d === 'finish') return `${n} has finished the plan. Keep the routine going, and come back to week 2 if sleep slips.`;
  if (d === 'repeat') return `Another week on "${plan.weeks[plan.week].title}" is normal. Most families need a little longer on at least one step.`;
  return `On to week ${plan.week + 2}: ${plan.weeks[plan.week + 1].title}.`;
}
