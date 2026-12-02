import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { notifyChange } from './events';
import type { ActiveTimer, AnyEntry, Baby, EntryDataMap, EntryType, Segment, Settings, TimerType } from './types';

// ---------- rows ----------

type EntryRow = {
  id: string;
  baby_id: string;
  type: EntryType;
  start_time: number;
  end_time: number | null;
  notes: string | null;
  data: string;
  created_by: string;
  updated_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  version: number;
};

function toEntry(r: EntryRow): AnyEntry {
  return {
    id: r.id,
    babyId: r.baby_id,
    type: r.type,
    startTime: r.start_time,
    endTime: r.end_time,
    notes: r.notes,
    data: JSON.parse(r.data),
    createdBy: r.created_by,
    updatedBy: r.updated_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    version: r.version,
  } as AnyEntry;
}

// ---------- settings ----------

export const DEFAULT_SETTINGS: Settings = { caregiverName: 'You', units: 'oz', use24h: false, nightMode: false };

export async function getSettings(db: SQLiteDatabase): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in out) (out as Record<string, unknown>)[r.key] = JSON.parse(r.value);
  }
  return out;
}

export async function setSetting<K extends keyof Settings>(db: SQLiteDatabase, key: K, value: Settings[K]) {
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, JSON.stringify(value));
  notifyChange('settings');
}

// ---------- babies ----------

export async function getBaby(db: SQLiteDatabase): Promise<Baby | null> {
  const r = await db.getFirstAsync<{ id: string; name: string; birth_date: string }>(
    'SELECT id, name, birth_date FROM babies WHERE deleted_at IS NULL ORDER BY created_at LIMIT 1',
  );
  return r ? { id: r.id, name: r.name, birthDate: r.birth_date } : null;
}

export async function saveBaby(db: SQLiteDatabase, baby: { id?: string; name: string; birthDate: string }): Promise<string> {
  const now = Date.now();
  if (baby.id) {
    await db.runAsync(
      'UPDATE babies SET name = ?, birth_date = ?, updated_at = ?, version = version + 1, synced = 0 WHERE id = ?',
      baby.name,
      baby.birthDate,
      now,
      baby.id,
    );
    notifyChange('babies');
    return baby.id;
  }
  const id = randomUUID();
  await db.runAsync(
    'INSERT INTO babies (id, name, birth_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id,
    baby.name,
    baby.birthDate,
    now,
    now,
  );
  notifyChange('babies');
  return id;
}

// ---------- entries ----------

export type NewEntry<T extends EntryType> = {
  babyId: string;
  type: T;
  startTime: number;
  endTime?: number | null;
  notes?: string | null;
  data: EntryDataMap[T];
};

export async function addEntry<T extends EntryType>(db: SQLiteDatabase, e: NewEntry<T>, by: string): Promise<string> {
  const id = randomUUID();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO entries (id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    e.babyId,
    e.type,
    e.startTime,
    e.endTime ?? null,
    e.notes?.trim() ? e.notes.trim() : null,
    JSON.stringify(e.data),
    by,
    by,
    now,
    now,
  );
  notifyChange('entries');
  return id;
}

export async function updateEntry<T extends EntryType>(
  db: SQLiteDatabase,
  id: string,
  e: Omit<NewEntry<T>, 'babyId' | 'type'>,
  by: string,
) {
  await db.runAsync(
    `UPDATE entries SET start_time = ?, end_time = ?, notes = ?, data = ?, updated_by = ?, updated_at = ?,
       version = version + 1, synced = 0 WHERE id = ?`,
    e.startTime,
    e.endTime ?? null,
    e.notes?.trim() ? e.notes.trim() : null,
    JSON.stringify(e.data),
    by,
    Date.now(),
    id,
  );
  notifyChange('entries');
}

/** Soft delete, so the deletion can sync to other caregivers later. */
export async function deleteEntry(db: SQLiteDatabase, id: string) {
  const now = Date.now();
  await db.runAsync(
    'UPDATE entries SET deleted_at = ?, updated_at = ?, version = version + 1, synced = 0 WHERE id = ?',
    now,
    now,
    id,
  );
  notifyChange('entries');
}

export async function restoreEntry(db: SQLiteDatabase, id: string) {
  await db.runAsync(
    'UPDATE entries SET deleted_at = NULL, updated_at = ?, version = version + 1, synced = 0 WHERE id = ?',
    Date.now(),
    id,
  );
  notifyChange('entries');
}

export async function getEntry(db: SQLiteDatabase, id: string): Promise<AnyEntry | null> {
  const r = await db.getFirstAsync<EntryRow>('SELECT * FROM entries WHERE id = ?', id);
  return r ? toEntry(r) : null;
}

/** Entries that touch [from, to): started inside it, or (for sleep) still overlapping it. */
export async function entriesBetween(db: SQLiteDatabase, babyId: string, from: number, to: number): Promise<AnyEntry[]> {
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT * FROM entries
     WHERE baby_id = ? AND deleted_at IS NULL
       AND start_time < ? AND (start_time >= ? OR (end_time IS NOT NULL AND end_time > ?))
     ORDER BY start_time DESC`,
    babyId,
    to,
    from,
    from,
  );
  return rows.map(toEntry);
}

export async function lastEntryOfTypes(db: SQLiteDatabase, babyId: string, types: EntryType[]): Promise<AnyEntry | null> {
  const marks = types.map(() => '?').join(', ');
  const r = await db.getFirstAsync<EntryRow>(
    `SELECT * FROM entries WHERE baby_id = ? AND deleted_at IS NULL AND type IN (${marks})
     ORDER BY start_time DESC LIMIT 1`,
    babyId,
    ...types,
  );
  return r ? toEntry(r) : null;
}

export async function sleepOverlaps(db: SQLiteDatabase, babyId: string, start: number, end: number, excludeId?: string) {
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT * FROM entries WHERE baby_id = ? AND type = 'sleep' AND deleted_at IS NULL
       AND start_time < ? AND COALESCE(end_time, ?) > ? AND id != ?`,
    babyId,
    end,
    Number.MAX_SAFE_INTEGER,
    start,
    excludeId ?? '',
  );
  return rows.map(toEntry);
}

export async function typeCounts(db: SQLiteDatabase, babyId: string, since: number) {
  return db.getAllAsync<{ type: EntryType; n: number }>(
    `SELECT type, COUNT(*) AS n FROM entries WHERE baby_id = ? AND deleted_at IS NULL AND start_time >= ?
     GROUP BY type ORDER BY n DESC`,
    babyId,
    since,
  );
}

// ---------- active timers ----------

export async function getTimers(db: SQLiteDatabase, babyId: string): Promise<ActiveTimer[]> {
  const rows = await db.getAllAsync<{
    id: string;
    baby_id: string;
    type: TimerType;
    segments: string;
    started_by: string;
    updated_at: number;
  }>('SELECT * FROM active_timers WHERE baby_id = ?', babyId);
  return rows.map((r) => ({
    id: r.id,
    babyId: r.baby_id,
    type: r.type,
    segments: JSON.parse(r.segments),
    startedBy: r.started_by,
    updatedAt: r.updated_at,
  }));
}

export async function saveTimer(db: SQLiteDatabase, babyId: string, type: TimerType, segments: Segment[], by: string) {
  await db.runAsync(
    `INSERT INTO active_timers (id, baby_id, type, segments, started_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (baby_id, type) DO UPDATE SET segments = excluded.segments, updated_at = excluded.updated_at`,
    randomUUID(),
    babyId,
    type,
    JSON.stringify(segments),
    by,
    Date.now(),
  );
  notifyChange('timers');
}

export async function clearTimer(db: SQLiteDatabase, babyId: string, type: TimerType) {
  await db.runAsync('DELETE FROM active_timers WHERE baby_id = ? AND type = ?', babyId, type);
  notifyChange('timers');
}

// ---------- danger zone ----------

export async function deleteAllData(db: SQLiteDatabase) {
  await db.execAsync('DELETE FROM entries; DELETE FROM active_timers; DELETE FROM babies; DELETE FROM settings;');
  notifyChange('entries');
  notifyChange('timers');
  notifyChange('babies');
  notifyChange('settings');
}
