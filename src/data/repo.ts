import type { SampleEntry } from '../lib/sampleData';
import type { SleepPlan } from '../lib/sleepPlan';
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { notifyChange } from './events';
import type { ActiveTimer, AnyEntry, Baby, BabySex, ReminderPrefs, Caregiver, Entry, EntryDataMap, EntryType, FamilyLink, Me, Segment, Settings, TimerType } from './types';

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
  created_name: string | null;
  updated_name: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  version: number;
};

/** Every entry read goes through this, so authors come back with their current names. */
const ENTRY = `SELECT e.*, cb.display_name AS created_name, ub.display_name AS updated_name FROM entries e
  LEFT JOIN caregivers cb ON cb.id = e.created_by LEFT JOIN caregivers ub ON ub.id = e.updated_by`;

/** Keeps updated_at moving forward even if this phone's clock is behind the last editor's. */
// Sample rows (synced = 3) stay local-only even after an edit.
const BUMP = 'updated_at = MAX(?, updated_at + 1), version = version + 1, synced = CASE WHEN synced = 3 THEN 3 ELSE 0 END';

function toEntry(r: EntryRow): AnyEntry {
  return {
    id: r.id,
    babyId: r.baby_id,
    type: r.type,
    startTime: r.start_time,
    endTime: r.end_time,
    notes: r.notes,
    data: JSON.parse(r.data),
    createdBy: r.created_name ?? 'Caregiver',
    updatedBy: r.updated_name ?? 'Caregiver',
    createdById: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    version: r.version,
  } as AnyEntry;
}

// ---------- settings ----------

export const DEFAULT_REMINDERS: ReminderPrefs = {
  feed: { on: false, hours: 3 },
  pump: { on: false, hours: 3 },
  medicine: false,
  visits: false,
  quiet: { on: false, start: 22 * 60, end: 6 * 60 },
  caregivers: { on: false, types: ['bottle', 'breast', 'sleep', 'diaper', 'medicine'] },
};

export const DEFAULT_SETTINGS: Settings = { units: 'oz', weight: 'lb', length: 'in', temperature: 'F', use24h: false, appearance: 'system', nightMode: false, sounds: true, napReminders: false, reminders: DEFAULT_REMINDERS };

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

// ---------- sleep plan ----------
// Kept on this phone in the settings table, one per baby. (Sharing it with caregivers would need a
// server table; for now each phone has its own.)

const planKey = (babyId: string) => `sleepPlan:${babyId}`;

export async function getSleepPlan(db: SQLiteDatabase, babyId: string): Promise<SleepPlan | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', planKey(babyId));
  if (!r) return null;
  try {
    const plan = JSON.parse(r.value) as SleepPlan;
    return plan.version === 1 ? plan : null;
  } catch {
    return null;
  }
}

export async function saveSleepPlan(db: SQLiteDatabase, plan: SleepPlan) {
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', planKey(plan.babyId), JSON.stringify(plan));
  notifyChange('settings');
}

export async function deleteSleepPlan(db: SQLiteDatabase, babyId: string) {
  await db.runAsync('DELETE FROM settings WHERE key = ?', planKey(babyId));
  notifyChange('settings');
}

// ---------- family and caregivers ----------

export async function getMe(db: SQLiteDatabase): Promise<Me | null> {
  return db.getFirstAsync<Me>(
    `SELECT c.id, c.family_id AS familyId, c.account_id AS accountId, c.display_name AS name, c.permission
     FROM sync_state s JOIN caregivers c ON c.id = s.caregiver_id WHERE s.active = 1`,
  );
}

/** Makes sure this phone has a family with "me" in it. The ids are reused when the family is uploaded. */
export async function ensureFamily(db: SQLiteDatabase, myName: string, accountId: string | null): Promise<Me> {
  const existing = await getMe(db);
  if (existing) {
    await renameMe(db, myName);
    return { ...existing, name: myName };
  }
  const familyId = randomUUID();
  const id = randomUUID();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT INTO families (id, created_at, updated_at) VALUES (?, ?, ?)', familyId, now, now);
    await db.runAsync(
      'INSERT INTO caregivers (id, family_id, account_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      familyId,
      accountId,
      myName,
      now,
      now,
    );
    await db.runAsync('INSERT INTO sync_state (family_id, caregiver_id, active) VALUES (?, ?, 1)', familyId, id);
  });
  notifyChange('family');
  return { id, familyId, accountId, name: myName, permission: 'full' };
}

/** The person said yes to adding this phone's existing data to their account. Never changes an existing owner. */
export async function claimFamily(db: SQLiteDatabase, accountId: string) {
  await db.runAsync(
    'UPDATE caregivers SET account_id = ? WHERE account_id IS NULL AND id = (SELECT caregiver_id FROM sync_state WHERE active = 1)',
    accountId,
  );
  notifyChange('family');
}

export async function renameMe(db: SQLiteDatabase, name: string) {
  await db.runAsync(
    `UPDATE caregivers SET display_name = ?, ${BUMP} WHERE id = (SELECT caregiver_id FROM sync_state WHERE active = 1)`,
    name,
    Date.now(),
  );
  notifyChange('family');
  notifyChange('entries'); // entries show the author's name
}

export async function getCaregivers(db: SQLiteDatabase, familyId: string): Promise<Caregiver[]> {
  return db.getAllAsync<Caregiver>(
    `SELECT c.id, c.display_name AS name, c.role, c.permission,
       (SELECT MAX(e.created_at) FROM entries e WHERE e.created_by = c.id AND e.deleted_at IS NULL) AS lastLoggedAt
     FROM caregivers c WHERE c.family_id = ? AND c.deleted_at IS NULL ORDER BY c.created_at`,
    familyId,
  );
}

export async function getFamilies(db: SQLiteDatabase): Promise<FamilyLink[]> {
  const rows = await db.getAllAsync<{ familyId: string; babyName: string | null; active: number }>(
    `SELECT s.family_id AS familyId, s.active,
       (SELECT group_concat(name, ' & ') FROM (SELECT b.name FROM babies b WHERE b.family_id = s.family_id AND b.deleted_at IS NULL ORDER BY b.created_at, b.id)) AS babyName
     FROM sync_state s ORDER BY s.rowid`,
  );
  return rows.map((r) => ({ ...r, active: r.active === 1 }));
}

/** Families that would be erased with this account, because nobody else has full access. */
export async function soleFullFamilies(db: SQLiteDatabase): Promise<FamilyLink[]> {
  const rows = await db.getAllAsync<{ family_id: string }>(
    `SELECT s.family_id FROM sync_state s WHERE NOT EXISTS (SELECT 1 FROM caregivers o
       WHERE o.family_id = s.family_id AND o.id != s.caregiver_id AND o.permission = 'full' AND o.deleted_at IS NULL AND o.account_id IS NOT NULL)`,
  );
  return (await getFamilies(db)).filter((f) => rows.some((r) => r.family_id === f.familyId));
}

/** Shows another family on this phone. Returns false if it (or its baby) hasn't been downloaded yet. */
export async function switchFamily(db: SQLiteDatabase, familyId: string): Promise<boolean> {
  const target = (await getFamilies(db)).find((f) => f.familyId === familyId);
  if (!target?.babyName) return false;
  if (!target.active) {
    await db.withTransactionAsync(async () => {
      await db.runAsync('UPDATE sync_state SET active = 0 WHERE active = 1');
      await db.runAsync('UPDATE sync_state SET active = 1 WHERE family_id = ?', familyId);
    });
  }
  for (const t of ['family', 'babies', 'timers', 'entries'] as const) notifyChange(t);
  return true;
}

// ---------- babies ----------

/** Every baby in the family being shown, oldest record first. */
export async function getBabies(db: SQLiteDatabase): Promise<Baby[]> {
  return db.getAllAsync<Baby>(
    `SELECT b.id, b.family_id AS familyId, b.name, b.birth_date AS birthDate, b.sex, b.weeks_at_birth AS weeksAtBirth FROM babies b
     JOIN sync_state s ON s.family_id = b.family_id AND s.active = 1
     WHERE b.deleted_at IS NULL ORDER BY b.created_at, b.id`,
  );
}

/** Which baby each family shows is remembered on this phone only, in settings as "baby:<family id>". */
const BABY_KEY = 'baby:';

/** The baby being shown: the one picked on this phone, or the first if that one is gone. */
export async function getBaby(db: SQLiteDatabase): Promise<Baby | null> {
  const babies = await getBabies(db);
  if (!babies.length) return null;
  const picked = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', BABY_KEY + babies[0].familyId);
  const id = picked ? JSON.parse(picked.value) : null;
  return babies.find((b) => b.id === id) ?? babies[0];
}

export async function selectBaby(db: SQLiteDatabase, baby: Pick<Baby, 'id' | 'familyId'>) {
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', BABY_KEY + baby.familyId, JSON.stringify(baby.id));
  notifyChange('babies');
}

/** Removes one baby with all its entries and timers. The last baby can't be removed this way. */
export async function removeBaby(db: SQLiteDatabase, id: string): Promise<boolean> {
  const babies = await getBabies(db);
  if (babies.length < 2 || !babies.some((b) => b.id === id)) return false;
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const [table, column] of [['entries', 'baby_id'], ['active_timers', 'baby_id'], ['babies', 'id']]) {
      await db.runAsync(`UPDATE ${table} SET deleted_at = ?, ${BUMP} WHERE ${column} = ? AND deleted_at IS NULL`, now, now, id);
    }
  });
  for (const t of ['babies', 'timers', 'entries'] as const) notifyChange(t);
  return true;
}

/** `sex` or `weeksAtBirth` left out keeps what the baby already has; null clears it. */
export async function saveBaby(
  db: SQLiteDatabase,
  baby: { id?: string; name: string; birthDate: string; sex?: BabySex | null; weeksAtBirth?: number | null },
): Promise<string> {
  const now = Date.now();
  if (baby.id) {
    const keepSex = baby.sex === undefined;
    const keepWeeks = baby.weeksAtBirth === undefined;
    await db.runAsync(
      `UPDATE babies SET name = ?, birth_date = ?, sex = ${keepSex ? 'sex' : '?'}, weeks_at_birth = ${keepWeeks ? 'weeks_at_birth' : '?'}, ${BUMP} WHERE id = ? AND deleted_at IS NULL`,
      baby.name,
      baby.birthDate,
      ...(keepSex ? [] : [baby.sex ?? null]),
      ...(keepWeeks ? [] : [baby.weeksAtBirth ?? null]),
      now,
      baby.id,
    );
    notifyChange('babies');
    return baby.id;
  }
  const me = await getMe(db);
  if (!me) throw new Error('saveBaby needs a family; call ensureFamily first');
  const id = randomUUID();
  await db.runAsync(
    'INSERT INTO babies (id, family_id, name, birth_date, sex, weeks_at_birth, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    me.familyId,
    baby.name,
    baby.birthDate,
    baby.sex ?? null,
    baby.weeksAtBirth ?? null,
    now,
    now,
  );
  notifyChange('babies');
  return id;
}

// ---------- entries ----------

export type NewEntry<T extends EntryType> = {
  /** Set when a timer becomes an entry: the timer's id, so two phones stopping it make one entry. */
  id?: string;
  babyId: string;
  type: T;
  startTime: number;
  endTime?: number | null;
  notes?: string | null;
  data: EntryDataMap[T];
};

export async function addEntry<T extends EntryType>(db: SQLiteDatabase, e: NewEntry<T>, by: string): Promise<string> {
  const id = e.id ?? randomUUID();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO entries (id, family_id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, updated_at)
     VALUES (?, COALESCE((SELECT family_id FROM babies WHERE id = ?), ''), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO NOTHING`,
    id,
    e.babyId,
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
  e: Omit<NewEntry<T>, 'id' | 'babyId' | 'type'>,
  by: string,
) {
  await db.runAsync(
    `UPDATE entries SET start_time = ?, end_time = ?, notes = ?, data = ?, updated_by = ?, ${BUMP}
     WHERE id = ? AND deleted_at IS NULL`,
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
    `UPDATE entries SET deleted_at = ?, ${BUMP} WHERE id = ? AND deleted_at IS NULL`,
    now,
    now,
    id,
  );
  notifyChange('entries');
}

/** Undo for delete. Makes a copy with a new id, because a synced delete always wins over later edits. */
export async function restoreEntry(db: SQLiteDatabase, id: string) {
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO entries (id, family_id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, updated_at, synced)
     SELECT ?, family_id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, ?, CASE WHEN synced = 3 THEN 3 ELSE 0 END
     FROM entries WHERE id = ? AND deleted_at IS NOT NULL`,
    randomUUID(),
    now,
    id,
  );
  notifyChange('entries');
}

// ---------- caregiver alerts ----------
// Rows pulled from the server get new rowids, so "rowid above the last one seen" finds entries that
// just arrived on this phone, even ones another caregiver logged offline hours ago.

export async function maxEntryRowid(db: SQLiteDatabase): Promise<number> {
  const r = await db.getFirstAsync<{ n: number | null }>('SELECT MAX(rowid) AS n FROM entries');
  return r?.n ?? 0;
}

export async function arrivedFromOthers(db: SQLiteDatabase, afterRowid: number, myCaregiverId: string): Promise<{ rowid: number; entries: AnyEntry[] }> {
  const rows = await db.getAllAsync<EntryRow & { rid: number }>(
    `${ENTRY.replace('SELECT ', 'SELECT e.rowid AS rid, ')}
     WHERE e.rowid > ? AND e.created_by != ? AND e.deleted_at IS NULL AND e.synced = 1
     ORDER BY e.rowid`,
    afterRowid,
    myCaregiverId,
  );
  const top = rows.length ? Math.max(...rows.map((r) => r.rid)) : afterRowid;
  return { rowid: top, entries: rows.map(toEntry) };
}

/** Entries with photos, and every milestone, newest first: the memories timeline. */
export async function memories(db: SQLiteDatabase, babyId: string): Promise<AnyEntry[]> {
  const rows = await db.getAllAsync<EntryRow>(
    `${ENTRY} WHERE e.baby_id = ? AND e.deleted_at IS NULL AND (e.type = 'milestone' OR e.data LIKE '%"photos":["%')
     ORDER BY e.start_time DESC`,
    babyId,
  );
  return rows.map(toEntry);
}

// ---------- sample data (development only) ----------
// Sample entries use synced = 3: the sync engine uploads only synced = 0, so they never leave this
// phone or reach other caregivers, and clearing them can delete for real.

export async function addSampleEntries(db: SQLiteDatabase, babyId: string, entries: SampleEntry[], by: string): Promise<number> {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const e of entries) {
      await db.runAsync(
        `INSERT INTO entries (id, family_id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, updated_at, synced)
         VALUES (?, COALESCE((SELECT family_id FROM babies WHERE id = ?), ''), ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 3)`,
        randomUUID(), babyId, babyId, e.type, e.startTime, e.endTime ?? null, JSON.stringify(e.data), by, by, now, now,
      );
    }
  });
  notifyChange('entries');
  return entries.length;
}

export async function clearSampleEntries(db: SQLiteDatabase, babyId: string): Promise<number> {
  const r = await db.runAsync('DELETE FROM entries WHERE baby_id = ? AND synced = 3', babyId);
  notifyChange('entries');
  return r.changes;
}

export async function countSampleEntries(db: SQLiteDatabase, babyId: string): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM entries WHERE baby_id = ? AND synced = 3', babyId);
  return r?.n ?? 0;
}

export async function getEntry(db: SQLiteDatabase, id: string): Promise<AnyEntry | null> {
  const r = await db.getFirstAsync<EntryRow>(`${ENTRY} WHERE e.id = ?`, id);
  return r ? toEntry(r) : null;
}

/** Entries that touch [from, to): started inside it, or (for sleep) still overlapping it. */
export async function entriesBetween(db: SQLiteDatabase, babyId: string, from: number, to: number): Promise<AnyEntry[]> {
  const rows = await db.getAllAsync<EntryRow>(
    `${ENTRY}
     WHERE e.baby_id = ? AND e.deleted_at IS NULL
       AND e.start_time < ? AND (e.start_time >= ? OR (e.end_time IS NOT NULL AND e.end_time > ?))
     ORDER BY e.start_time DESC`,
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
    `${ENTRY} WHERE e.baby_id = ? AND e.deleted_at IS NULL AND e.type IN (${marks})
     ORDER BY e.start_time DESC LIMIT 1`,
    babyId,
    ...types,
  );
  return r ? toEntry(r) : null;
}

/** Everything logged of one type, newest first. Used for saved foods and medicines, last doses and reached milestones. */
export async function entriesOfType<T extends EntryType>(db: SQLiteDatabase, babyId: string, type: T): Promise<Entry<T>[]> {
  const rows = await db.getAllAsync<EntryRow>(
    `${ENTRY} WHERE e.baby_id = ? AND e.type = ? AND e.deleted_at IS NULL ORDER BY e.start_time DESC`,
    babyId,
    type,
  );
  return rows.map(toEntry) as unknown as Entry<T>[];
}

export async function sleepOverlaps(db: SQLiteDatabase, babyId: string, start: number, end: number, excludeId?: string) {
  const rows = await db.getAllAsync<EntryRow>(
    `${ENTRY} WHERE e.baby_id = ? AND e.type = 'sleep' AND e.deleted_at IS NULL
       AND e.start_time < ? AND COALESCE(e.end_time, ?) > ? AND e.id != ?`,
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

/** Running and paused timers of these babies. */
export async function getTimers(db: SQLiteDatabase, ...babyIds: string[]): Promise<ActiveTimer[]> {
  const rows = await db.getAllAsync<{
    id: string;
    baby_id: string;
    type: TimerType;
    segments: string;
    started_by: string;
    updated_at: number;
  }>(`SELECT * FROM active_timers WHERE baby_id IN (${babyIds.map(() => '?').join(', ')}) AND deleted_at IS NULL`, ...babyIds);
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
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO active_timers (id, family_id, baby_id, type, segments, started_by, created_at, updated_at)
     VALUES (?, COALESCE((SELECT family_id FROM babies WHERE id = ?), ''), ?, ?, ?, ?, ?, ?)
     ON CONFLICT (baby_id, type) WHERE deleted_at IS NULL DO UPDATE SET segments = excluded.segments,
       updated_at = MAX(excluded.updated_at, updated_at + 1), version = version + 1, synced = 0`,
    randomUUID(),
    babyId,
    babyId,
    type,
    JSON.stringify(segments),
    by,
    now,
    now,
  );
  notifyChange('timers');
}

export async function clearTimer(db: SQLiteDatabase, babyId: string, type: TimerType) {
  const now = Date.now();
  await db.runAsync(`UPDATE active_timers SET deleted_at = ?, ${BUMP} WHERE baby_id = ? AND type = ? AND deleted_at IS NULL`, now, now, babyId, type);
  notifyChange('timers');
}

// ---------- danger zone ----------

/** Clears this phone only. Units, clock and Night Mode belong to the phone, so they stay. */
export async function deleteAllData(db: SQLiteDatabase) {
  await db.execAsync('DELETE FROM entries; DELETE FROM active_timers; DELETE FROM babies; DELETE FROM caregivers; DELETE FROM families; DELETE FROM sync_state; DELETE FROM photo_sync;' + `DELETE FROM settings WHERE key LIKE '${BABY_KEY}%'; DELETE FROM settings WHERE key LIKE 'sleepPlan:%';`);
  notifyChange('entries');
  notifyChange('timers');
  notifyChange('babies');
  notifyChange('family');
}
