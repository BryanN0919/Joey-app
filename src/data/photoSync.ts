// Shares entry photos with the family through Supabase Storage, after each data sync:
// uploads this phone's photos, downloads the ones it's missing, and removes photos no entry uses
// any more (removed from an entry, or its entry deleted more than a day ago, which leaves time for
// Undo). Storage and files are passed in, so this runs in tests without a phone or a server.
import type { SQLiteDatabase } from 'expo-sqlite';
import { notifyChange } from './events';

export const PHOTO_BUCKET = 'family-photos';
/** Deleted entries keep their photos this long, so Undo still finds them. */
export const PHOTO_GRACE_MS = 24 * 60 * 60_000;
/** Most photos moved in one round, so a big backlog never makes a sync drag on. */
const PER_ROUND = 20;
/** After a failed download (not uploaded yet, or offline), wait before trying that photo again. */
const RETRY_MS = 5 * 60_000;

export interface PhotoStore {
  /** Uploads to "<family>/<name>". Resolves when stored, or when it was already there. */
  upload(path: string, bytes: Uint8Array): Promise<void>;
  /** Saves the photo into this phone's photo folder. False if it isn't in storage (yet). */
  fetchTo(path: string, name: string): Promise<boolean>;
  remove(paths: string[]): Promise<void>;
}

export interface PhotoFiles {
  exists(name: string): boolean;
  read(name: string): Promise<Uint8Array>;
  remove(name: string): void;
  /** Every photo file on this phone, with when it was last changed (ms), if known. */
  list(): { name: string; modified: number | null }[];
}

/** `sample`: a development sample entry, whose photos stay on this phone. */
type Ref = { family: string; names: string[]; live: boolean; sample: boolean };

/** Photo names on every entry on this phone; deleted entries count as live during the grace period. */
async function photoRefs(db: SQLiteDatabase, now: number): Promise<Ref[]> {
  const rows = await db.getAllAsync<{ family_id: string; data: string; deleted_at: number | null; synced: number }>(
    `SELECT family_id, data, deleted_at, synced FROM entries WHERE data LIKE '%"photos":[%'`,
  );
  return rows.flatMap((r) => {
    try {
      const names = (JSON.parse(r.data) as { photos?: unknown }).photos;
      if (!Array.isArray(names)) return [];
      return [{ family: r.family_id, names: names.filter((n): n is string => typeof n === 'string'), live: r.deleted_at === null || now - r.deleted_at < PHOTO_GRACE_MS, sample: r.synced === 3 }];
    } catch {
      return [];
    }
  });
}

const retryAt = new Map<string, number>();

export type PhotoSyncResult = { uploaded: number; downloaded: number; removed: number; waiting: number };

export async function syncPhotos(
  db: SQLiteDatabase,
  opts: { familyId: string; canLog: boolean; store: PhotoStore; files: PhotoFiles; now?: number },
): Promise<PhotoSyncResult> {
  const { familyId, canLog, store, files } = opts;
  const now = opts.now ?? Date.now();
  const result: PhotoSyncResult = { uploaded: 0, downloaded: 0, removed: 0, waiting: 0 };
  const refs = await photoRefs(db, now);
  const used = new Set(refs.filter((r) => r.live && !r.sample && r.family === familyId).flatMap((r) => r.names));
  const anywhere = new Set(refs.filter((r) => r.live).flatMap((r) => r.names));
  const known = new Map(
    (await db.getAllAsync<{ name: string; state: string }>('SELECT name, state FROM photo_sync WHERE family_id = ?', familyId)).map((r) => [r.name, r.state]),
  );
  const path = (name: string) => `${familyId}/${name}`;
  let budget = PER_ROUND;

  for (const name of used) {
    if (budget <= 0) {
      result.waiting++;
      continue;
    }
    const here = files.exists(name);
    if (here && !known.has(name)) {
      // A photo taken on this phone that the family doesn't have yet.
      if (!canLog) continue; // view-only: can't add photos, keep it on this phone
      budget--;
      try {
        await store.upload(path(name), await files.read(name));
        await db.runAsync('INSERT OR REPLACE INTO photo_sync (name, family_id, state, at) VALUES (?, ?, ?, ?)', name, familyId, 'uploaded', now);
        result.uploaded++;
      } catch (err) {
        result.waiting++;
        console.info('[joey] photo upload will retry', (err as Error)?.message ?? err);
      }
    } else if (!here) {
      // Taken on another phone: fetch it, unless a recent try found nothing.
      if ((retryAt.get(name) ?? 0) > now) {
        result.waiting++;
        continue;
      }
      budget--;
      try {
        if (await store.fetchTo(path(name), name)) {
          await db.runAsync('INSERT OR REPLACE INTO photo_sync (name, family_id, state, at) VALUES (?, ?, ?, ?)', name, familyId, 'downloaded', now);
          retryAt.delete(name);
          result.downloaded++;
        } else {
          retryAt.set(name, now + RETRY_MS);
          result.waiting++;
        }
      } catch (err) {
        retryAt.set(name, now + RETRY_MS);
        result.waiting++;
        console.info('[joey] photo download will retry', (err as Error)?.message ?? err);
      }
    }
  }

  // No entry uses it any more: take it out of the family's storage (if this person can) and off the phone.
  const unused = [...known.keys()].filter((n) => !used.has(n));
  if (unused.length) {
    try {
      if (canLog) await store.remove(unused.map(path));
      for (const n of unused) {
        if (!anywhere.has(n) && files.exists(n)) files.remove(n);
        await db.runAsync('DELETE FROM photo_sync WHERE name = ? AND family_id = ?', n, familyId);
      }
      result.removed += unused.length;
    } catch (err) {
      console.info('[joey] photo cleanup will retry', (err as Error)?.message ?? err);
    }
  }

  // Leftover files nobody references (a sheet closed without saving, a family left), after a day.
  for (const f of files.list()) {
    if (anywhere.has(f.name) || (f.modified !== null && now - f.modified < PHOTO_GRACE_MS)) continue;
    files.remove(f.name);
  }

  if (result.downloaded) notifyChange('entries'); // screens showing "photo on its way" redraw
  return result;
}

/** For tests: forget the retry timers. */
export function resetPhotoRetries() {
  retryAt.clear();
}
