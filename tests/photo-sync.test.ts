// Photo sync engine: two phones with their own databases and photo folders, one shared bucket.
import './expo-stubs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateDbIfNeeded } from '../src/data/db';
import * as repo from '../src/data/repo';
import { PHOTO_GRACE_MS, resetPhotoRetries, syncPhotos, type PhotoFiles, type PhotoStore } from '../src/data/photoSync';
import { open } from './sqlite';

const HOUR = 3600_000;
let bucket: Map<string, Uint8Array>;
beforeEach(() => {
  bucket = new Map();
  resetPhotoRetries();
});

const store: () => PhotoStore & { files?: Map<string, { bytes: Uint8Array; modified: number }> } = () => ({
  upload: async (path, bytes) => void bucket.set(path, bytes),
  fetchTo: async () => false, // replaced per phone, so it writes into that phone's folder
  remove: async (paths) => paths.forEach((p) => bucket.delete(p)),
});

/** A phone: its database, its photo folder, and a store that downloads into that folder. */
async function phone(familyFrom?: { familyId: string; babyId: string }) {
  const db = open();
  await migrateDbIfNeeded(db);
  const me = await repo.ensureFamily(db, 'Sam', null);
  let familyId = me.familyId;
  let babyId = await repo.saveBaby(db, { name: 'Mia', birthDate: '2026-08-01' });
  if (familyFrom) {
    // Join the same family: point this phone's rows at the shared family and baby ids.
    db.raw.exec(`UPDATE babies SET id = '${familyFrom.babyId}', family_id = '${familyFrom.familyId}'; UPDATE caregivers SET family_id = '${familyFrom.familyId}'; UPDATE sync_state SET family_id = '${familyFrom.familyId}'; INSERT OR IGNORE INTO families (id, name, created_at, updated_at) SELECT '${familyFrom.familyId}', name, created_at, updated_at FROM families LIMIT 1;`);
    familyId = familyFrom.familyId;
    babyId = familyFrom.babyId;
  }
  const folder = new Map<string, { bytes: Uint8Array; modified: number }>();
  const files: PhotoFiles = {
    exists: (n) => folder.has(n),
    read: async (n) => folder.get(n)!.bytes,
    remove: (n) => void folder.delete(n),
    list: () => [...folder].map(([name, f]) => ({ name, modified: f.modified })),
  };
  const s = store();
  s.fetchTo = async (path, name) => {
    const b = bucket.get(path);
    if (!b) return false;
    folder.set(name, { bytes: b, modified: Date.now() });
    return true;
  };
  const me2 = (await repo.getMe(db))!;
  return {
    db,
    folder,
    familyId,
    babyId,
    me: me2,
    take: (name: string, modified = Date.now()) => folder.set(name, { bytes: new Uint8Array([1, 2, 3]), modified }),
    sync: (canLog = true, now = Date.now()) => syncPhotos(db, { familyId, canLog, store: s, files, now }),
    log: (id: string, photos: string[]) => repo.addEntry(db, { id, babyId, type: 'note', startTime: Date.now(), data: { photos } }, me2.id),
  };
}

async function twoPhones() {
  const a = await phone();
  const b = await phone({ familyId: a.familyId, babyId: a.babyId });
  return { a, b };
}

test('photo sync: a photo taken on one phone reaches the other, once', async () => {
  const { a, b } = await twoPhones();
  a.take('p1.jpg');
  await a.log('e1', ['p1.jpg']);
  await b.log('e1', ['p1.jpg']); // the entry arrived on B by data sync

  assert.deepEqual(await a.sync(), { uploaded: 1, downloaded: 0, removed: 0, waiting: 0 });
  assert.ok(bucket.has(`${a.familyId}/p1.jpg`), 'stored in the family folder');
  assert.deepEqual(await b.sync(), { uploaded: 0, downloaded: 1, removed: 0, waiting: 0 });
  assert.ok(b.folder.has('p1.jpg'));
  assert.deepEqual(await a.sync(), { uploaded: 0, downloaded: 0, removed: 0, waiting: 0 }, 'nothing to do the second time');
  assert.deepEqual(await b.sync(), { uploaded: 0, downloaded: 0, removed: 0, waiting: 0 });
});

test('photo sync: a photo not uploaded yet is retried later, not on every sync', async () => {
  const { a, b } = await twoPhones();
  a.take('p1.jpg');
  await a.log('e1', ['p1.jpg']);
  await b.log('e1', ['p1.jpg']);
  const t = Date.now();
  assert.equal((await b.sync(true, t)).waiting, 1, 'A hasn’t uploaded yet');
  await a.sync();
  assert.equal((await b.sync(true, t + 60_000)).downloaded, 0, 'waits before trying again');
  assert.equal((await b.sync(true, t + 6 * 60_000)).downloaded, 1);
});

test('photo sync: view-only caregivers see photos but never upload or delete them', async () => {
  const { a, b } = await twoPhones();
  b.take('viewer.jpg');
  await b.log('e2', ['viewer.jpg']);
  assert.equal((await b.sync(false)).uploaded, 0);
  assert.equal(bucket.size, 0);

  a.take('p1.jpg');
  await a.log('e1', ['p1.jpg']);
  await b.log('e1', ['p1.jpg']);
  await a.sync();
  await b.sync(false);
  assert.ok(b.folder.has('p1.jpg'), 'view-only still downloads');
  await repo.updateEntry(b.db, 'e1', { startTime: Date.now(), data: {} }, b.me.id);
  await b.sync(false);
  assert.ok(bucket.has(`${a.familyId}/p1.jpg`), 'a view-only phone never removes from storage');
});

test('photo sync: a photo removed from an entry leaves storage and both phones', async () => {
  const { a, b } = await twoPhones();
  a.take('p1.jpg');
  a.take('p2.jpg');
  await a.log('e1', ['p1.jpg', 'p2.jpg']);
  await b.log('e1', ['p1.jpg', 'p2.jpg']);
  await a.sync();
  await b.sync();

  // p2 removed (on A, then the edit syncs to B).
  for (const p of [a, b]) await repo.updateEntry(p.db, 'e1', { startTime: Date.now(), data: { photos: ['p1.jpg'] } }, p.me.id);
  assert.equal((await a.sync()).removed, 1);
  assert.ok(!bucket.has(`${a.familyId}/p2.jpg`));
  assert.ok(!a.folder.has('p2.jpg'));
  assert.equal((await b.sync()).removed, 1);
  assert.ok(!b.folder.has('p2.jpg'));
  assert.ok(b.folder.has('p1.jpg') && bucket.has(`${a.familyId}/p1.jpg`), 'the other photo stays');
});

test('photo sync: a deleted entry keeps its photos for a day (for Undo), then they go', async () => {
  const { a } = await twoPhones();
  a.take('p1.jpg');
  await a.log('e1', ['p1.jpg']);
  await a.sync();
  await repo.deleteEntry(a.db, 'e1');
  assert.equal((await a.sync(true, Date.now() + HOUR)).removed, 0, 'still within the Undo window');
  assert.ok(bucket.size === 1 && a.folder.has('p1.jpg'));
  assert.equal((await a.sync(true, Date.now() + PHOTO_GRACE_MS + HOUR)).removed, 1);
  assert.equal(bucket.size, 0);
  assert.ok(!a.folder.has('p1.jpg'));
});

test('photo sync: stray files go after a day; sample-entry photos stay on the phone', async () => {
  const { a } = await twoPhones();
  a.take('fresh.jpg'); // picked a moment ago, sheet still open
  a.take('old-stray.jpg', Date.now() - 2 * PHOTO_GRACE_MS); // sheet closed without saving
  a.take('sample.jpg', Date.now() - 2 * PHOTO_GRACE_MS);
  await repo.addSampleEntries(a.db, a.babyId, [{ type: 'note', startTime: Date.now(), data: { photos: ['sample.jpg'] } }], a.me.id);
  const r = await a.sync();
  assert.equal(r.uploaded, 0, 'sample photos are never shared');
  assert.ok(a.folder.has('fresh.jpg'));
  assert.ok(!a.folder.has('old-stray.jpg'));
  assert.ok(a.folder.has('sample.jpg'), 'still used by a sample entry');
});

test('photo sync: a failed upload is retried on the next sync', async () => {
  const { a } = await twoPhones();
  a.take('p1.jpg');
  await a.log('e1', ['p1.jpg']);
  let fail = true;
  const s: PhotoStore = {
    upload: async (path, bytes) => {
      if (fail) throw new Error('offline');
      bucket.set(path, bytes);
    },
    fetchTo: async () => false,
    remove: async () => {},
  };
  const files: PhotoFiles = { exists: (n) => a.folder.has(n), read: async (n) => a.folder.get(n)!.bytes, remove: (n) => void a.folder.delete(n), list: () => [] };
  assert.equal((await syncPhotos(a.db, { familyId: a.familyId, canLog: true, store: s, files })).waiting, 1);
  fail = false;
  assert.equal((await syncPhotos(a.db, { familyId: a.familyId, canLog: true, store: s, files })).uploaded, 1);
});
