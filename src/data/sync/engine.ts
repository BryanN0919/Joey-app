// Pushes this phone's changes, then pulls everyone else's. Knows nothing about React or Supabase.
//
// The `synced` column: 0 = waiting to upload, 1 = same as the server, 2 = the server refused it
// (kept on this phone, retried when Joey next starts or when it's edited), 3 = development sample
// data that never uploads.
//
// Each pulled row is applied by one SQL statement that re-checks `synced`, so an entry saved on
// this phone at the same moment can't be overwritten. The cursor moves only after its rows are
// in, so a crash part-way just pulls them again.
import type { SQLiteDatabase } from 'expo-sqlite';
import { timerWins } from '@/lib/merge';
import { notifyChange, type Topic } from '../events';
import { TABLES, type Row, type SyncApi, type Table } from './types';

const BATCH = 200;

const COLUMNS: Record<Table, string[]> = {
  families: ['id', 'name', 'created_at', 'updated_at', 'deleted_at', 'version'],
  caregivers: ['id', 'family_id', 'account_id', 'display_name', 'role', 'avatar_color', 'permission', 'created_at', 'updated_at', 'deleted_at', 'version'],
  babies: ['id', 'family_id', 'name', 'birth_date', 'sex', 'weeks_at_birth', 'created_at', 'updated_at', 'deleted_at', 'version'],
  entries: ['id', 'family_id', 'baby_id', 'type', 'start_time', 'end_time', 'notes', 'data', 'created_by', 'updated_by', 'created_at', 'updated_at', 'deleted_at', 'version'],
  active_timers: ['id', 'family_id', 'baby_id', 'type', 'segments', 'started_by', 'created_at', 'updated_at', 'deleted_at', 'version'],
};
const JSON_COLUMNS = ['data', 'segments'];
const TOPICS: Record<Table, Topic[]> = {
  families: ['family'],
  caregivers: ['family', 'entries'],
  babies: ['babies'],
  entries: ['entries'],
  active_timers: ['timers'],
};
// Babies before the things that point at them.
const PUSHED: Table[] = ['caregivers', 'babies', 'entries', 'active_timers'];

type Link = { family_id: string; caregiver_id: string; cursors: string; name: string };

/** One full round for every family this account has on this phone. Throws if the server can't be reached. */
export async function syncOnce(db: SQLiteDatabase, api: SyncApi, accountId: string): Promise<void> {
  const touched = new Set<Table>();
  try {
    const mine = await api.myCaregivers(accountId);
    await linkFamilies(db, mine, touched);
    const links = await db.getAllAsync<Link>(
      `SELECT s.family_id, s.caregiver_id, s.cursors, c.display_name AS name
       FROM sync_state s JOIN caregivers c ON c.id = s.caregiver_id WHERE c.account_id = ?`,
      accountId,
    );
    for (const link of links) {
      const server = mine.find((m) => m.id === link.caregiver_id);
      if (server?.deleted_at) {
        await forgetFamily(db, link.family_id);
        TABLES.forEach((t) => touched.add(t));
        continue;
      }
      if (!server) {
        // Never uploaded: create it. Uploaded before but gone now: don't quietly recreate it empty.
        if (link.cursors !== '{}') throw new Error('family_missing');
        await api.createFamily(link.family_id, link.caregiver_id, link.name);
      }
      await pushAll(db, api, link, touched);
      const blocked = await pullAll(db, api, link, touched);
      if (blocked) {
        await pushAll(db, api, link, touched);
        await pullAll(db, api, link, touched);
      }
    }
  } finally {
    const topics = new Set([...touched].flatMap((t) => TOPICS[t]));
    topics.forEach(notifyChange);
  }
}

/** A new phone signing in to an existing account: bring in the families it belongs to. */
async function linkFamilies(db: SQLiteDatabase, mine: Row[], touched: Set<Table>) {
  for (const c of mine) {
    if (c.deleted_at) continue;
    const known = await db.getFirstAsync('SELECT 1 FROM sync_state WHERE family_id = ?', c.family_id);
    if (known) continue;
    await applyRow(db, 'caregivers', c);
    await db.runAsync(
      `INSERT INTO sync_state (family_id, caregiver_id, active)
       SELECT ?, ?, CASE WHEN EXISTS (SELECT 1 FROM sync_state WHERE active = 1) THEN 0 ELSE 1 END`,
      c.family_id,
      c.id,
    );
    touched.add('caregivers');
  }
}

async function pushAll(db: SQLiteDatabase, api: SyncApi, link: Link, touched: Set<Table>) {
  const fresh: string[] = []; // new entries this caregiver logged, for push notifications
  for (const table of PUSHED) {
    for (;;) {
      // Only your own caregiver row can be changed this way.
      const rows = await db.getAllAsync<Row>(
        `SELECT ${COLUMNS[table].join(', ')} FROM ${table} WHERE family_id = ? AND synced = 0
         ${table === 'caregivers' ? 'AND id = ?' : ''} ORDER BY created_at LIMIT ${BATCH}`,
        ...(table === 'caregivers' ? [link.family_id, link.caregiver_id] : [link.family_id]),
      );
      if (!rows.length) break;
      const results = await api.push(
        link.family_id,
        rows.map((row) => ({ table, row: fromLocal(row) })),
      );
      if (results.length !== rows.length) throw new Error('push_result_mismatch');
      for (let i = 0; i < rows.length; i++) {
        const sent = rows[i];
        const r = results[i];
        // If it was edited again while uploading, the version moved on and it stays at 0.
        const settled = r.status === 'rejected' && !r.row ? 2 : 1;
        if (table === 'entries' && r.status === 'ok' && sent.version === 1 && !sent.deleted_at && sent.created_by === link.caregiver_id) fresh.push(sent.id);
        await db.runAsync(`UPDATE ${table} SET synced = ? WHERE id = ? AND version = ? AND updated_at = ? AND synced = 0`, settled, sent.id, sent.version, sent.updated_at);
        if (r.status !== 'ok') {
          console.info(`[joey] sync ${table} ${r.status}${r.reason ? `: ${r.reason}` : ''}`);
          if (r.row) await applyRow(db, table, r.row);
          touched.add(table);
        }
      }
      if (rows.length < BATCH) break;
    }
  }
  // Never holds up or fails the sync: a missed push only means someone hears later.
  if (fresh.length && api.notify) api.notify(fresh).catch((err) => console.info('[joey] push notify skipped', err?.message ?? err));
}

/** Returns true if a timer has to wait until this phone's own timer is uploaded. */
async function pullAll(db: SQLiteDatabase, api: SyncApi, link: Link, touched: Set<Table>): Promise<boolean> {
  let blocked = false;
  const cur = await db.getFirstAsync<{ cursors: string }>('SELECT cursors FROM sync_state WHERE family_id = ?', link.family_id);
  const cursors: Partial<Record<Table, number>> = JSON.parse(cur?.cursors ?? '{}');
  for (const table of TABLES) {
    for (;;) {
      const rows = await api.pull(table, link.family_id, cursors[table] ?? 0, BATCH);
      let stop = false;
      for (const row of rows) {
        if (!(await applyRow(db, table, row))) {
          blocked = stop = true;
          break;
        }
        cursors[table] = Number(row.server_seq);
        touched.add(table);
      }
      if (rows.length) await db.runAsync('UPDATE sync_state SET cursors = ? WHERE family_id = ?', JSON.stringify(cursors), link.family_id);
      if (stop || rows.length < BATCH) break;
    }
  }
  return blocked;
}

/** Stores the server's copy unless this phone has a newer unsent change. Deletes always apply. */
async function applyRow(db: SQLiteDatabase, table: Table, row: Row): Promise<boolean> {
  if (table === 'active_timers' && !row.deleted_at) {
    const rival = await db.getFirstAsync<{ id: string; segments: string; synced: number }>(
      'SELECT id, segments, synced FROM active_timers WHERE baby_id = ? AND type = ? AND id != ? AND deleted_at IS NULL',
      row.baby_id,
      row.type,
      row.id,
    );
    if (rival) {
      const mineWins = timerWins({ id: rival.id, segments: JSON.parse(rival.segments) }, { id: row.id, segments: row.segments });
      if (rival.synced === 0 && mineWins) return false;
      await db.runAsync(
        'UPDATE active_timers SET deleted_at = ?, updated_at = updated_at + 1, version = version + 1, synced = 0 WHERE id = ?',
        Date.now(),
        rival.id,
      );
    }
  }
  const cols = COLUMNS[table];
  // A column the server doesn't send yet (its migration not applied) keeps the phone's value.
  const updated = cols.slice(1).filter((c) => c in row);
  await db.runAsync(
    `INSERT INTO ${table} (${cols.join(', ')}, synced) VALUES (${cols.map(() => '?').join(', ')}, 1)
     ON CONFLICT (id) DO UPDATE SET ${updated.map((c) => `${c} = excluded.${c}`).join(', ')}, synced = 1
     WHERE ${table}.synced != 0 OR excluded.deleted_at IS NOT NULL`,
    ...cols.map((c) => (JSON_COLUMNS.includes(c) ? JSON.stringify(row[c]) : (row[c] ?? null))),
  );
  return true;
}

function fromLocal(row: Row): Row {
  const out: Row = { ...row };
  for (const c of JSON_COLUMNS) if (typeof out[c] === 'string') out[c] = JSON.parse(out[c]);
  return out;
}

/** This person was removed from the family: none of its data stays on their phone. */
async function forgetFamily(db: SQLiteDatabase, familyId: string) {
  for (const t of ['entries', 'active_timers', 'babies', 'caregivers', 'sync_state', 'photo_sync']) await db.runAsync(`DELETE FROM ${t} WHERE family_id = ?`, familyId);
  await db.runAsync('DELETE FROM families WHERE id = ?', familyId);
  await db.runAsync(
    'UPDATE sync_state SET active = 1 WHERE family_id = (SELECT family_id FROM sync_state LIMIT 1) AND NOT EXISTS (SELECT 1 FROM sync_state WHERE active = 1)',
  );
}

export async function pendingCounts(db: SQLiteDatabase): Promise<{ waiting: number; refused: number }> {
  const parts = ['babies', 'entries', 'active_timers', 'caregivers'].map((t) => `SELECT synced FROM ${t} WHERE synced != 1`);
  const r = await db.getFirstAsync<{ waiting: number; refused: number }>(
    `SELECT COALESCE(SUM(synced = 0), 0) AS waiting, COALESCE(SUM(synced = 2), 0) AS refused FROM (${parts.join(' UNION ALL ')})`,
  );
  return r ?? { waiting: 0, refused: 0 };
}

/** Give refused changes another chance, once per app start. */
export async function retryRefused(db: SQLiteDatabase) {
  for (const t of ['babies', 'entries', 'active_timers', 'caregivers']) await db.runAsync(`UPDATE ${t} SET synced = 0 WHERE synced = 2`);
}
