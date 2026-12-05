// Does a quick action (src/lib/quicklog.ts) for one baby. Returns what to tell the person and how to undo it.
import type { SQLiteDatabase } from 'expo-sqlite';
import { DIAPER, repeatPlan, type QuickAction } from '@/lib/quicklog';
import { describeEntry } from '@/lib/summary';
import { toggleSide } from '@/lib/timer';
import { startSleep, stopSleep, undoStopSleep } from './actions';
import { addEntry, clearTimer, deleteEntry, getTimers, lastEntryOfTypes, saveTimer } from './repo';
import type { Baby, Settings } from './types';

export type QuickResult = { text: string; undo?: () => Promise<unknown> };

export async function runQuickAction(db: SQLiteDatabase, action: QuickAction, baby: Pick<Baby, 'id' | 'name'>, by: string, settings: Settings, now = Date.now()): Promise<QuickResult> {
  const kind = DIAPER[action];
  if (kind) {
    const id = await addEntry(db, { babyId: baby.id, type: 'diaper', startTime: now, data: { kind } }, by);
    return { text: `${kind === 'both' ? 'Wet + dirty' : kind === 'wet' ? 'Wet' : 'Dirty'} diaper logged for ${baby.name}`, undo: () => deleteEntry(db, id) };
  }

  const timers = await getTimers(db, baby.id);
  const sleep = timers.find((t) => t.type === 'sleep');
  if (action === 'sleep' || action === 'sleep-start' || action === 'sleep-stop') {
    if (sleep && action !== 'sleep-start') {
      const id = await stopSleep(db, sleep, by);
      return { text: `${baby.name}'s sleep saved`, undo: () => undoStopSleep(db, id, sleep, by) };
    }
    if (!sleep && action !== 'sleep-stop') {
      await startSleep(db, baby.id, by, now);
      return { text: `${baby.name}'s sleep started`, undo: () => clearTimer(db, baby.id, 'sleep') };
    }
    return { text: sleep ? `${baby.name} is already asleep` : `No sleep running for ${baby.name}` };
  }

  const breast = timers.find((t) => t.type === 'breast');
  if (action === 'breast-left' || action === 'breast-right') {
    const side = action === 'breast-left' ? 'left' : 'right';
    const before = breast?.segments ?? [];
    await saveTimer(db, baby.id, 'breast', toggleSide(before, side, now), by);
    return { text: `${side === 'left' ? 'Left' : 'Right'} side for ${baby.name}`, undo: () => (before.length ? saveTimer(db, baby.id, 'breast', before, by) : clearTimer(db, baby.id, 'breast')) };
  }

  // feed-again
  const plan = repeatPlan(await lastEntryOfTypes(db, baby.id, ['breast', 'bottle']));
  if (!plan) return { text: `No feed logged yet for ${baby.name}` };
  if (plan.kind === 'bottle') {
    const id = await addEntry(db, { babyId: baby.id, type: 'bottle', startTime: now, data: plan.data }, by);
    const title = describeEntry({ type: 'bottle', data: plan.data } as Parameters<typeof describeEntry>[0], settings).title;
    return { text: `${title} logged for ${baby.name}`, undo: () => deleteEntry(db, id) };
  }
  if (breast) return { text: `A breastfeed is already running for ${baby.name}` };
  await saveTimer(db, baby.id, 'breast', toggleSide([], plan.side, now), by);
  return { text: `${plan.side === 'left' ? 'Left' : 'Right'} side started for ${baby.name}`, undo: () => clearTimer(db, baby.id, 'breast') };
}
