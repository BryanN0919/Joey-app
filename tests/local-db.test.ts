// Runs the on-device database code against real SQLite (node:sqlite), including the step 1 upgrade.
import './expo-stubs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { open } from './sqlite';
import { migrateDbIfNeeded } from '../src/data/db';
import * as repo from '../src/data/repo';
import { pendingCounts } from '../src/data/sync/engine';
import { sampleHistory } from '../src/lib/sampleData';
import { editEntry, finishTimer, logEntry, saveBreastTimer, setUpBaby, startSleep, stopSleep, undoFinishedTimer, undoStopSleep } from '../src/data/actions';

const all = (db: any, sql: string) => db.raw.prepare(sql).all().map((r: object) => ({ ...r })) as any[];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The exact step 1 schema, taken from the step 1 commit. */
function openV1() {
  const src = execSync('git show 8ab1c2d:src/data/db.ts', { encoding: 'utf8' });
  const db = open();
  db.raw.exec(src.match(/execAsync\(`([\s\S]*?)`\)/)![1]);
  db.raw.exec('PRAGMA user_version = 1');
  return db;
}
function fillV1(db: any) {
  db.raw.exec(`
    INSERT INTO settings VALUES ('caregiverName', '"Sam"'), ('units', '"ml"');
    INSERT INTO babies (id, name, birth_date, created_at, updated_at) VALUES ('b1', 'Mia', '2026-08-01', 1, 1);
    INSERT INTO entries (id, baby_id, type, start_time, data, created_by, updated_by, created_at, updated_at, deleted_at, version) VALUES
      ('e1', 'b1', 'diaper', 100, '{"kind":"wet"}', 'You', 'Sam', 1, 5, NULL, 3),
      ('e2', 'b1', 'diaper', 200, '{"kind":"dry"}', 'Sam', 'Sam', 1, 6, 6, 2);
    INSERT INTO active_timers VALUES ('t1', 'b1', 'sleep', '[{"start":300}]', 'Sam', 300);
  `);
}

async function fresh() {
  const db = open();
  await migrateDbIfNeeded(db);
  const me = await repo.ensureFamily(db, 'Sam', null);
  const babyId = await repo.saveBaby(db, { name: 'Mia', birthDate: '2026-08-01', sex: null });
  return { db, me, babyId };
}

test('local db: upgrading step 1 data keeps every entry, setting and running timer', async () => {
  const db = openV1();
  fillV1(db);
  await migrateDbIfNeeded(db);
  const me = (await repo.getMe(db))!;
  assert.equal(me.name, 'Sam');
  assert.match(me.id, UUID);
  assert.match(me.familyId, UUID);
  assert.deepEqual(await repo.getBaby(db), { id: 'b1', familyId: me.familyId, name: 'Mia', birthDate: '2026-08-01', sex: null, weeksAtBirth: null });
  assert.equal((await repo.getSettings(db)).units, 'ml');
  const e1 = (await repo.getEntry(db, 'e1'))!;
  assert.deepEqual([e1.createdBy, e1.updatedBy, e1.createdById, e1.version, e1.updatedAt], ['Sam', 'Sam', me.id, 3, 5]);
  assert.deepEqual(all(db, 'SELECT id, deleted_at, family_id FROM entries ORDER BY id'), [
    { id: 'e1', deleted_at: null, family_id: me.familyId },
    { id: 'e2', deleted_at: 6, family_id: me.familyId },
  ]);
  const [t] = await repo.getTimers(db, 'b1');
  assert.deepEqual([t.id, t.segments, t.startedBy], ['t1', [{ start: 300 }], me.id]);
  await migrateDbIfNeeded(db); // running again changes nothing
  assert.equal(all(db, 'SELECT * FROM families').length, 1);
});

test('local db: a failed upgrade leaves step 1 data exactly as it was', async () => {
  const db = openV1();
  fillV1(db);
  db.raw.exec('CREATE TABLE active_timers_v1 (x)'); // makes a late step fail
  const before = all(db, 'SELECT * FROM entries');
  await assert.rejects(migrateDbIfNeeded(db));
  assert.deepEqual(all(db, 'SELECT * FROM entries'), before);
  assert.equal(all(db, 'PRAGMA user_version')[0].user_version, 1);
  assert.equal(all(db, `SELECT name FROM sqlite_master WHERE name = 'families'`).length, 0);
});

test('local db: upgrading before setup was finished, then setting up', async () => {
  const db = openV1();
  await migrateDbIfNeeded(db);
  assert.equal(await repo.getMe(db), null);
  assert.equal(await repo.getBaby(db), null);
  await repo.ensureFamily(db, 'Sam', null);
  await repo.ensureFamily(db, 'Alex', null); // a retry reuses the family
  await repo.saveBaby(db, { name: 'Mia', birthDate: '2026-08-01', sex: null });
  assert.equal((await repo.getMe(db))!.name, 'Alex');
  assert.equal(all(db, 'SELECT * FROM families').length, 1);
  assert.equal((await repo.getBaby(db))!.name, 'Mia');
});

test('local db: saving setup twice keeps one baby with the latest details', async () => {
  const db = open();
  await migrateDbIfNeeded(db);
  await setUpBaby(db, 'Sam', null, { name: 'Mia', birthDate: '2026-08-01', sex: null });
  await setUpBaby(db, 'Alex', null, { name: 'Maya', birthDate: '2026-08-02' });
  assert.deepEqual(all(db, 'SELECT name, birth_date FROM babies'), [{ name: 'Maya', birth_date: '2026-08-02' }]);
  assert.equal((await repo.getMe(db))!.name, 'Alex');
});

test('local db: stopping a timer twice makes one entry; undo starts a new timer', async () => {
  const { db, me, babyId } = await fresh();
  await startSleep(db, babyId, me.id, Date.now() - 60_000);
  const [t] = await repo.getTimers(db, babyId);
  const id = await stopSleep(db, t, me.id);
  await stopSleep(db, t, me.id);
  assert.equal(id, t.id);
  assert.equal(all(db, 'SELECT * FROM entries').length, 1);
  assert.equal((await repo.getTimers(db, babyId)).length, 0);
  assert.equal(all(db, 'SELECT * FROM active_timers WHERE deleted_at IS NOT NULL').length, 1);
  await undoStopSleep(db, id, t, me.id);
  const [again] = await repo.getTimers(db, babyId);
  assert.notEqual(again.id, t.id);
  assert.deepEqual(again.segments, t.segments);
  await stopSleep(db, again, me.id);
  assert.equal((await repo.entriesBetween(db, babyId, 0, Date.now() + 1)).length, 1);
});

test('local db: editing a running timer keeps its id', async () => {
  const { db, me, babyId } = await fresh();
  await repo.saveTimer(db, babyId, 'breast', [{ side: 'left', start: 1000 }], me.id);
  const [a] = await repo.getTimers(db, babyId);
  await repo.saveTimer(db, babyId, 'breast', [{ side: 'left', start: 1000, end: 61_000 }], me.id);
  const [b] = await repo.getTimers(db, babyId);
  assert.equal(b.id, a.id);
  assert.equal(await saveBreastTimer(db, b, me.id), a.id);
  const e = (await repo.getEntry(db, a.id))!;
  assert.equal(e.type === 'breast' && e.data.leftSeconds, 60);
});

test('local db: undo delete makes a new entry; renaming yourself updates past entries', async () => {
  const { db, me, babyId } = await fresh();
  const id = await repo.addEntry(db, { babyId, type: 'diaper', startTime: 50, data: { kind: 'wet' } }, me.id);
  db.raw.exec('UPDATE entries SET synced = 1, updated_at = 99999999999999'); // last editor's clock was ahead
  await repo.deleteEntry(db, id);
  assert.deepEqual(all(db, 'SELECT synced, updated_at FROM entries'), [{ synced: 0, updated_at: 100000000000000 }]);
  await repo.updateEntry(db, id, { startTime: 51, data: { kind: 'dry' } }, me.id); // deleted: ignored
  await repo.restoreEntry(db, id);
  await repo.renameMe(db, 'Alex');
  const live = await repo.entriesBetween(db, babyId, 0, 1000);
  assert.equal(live.length, 1);
  assert.notEqual(live[0].id, id);
  assert.deepEqual([live[0].startTime, live[0].createdBy], [50, 'Alex']);
});

test('local db: claiming old data sets the owner once and never replaces it', async () => {
  const db = openV1();
  fillV1(db);
  await migrateDbIfNeeded(db);
  assert.equal((await repo.getMe(db))!.accountId, null);
  await repo.claimFamily(db, 'account-1');
  await repo.claimFamily(db, 'account-2');
  assert.equal((await repo.getMe(db))!.accountId, 'account-1');
});

test('local db: setting up while signed in belongs to that account', async () => {
  const db = open();
  await migrateDbIfNeeded(db);
  await setUpBaby(db, 'Sam', 'account-1', { name: 'Mia', birthDate: '2026-08-01', sex: null });
  assert.equal((await repo.getMe(db))!.accountId, 'account-1');
});

test('local db: clearing the phone also forgets which baby was picked', async () => {
  const { db, babyId } = await fresh();
  await repo.selectBaby(db, (await repo.getBaby(db))!);
  await repo.setSetting(db, 'units', 'ml');
  assert.ok(babyId);
  await repo.deleteAllData(db);
  assert.deepEqual(all(db, 'SELECT key FROM settings'), [{ key: 'units' }]);
});

test('local db: baby sex is saved, kept when left out, and cleared with null', async () => {
  const { db, babyId } = await fresh();
  await repo.saveBaby(db, { id: babyId, name: 'Mia', birthDate: '2026-08-01', sex: 'girl' });
  assert.equal((await repo.getBaby(db))!.sex, 'girl');
  await repo.saveBaby(db, { id: babyId, name: 'Mia B', birthDate: '2026-08-01' }); // a rename doesn't touch it
  assert.equal((await repo.getBaby(db))!.sex, 'girl');
  await repo.saveBaby(db, { id: babyId, name: 'Mia B', birthDate: '2026-08-01', sex: null });
  assert.equal((await repo.getBaby(db))!.sex, null);
});

test('local db: Undo removes a new entry and puts back an edited one', async () => {
  const { db, me, babyId } = await fresh();
  const undoAdd = await logEntry(db, { babyId, type: 'diaper', startTime: 1000, data: { kind: 'wet' } }, me.id);
  const [added] = await repo.entriesBetween(db, babyId, 0, 10_000);
  assert.equal(added.type, 'diaper');
  await undoAdd();
  assert.equal((await repo.entriesBetween(db, babyId, 0, 10_000)).length, 0);

  const id = await repo.addEntry(db, { babyId, type: 'bottle', startTime: 2000, notes: 'first', data: { amount: 4, unit: 'oz', contents: 'formula' } }, me.id);
  const undoEdit = await editEntry(db, id, { startTime: 3000, endTime: null, notes: 'second', data: { amount: 6, unit: 'oz', contents: 'formula' } }, me.id);
  assert.equal((await repo.getEntry(db, id))!.notes, 'second');
  await undoEdit();
  const back = (await repo.getEntry(db, id))!;
  assert.deepEqual([back.startTime, back.notes, back.type === 'bottle' && back.data.amount], [2000, 'first', 4]);
});

test('local db: Undo after stopping a timer brings the timer back', async () => {
  const { db, me, babyId } = await fresh();
  await repo.saveTimer(db, babyId, 'pump', [{ start: 1000 }], me.id);
  const [timer] = await repo.getTimers(db, babyId);
  const entryId = await finishTimer(db, timer, me.id, { type: 'pump', data: { destination: 'fridge' } } as never);
  assert.equal((await repo.getTimers(db, babyId)).length, 0);
  await undoFinishedTimer(db, entryId, timer, me.id);
  const [again] = await repo.getTimers(db, babyId);
  assert.deepEqual([again.type, again.segments], ['pump', [{ start: 1000 }]]);
  assert.equal((await repo.getEntry(db, entryId))!.deletedAt !== null, true);
});

test('local db: sample data stays on this phone, survives edits, and clears without touching real entries', async () => {
  const { db, me, babyId } = await fresh();
  const real = await repo.addEntry(db, { babyId, type: 'diaper', startTime: Date.now() - 60_000, data: { kind: 'wet' } }, me.id);
  const before = await pendingCounts(db);
  const n = await repo.addSampleEntries(db, babyId, sampleHistory('2026-08-01', Date.now()), me.id);
  assert.ok(n > 100);
  assert.equal(await repo.countSampleEntries(db, babyId), n);
  assert.deepEqual(await pendingCounts(db), before, 'nothing new waits to upload');

  // Editing, deleting and undoing a sample entry keeps it local-only.
  const [one] = all(db, 'SELECT id FROM entries WHERE synced = 3 LIMIT 1');
  await repo.updateEntry(db, one.id, { startTime: 1000, data: { kind: 'dirty' } }, me.id);
  await repo.deleteEntry(db, one.id);
  await repo.restoreEntry(db, one.id);
  assert.deepEqual(await pendingCounts(db), before);
  assert.equal(all(db, 'SELECT COUNT(*) AS n FROM entries WHERE synced = 0 AND id != ' + `'${real}'`)[0].n, 0);

  assert.equal(await repo.clearSampleEntries(db, babyId), n + 1);
  assert.equal(await repo.countSampleEntries(db, babyId), 0);
  assert.ok(await repo.getEntry(db, real), 'real entries stay');
});

test('local db: a phone already on version 3 gets the version 4 column (weeks at birth)', async () => {
  const { db, babyId } = await fresh();
  // Put the phone back to how it was before version 4.
  db.raw.exec('ALTER TABLE babies DROP COLUMN weeks_at_birth; PRAGMA user_version = 3;');
  await migrateDbIfNeeded(db);
  assert.equal(all(db, 'PRAGMA user_version')[0].user_version, 5, 'and on up to the current version');
  await repo.saveBaby(db, { id: babyId, name: 'Mia', birthDate: '2026-08-01', weeksAtBirth: 33 });
  assert.equal((await repo.getBaby(db))?.weeksAtBirth, 33);
});

test('local db: a version number ahead of its columns repairs itself on start', async () => {
  const { db } = await fresh();
  db.raw.exec('ALTER TABLE babies DROP COLUMN weeks_at_birth; PRAGMA user_version = 4;');
  await migrateDbIfNeeded(db);
  assert.ok(all(db, 'PRAGMA table_info(babies)').some((c) => c.name === 'weeks_at_birth'));
  assert.ok(await repo.getBaby(db));
});

test('local db: a phone on version 4 gets the photo sync table (version 5)', async () => {
  const { db } = await fresh();
  db.raw.exec('DROP TABLE photo_sync; PRAGMA user_version = 4;');
  await migrateDbIfNeeded(db);
  assert.equal(all(db, 'PRAGMA user_version')[0].user_version, 5);
  assert.deepEqual(all(db, 'SELECT * FROM photo_sync'), []);
});
