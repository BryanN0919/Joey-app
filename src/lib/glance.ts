// What the lock-screen timer and home-screen widget show. Pure, so it can be tested; src/native/
// draws it and src/components/ExtrasHost.tsx keeps it up to date.
import type { ActiveTimer, AnyEntry, Baby, Units } from '../data/types';
import { describeEntry } from './summary';
import { elapsed, isRunning, runningSide } from './timer';

/** Props of the Live Activity / ongoing notification for one running timer. Plain JSON: it crosses into the widget runtime. */
export type TimerGlance = {
  id: string;
  kind: 'sleep' | 'breast';
  title: string;
  babyId: string;
  babyName: string;
  /** Start of a timer counting up as if it never paused: now − time so far. */
  countFrom: number;
  /** Set while paused: the time so far, shown still. */
  pausedMs: number | null;
  side: 'Left' | 'Right' | null;
  /** Opened by a tap: the log sheet, or a one-step stop. */
  openUrl: string;
  stopUrl: string;
};

export function timerGlances(timers: ActiveTimer[], babies: Pick<Baby, 'id' | 'name'>[], now: number, scheme = 'joey'): TimerGlance[] {
  const out: TimerGlance[] = [];
  for (const t of timers) {
    if (t.type !== 'sleep' && t.type !== 'breast') continue;
    const baby = babies.find((b) => b.id === t.babyId);
    if (!baby) continue;
    const ms = elapsed(t.segments, now);
    const running = isRunning(t.segments);
    const side = t.type === 'breast' ? runningSide(t.segments) : null;
    const q = `baby=${encodeURIComponent(baby.name)}`;
    out.push({
      id: t.id,
      kind: t.type,
      title: t.type === 'sleep' ? 'Asleep' : running ? 'Feeding' : 'Feeding paused',
      babyId: baby.id,
      babyName: baby.name,
      countFrom: now - ms,
      pausedMs: running ? null : ms,
      side: side === 'left' ? 'Left' : side === 'right' ? 'Right' : null,
      openUrl: `${scheme}://log/${t.type}`,
      stopUrl: t.type === 'sleep' ? `${scheme}://quick?action=sleep-stop&${q}` : `${scheme}://log/breast`,
    });
  }
  return out;
}

/** Props of the home-screen widget for the baby being shown. */
export type WidgetGlance = {
  babyName: string;
  /** "Bottle · 4 oz" or "" before the first feed. */
  lastFeed: string;
  lastFeedAt: number | null;
  lastDiaperAt: number | null;
  asleepSince: number | null;
  /** "4 oz again" / "Right side": what the Feed button repeats, or null. */
  repeatLabel: string | null;
  scheme: string;
};

export function widgetGlance(
  baby: Pick<Baby, 'id' | 'name'>,
  ctx: { lastFeed: AnyEntry | null; lastDiaper: AnyEntry | null; timers: ActiveTimer[]; repeatLabel: string | null; units: Units; scheme?: string },
): WidgetGlance {
  const sleep = ctx.timers.find((t) => t.babyId === baby.id && t.type === 'sleep' && isRunning(t.segments));
  return {
    babyName: baby.name,
    lastFeed: ctx.lastFeed ? describeEntry(ctx.lastFeed, ctx.units).title : '',
    lastFeedAt: ctx.lastFeed ? (ctx.lastFeed.endTime ?? ctx.lastFeed.startTime) : null,
    lastDiaperAt: ctx.lastDiaper ? ctx.lastDiaper.startTime : null,
    asleepSince: sleep ? (sleep.segments[0]?.start ?? null) : null,
    repeatLabel: ctx.repeatLabel,
    scheme: ctx.scheme ?? 'joey',
  };
}
