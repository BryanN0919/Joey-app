import type { SQLiteDatabase } from 'expo-sqlite';
import { suggestSleepKind } from '@/lib/sleep';
import { elapsed, firstStart, isRunning, lastEnd, lastUsedSide } from '@/lib/timer';
import { addEntry, clearTimer, deleteEntry, ensureFamily, getBaby, getMe, saveBaby, saveTimer, selectBaby } from './repo';
import type { ActiveTimer, ActivityData, BabySex, BreastData, PumpData, SleepData } from './types';

/** First-run setup. Saving again updates the same baby instead of adding a second one. */
export async function setUpBaby(db: SQLiteDatabase, myName: string, accountId: string | null, baby: { name: string; birthDate: string; sex?: BabySex | null }) {
  await ensureFamily(db, myName, accountId);
  const existing = await getBaby(db);
  await saveBaby(db, { id: existing?.id, ...baby });
}

/** Adds a sibling and shows them. */
export async function addBaby(db: SQLiteDatabase, baby: { name: string; birthDate: string; sex?: BabySex | null }): Promise<string> {
  const id = await saveBaby(db, baby);
  const me = await getMe(db);
  if (me) await selectBaby(db, { id, familyId: me.familyId });
  return id;
}

export async function startSleep(db: SQLiteDatabase, babyId: string, by: string, at = Date.now()) {
  await saveTimer(db, babyId, 'sleep', [{ start: at }], by);
}

/** Stops the running sleep timer and saves it as an entry. Returns the new entry id. */
export async function stopSleep(
  db: SQLiteDatabase,
  timer: ActiveTimer,
  by: string,
  extra: Partial<SleepData> = {},
  notes?: string,
): Promise<string> {
  const now = Date.now();
  const start = firstStart(timer.segments) ?? now;
  const end = isRunning(timer.segments) ? now : lastEnd(timer.segments, now);
  const id = await addEntry(
    db,
    { id: timer.id, babyId: timer.babyId, type: 'sleep', startTime: start, endTime: end, notes, data: { kind: suggestSleepKind(start), ...extra } },
    by,
  );
  await clearTimer(db, timer.babyId, 'sleep');
  return id;
}

/** Undo for "Sleep saved": removes the entry and puts the timer back exactly as it was. */
export async function undoStopSleep(db: SQLiteDatabase, entryId: string, timer: ActiveTimer, by: string) {
  await deleteEntry(db, entryId);
  await saveTimer(db, timer.babyId, 'sleep', timer.segments, by);
}

export async function saveBreastTimer(
  db: SQLiteDatabase,
  timer: ActiveTimer,
  by: string,
  extra: Partial<BreastData> = {},
  notes?: string,
): Promise<string> {
  const now = Date.now();
  const segs = timer.segments;
  const data: BreastData = {
    leftSeconds: Math.round(elapsed(segs, now, 'left') / 1000),
    rightSeconds: Math.round(elapsed(segs, now, 'right') / 1000),
    lastSide: lastUsedSide(segs) ?? 'left',
    ...extra,
  };
  const id = await addEntry(
    db,
    { id: timer.id, babyId: timer.babyId, type: 'breast', startTime: firstStart(segs) ?? now, endTime: lastEnd(segs, now), notes, data },
    by,
  );
  await clearTimer(db, timer.babyId, 'breast');
  return id;
}

/** Turns a pump or activity timer into an entry, reusing the timer's id so two phones make one entry. */
export async function finishTimer(
  db: SQLiteDatabase,
  timer: ActiveTimer,
  by: string,
  what: { type: 'pump'; data: PumpData } | { type: 'activity'; data: ActivityData },
  notes?: string,
): Promise<string> {
  const now = Date.now();
  const id = await addEntry(
    db,
    { id: timer.id, babyId: timer.babyId, startTime: firstStart(timer.segments) ?? now, endTime: lastEnd(timer.segments, now), notes, ...what },
    by,
  );
  await clearTimer(db, timer.babyId, what.type);
  return id;
}
