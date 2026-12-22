import type { SQLiteDatabase } from 'expo-sqlite';
import { suggestSleepKind } from '@/lib/sleep';
import { elapsed, firstStart, isRunning, lastEnd, lastUsedSide } from '@/lib/timer';
import { addEntry, clearTimer, deleteEntry, ensureFamily, getBaby, getEntry, getMe, saveBaby, saveTimer, selectBaby, updateEntry, type NewEntry } from './repo';
import type { ActiveTimer, BabySex, BreastData, EntryDataMap, EntryType, SleepData } from './types';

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
  await undoFinishedTimer(db, entryId, timer, by);
}

/** Undo for any timer that was stopped and saved: removes the entry and the timer keeps running. */
export async function undoFinishedTimer(db: SQLiteDatabase, entryId: string, timer: ActiveTimer, by: string) {
  await deleteEntry(db, entryId);
  await saveTimer(db, timer.babyId, timer.type, timer.segments, by);
}

export type Undo = () => Promise<void>;

/** Adds an entry and returns its Undo (removes it again). */
export async function logEntry<T extends EntryType>(db: SQLiteDatabase, e: NewEntry<T>, by: string): Promise<Undo> {
  const id = await addEntry(db, e, by);
  return () => deleteEntry(db, id);
}

/** Edits an entry and returns its Undo (puts back what it was before this edit). */
export async function editEntry<T extends EntryType>(db: SQLiteDatabase, id: string, e: Omit<NewEntry<T>, 'id' | 'babyId' | 'type'>, by: string): Promise<Undo> {
  const before = await getEntry(db, id);
  await updateEntry(db, id, e, by);
  return async () => {
    if (before) await updateEntry(db, id, { startTime: before.startTime, endTime: before.endTime, notes: before.notes, data: before.data }, by);
  };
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
  what: { type: 'pump'; data: EntryDataMap['pump'] } | { type: 'activity'; data: EntryDataMap['activity'] },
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
