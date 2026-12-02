import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'joey.db';
const DATABASE_VERSION = 1;

/**
 * Local-first schema. Every synced table carries created/updated/deleted timestamps and a
 * version counter so the step-2 sync engine can upload changes and resolve conflicts.
 * `synced = 0` marks rows that still need uploading.
 */
export async function migrateDbIfNeeded(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= DATABASE_VERSION) return;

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

  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}
