import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'joey.db';
const DATABASE_VERSION = 5;

/**
 * Local-first schema. Every synced table carries created/updated/deleted timestamps and a
 * version counter so the step-2 sync engine can upload changes and resolve conflicts.
 * `synced = 0` marks rows that still need uploading.
 */
export async function migrateDbIfNeeded(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= DATABASE_VERSION) return ensureColumns(db);

  if (current < 1) {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS babies (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        birth_date TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        version INTEGER NOT NULL DEFAULT 1,
        synced INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY NOT NULL,
        baby_id TEXT NOT NULL,
        type TEXT NOT NULL,
        start_time INTEGER NOT NULL,
        end_time INTEGER,
        notes TEXT,
        data TEXT NOT NULL,
        created_by TEXT NOT NULL,
        updated_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        version INTEGER NOT NULL DEFAULT 1,
        synced INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_entries_baby_time ON entries (baby_id, start_time);
      CREATE INDEX IF NOT EXISTS idx_entries_baby_type_time ON entries (baby_id, type, start_time);

      CREATE TABLE IF NOT EXISTS active_timers (
        id TEXT PRIMARY KEY NOT NULL,
        baby_id TEXT NOT NULL,
        type TEXT NOT NULL,
        segments TEXT NOT NULL,
        started_by TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (baby_id, type)
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
  }

  if (current < 1) await db.execAsync('PRAGMA user_version = 1');

  if (current < 2) {
    // All or nothing: if any statement fails, the phone keeps its version 1 data untouched.
    try {
      await db.execAsync(`BEGIN IMMEDIATE; ${V2} PRAGMA user_version = 2; COMMIT;`);
    } catch (err) {
      await db.execAsync('ROLLBACK').catch(() => {});
      throw err;
    }
  }

  if (current < 3) {
    // Girl / boy look per baby. NULL = not set (neutral look).
    await db.execAsync(`ALTER TABLE babies ADD COLUMN sex TEXT; PRAGMA user_version = 3;`);
  }

  if (current < 4) {
    // Weeks of pregnancy at birth, for adjusted age on growth charts. NULL = full term / not set.
    await addColumn(db, 'babies', 'weeks_at_birth', 'INTEGER');
    await db.execAsync('PRAGMA user_version = 4;');
  }

  if (current < 5) {
    // Which photos this phone has shared with (or fetched from) the family's photo storage.
    await db.execAsync(`${PHOTO_SYNC} PRAGMA user_version = 5;`);
  }
  await ensureColumns(db);
}

/** Adds a column unless it's already there, so an upgrade that half-ran can simply run again. */
async function addColumn(db: SQLiteDatabase, table: string, column: string, type: string) {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${type};`);
}

/**
 * Columns added after version 2, checked by name on every start. A phone whose version number got
 * ahead of its columns (or an interrupted upgrade) repairs itself instead of failing every query.
 */
async function ensureColumns(db: SQLiteDatabase) {
  await addColumn(db, 'babies', 'sex', 'TEXT');
  await addColumn(db, 'babies', 'weeks_at_birth', 'INTEGER');
  await db.execAsync(PHOTO_SYNC);
}

/** state: 'uploaded' (this phone shared it) or 'downloaded' (fetched from the family's storage). */
const PHOTO_SYNC = `CREATE TABLE IF NOT EXISTS photo_sync (
  name TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL,
  state TEXT NOT NULL,
  at INTEGER NOT NULL
);`;

const NOW = `CAST(strftime('%s', 'now') AS INTEGER) * 1000`;
const UUID = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' ||
  substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/**
 * Version 2: families and caregivers. Step 1 had one person per phone, so everything already
 * logged is credited to that person. Authors are caregiver ids from here on, not typed names.
 */
const V2 = `
  CREATE TABLE families (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    version INTEGER NOT NULL DEFAULT 1,
    synced INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE caregivers (
    id TEXT PRIMARY KEY NOT NULL,
    family_id TEXT NOT NULL,
    account_id TEXT,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'parent',
    avatar_color TEXT,
    permission TEXT NOT NULL DEFAULT 'full',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    version INTEGER NOT NULL DEFAULT 1,
    synced INTEGER NOT NULL DEFAULT 0
  );
  -- This phone's link to each family: who "me" is, which family is showing, how far it has pulled.
  CREATE TABLE sync_state (
    family_id TEXT PRIMARY KEY NOT NULL,
    caregiver_id TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 0,
    cursors TEXT NOT NULL DEFAULT '{}'
  );
  CREATE UNIQUE INDEX idx_one_active_family ON sync_state (active) WHERE active = 1;

  ALTER TABLE babies ADD COLUMN family_id TEXT NOT NULL DEFAULT '';
  ALTER TABLE entries ADD COLUMN family_id TEXT NOT NULL DEFAULT '';

  INSERT INTO families (id, created_at, updated_at)
    SELECT ${UUID}, ${NOW}, ${NOW} WHERE EXISTS (SELECT 1 FROM babies);
  INSERT INTO caregivers (id, family_id, display_name, created_at, updated_at)
    SELECT ${UUID}, id, COALESCE((SELECT json_extract(value, '$') FROM settings WHERE key = 'caregiverName'), 'You'), ${NOW}, ${NOW}
    FROM families;
  INSERT INTO sync_state (family_id, caregiver_id, active) SELECT family_id, id, 1 FROM caregivers;
  DELETE FROM settings WHERE key = 'caregiverName' AND EXISTS (SELECT 1 FROM caregivers);

  UPDATE babies SET family_id = (SELECT id FROM families);
  UPDATE entries SET family_id = (SELECT id FROM families),
    created_by = (SELECT id FROM caregivers), updated_by = (SELECT id FROM caregivers)
    WHERE EXISTS (SELECT 1 FROM families);

  -- Rebuilt so finished timers can stay as soft deletes; only one live timer per baby and type.
  ALTER TABLE active_timers RENAME TO active_timers_v1;
  CREATE TABLE active_timers (
    id TEXT PRIMARY KEY NOT NULL,
    family_id TEXT NOT NULL,
    baby_id TEXT NOT NULL,
    type TEXT NOT NULL,
    segments TEXT NOT NULL,
    started_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    version INTEGER NOT NULL DEFAULT 1,
    synced INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX idx_one_live_timer ON active_timers (baby_id, type) WHERE deleted_at IS NULL;
  INSERT INTO active_timers (id, family_id, baby_id, type, segments, started_by, created_at, updated_at)
    SELECT t.id, c.family_id, t.baby_id, t.type, t.segments, c.id, t.updated_at, t.updated_at
    FROM active_timers_v1 t, caregivers c;
  DROP TABLE active_timers_v1;
`;
