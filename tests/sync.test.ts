// Two or more phones (real SQLite) syncing through the real server SQL (PGlite).
import './expo-stubs';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { addBaby, setUpBaby, startSleep, stopSleep } from '../src/data/actions';
import { migrateDbIfNeeded } from '../src/data/db';
import * as repo from '../src/data/repo';
import { pendingCounts, retryRefused, syncOnce } from '../src/data/sync/engine';
import type { SyncApi } from '../src/data/sync/types';
import { retryDelay, timerWins } from '../src/lib/merge';
import { asUser, startServer } from './server';
import { open } from './sqlite';

let server: PGlite;
before(async () => {
  server = await startServer();
});
after(() => server.close());

function apiFor(user: string): SyncApi {
  const q = (sql: string, p: unknown[] = []) => asUser(server, user, sql, p);
  return {
    myCaregivers: async (id) => (await q('select to_jsonb(c) r from public.caregivers c where account_id = $1', [id])).map((x) => x.r),
    createFamily: async (f, c, n) => void (await q('select public.create_family($1, $2, $3)', [f, c, n])),
    push: async (f, ch) => (await q('select public.sync_push($1, $2::jsonb) r', [f, JSON.stringify(ch)]))[0].r,
    pull: async (t, f, cur, n) =>
      (await q(`select to_jsonb(x) r from public.${t} x where ${t === 'families' ? 'id' : 'family_id'} = $1 and server_seq > $2 order by server_seq limit $3`, [f, cur, n])).map((x) => x.r),
  };
}
async function phone(user: string) {
  const db = open();
  await migrateDbIfNeeded(db);
  const api = apiFor(user);
  return { db, api, user, sync: () => syncOnce(db, api, user), me: async () => (await repo.getMe(db))! };
}
type Phone = Awaited<ReturnType<typeof phone>>;
async function newUser() {
  const id = uuid();
  await server.query('insert into auth.users values ($1)', [id]);
  return id;
}
/** Mom's phone with a baby, plus a second person's phone in the same family. */
async function family(permission = 'full') {
  const a = await phone(await newUser());
  await setUpBaby(a.db, 'Mom', a.user, { name: 'Mia', birthDate: '2026-08-01' });
  await a.sync();
  const b = await phone(await newUser());
  const { familyId } = await a.me();
  const [inv] = await asUser(server, a.user, 'select * from public.create_invite($1, $2)', [familyId, permission]);
  await asUser(server, b.user, 'select public.accept_invite($1, $2, $3)', [inv.code, uuid(), 'Dad']);
  await b.sync();
  return { a, b, familyId, baby: (await repo.getBaby(a.db))!.id };
}
const entries = (p: Phone, baby: string) => repo.entriesBetween(p.db, baby, 0, Date.now() + 1e6);
const wet = async (p: Phone, babyId: string, startTime = Date.now()) =>
  repo.addEntry(p.db, { babyId, type: 'diaper', startTime, data: { kind: 'wet' } }, (await p.me()).id);

test('sync: an entry reaches the other phone with its author, and everything settles', async () => {
  const { a, b, baby } = await family();
  assert.deepEqual(await repo.getBaby(b.db), await repo.getBaby(a.db));
  const id = await wet(a, baby);
  await a.sync();
  await b.sync();
  const [e] = await entries(b, baby);
  assert.deepEqual([e.id, e.createdBy, e.data], [id, 'Mom', { kind: 'wet' }]);
  assert.deepEqual(await pendingCounts(a.db), { waiting: 0, refused: 0 });
  await repo.renameMe(b.db, 'Papa');
  await b.sync();
  await a.sync();
  assert.equal(a.db.raw.prepare(`SELECT count(*) n FROM caregivers WHERE display_name = 'Papa'`).get().n, 1);
});

test('sync: a second phone on the same account gets the existing family', async () => {
  const { a, baby } = await family();
  await wet(a, baby);
  await a.sync();
  const a2 = await phone(a.user);
  await a2.sync();
  assert.deepEqual(await a2.me(), await a.me());
  assert.equal((await entries(a2, baby)).length, 1);
});

test('sync: offline logging on both phones loses and duplicates nothing, across batches', async () => {
  const { a, b, baby } = await family();
  for (let i = 0; i < 230; i++) await wet(a, baby, 1000 + i);
  for (let i = 0; i < 5; i++) await wet(b, baby, 5000 + i);
  await Promise.all([a.sync(), b.sync()]);
  await a.sync();
  await b.sync();
  const ids = async (p: Phone) => (await entries(p, baby)).map((e) => e.id).sort();
  assert.equal((await ids(a)).length, 235);
  assert.deepEqual(await ids(a), await ids(b));
});

test('sync: delete beats a later edit; newest edit wins otherwise', async () => {
  const { a, b, baby } = await family();
  const [x, y] = [await wet(a, baby), await wet(a, baby)];
  await a.sync();
  await b.sync();
  const edit = async (p: Phone, id: string, notes: string) => repo.updateEntry(p.db, id, { startTime: 1, notes, data: { kind: 'dry' } }, (await p.me()).id);
  await repo.deleteEntry(b.db, x);
  await edit(a, x, 'later edit');
  await edit(a, y, 'older');
  await new Promise((r) => setTimeout(r, 5));
  await edit(b, y, 'newer');
  for (const p of [b, a, b, a]) await p.sync();
  for (const p of [a, b]) assert.deepEqual((await entries(p, baby)).map((e) => [e.id, e.notes]), [[y, 'newer']]);
});

test('sync: one sleep timer stopped on both phones makes one entry', async () => {
  const { a, b, baby } = await family();
  await startSleep(a.db, baby, (await a.me()).id, Date.now() - 60_000);
  await a.sync();
  await b.sync();
  const [ta] = await repo.getTimers(a.db, baby);
  const [tb] = await repo.getTimers(b.db, baby);
  assert.equal(ta.id, tb.id);
  await stopSleep(a.db, ta, (await a.me()).id);
  await stopSleep(b.db, tb, (await b.me()).id);
  for (const p of [a, b, a, b]) await p.sync();
  for (const p of [a, b]) {
    assert.equal((await entries(p, baby)).length, 1);
    assert.equal((await repo.getTimers(p.db, baby)).length, 0);
  }
});

test('sync: timers started on both phones offline - the earliest wins, whoever syncs first', async () => {
  for (const order of ['early first', 'late first']) {
    const { a, b, baby } = await family();
    await startSleep(a.db, baby, (await a.me()).id, 1000);
    await startSleep(b.db, baby, (await b.me()).id, 2000);
    for (const p of order === 'early first' ? [a, b, a, b] : [b, a, b, a]) await p.sync();
    for (const p of [a, b]) assert.deepEqual((await repo.getTimers(p.db, baby)).map((t) => t.segments), [[{ start: 1000 }]], order);
    assert.deepEqual(await pendingCounts(a.db), { waiting: 0, refused: 0 });
  }
});

test('sync: an edit made while uploading is kept and sent next time', async () => {
  const { a, b, baby } = await family();
  const id = await wet(a, baby);
  const me = (await a.me()).id;
  const push = a.api.push;
  let once = true;
  a.api.push = async (f, ch) => {
    const r = await push(f, ch);
    if (once) {
      once = false;
      await repo.updateEntry(a.db, id, { startTime: 5, notes: 'during', data: { kind: 'dry' } }, me);
    }
    return r;
  };
  await a.sync();
  await a.sync();
  await b.sync();
  for (const p of [a, b]) assert.equal((await entries(p, baby))[0].notes, 'during');
});

test('sync: a lost connection after the server saved is harmless', async () => {
  const { a, b, baby } = await family();
  await wet(a, baby);
  const push = a.api.push;
  a.api.push = async (f, ch) => {
    await push(f, ch);
    throw new Error('network');
  };
  await assert.rejects(a.sync(), /network/);
  assert.equal((await pendingCounts(a.db)).waiting, 1);
  a.api.push = push;
  await a.sync();
  await b.sync();
  assert.equal((await entries(b, baby)).length, 1);
  assert.equal((await pendingCounts(a.db)).waiting, 0);
});

test('sync: refused changes are flagged, do not block others, and edits of other people are undone', async () => {
  const { a, b, baby } = await family('log');
  const moms = await wet(a, baby);
  await a.sync();
  await b.sync();
  const dad = (await b.me()).id;
  await repo.updateEntry(b.db, moms, { startTime: 5, notes: 'nope', data: { kind: 'dry' } }, dad);
  const bad = await wet(b, baby);
  b.db.raw.prepare('UPDATE entries SET notes = ? WHERE id = ?').run('x'.repeat(6000), bad);
  const good = await wet(b, baby);
  await b.sync();
  assert.deepEqual(await pendingCounts(b.db), { waiting: 0, refused: 1 });
  assert.equal((await repo.getEntry(b.db, moms))!.notes, null);
  await a.sync();
  assert.deepEqual((await entries(a, baby)).map((e) => e.id).sort(), [moms, good].sort());
  await retryRefused(b.db);
  assert.equal((await pendingCounts(b.db)).waiting, 1);
});

test('sync: a removed caregiver loses the family data at the next sync', async () => {
  const { a, b, baby } = await family();
  await wet(a, baby);
  await a.sync();
  await b.sync();
  await asUser(server, a.user, 'select public.remove_caregiver($1)', [(await b.me()).id]);
  await b.sync();
  assert.equal(await repo.getBaby(b.db), null);
  for (const t of ['entries', 'babies', 'caregivers', 'families', 'sync_state']) assert.equal(b.db.raw.prepare(`SELECT count(*) n FROM ${t}`).get().n, 0, t);
});

test('sync: unclaimed data is never uploaded', async () => {
  const p = await phone(await newUser());
  await setUpBaby(p.db, 'Sam', null, { name: 'Mia', birthDate: '2026-08-01' });
  await p.sync();
  assert.equal((await p.api.myCaregivers(p.user)).length, 0);
  assert.ok((await pendingCounts(p.db)).waiting > 0);
});

test('merge helpers', () => {
  assert.ok(timerWins({ id: 'b', segments: [{ start: 1 }] }, { id: 'a', segments: [{ start: 2 }] }));
  assert.ok(timerWins({ id: 'a', segments: [{ start: 1 }] }, { id: 'b', segments: [{ start: 1 }] }));
  assert.deepEqual([1, 2, 3, 20].map(retryDelay), [5000, 10_000, 20_000, 300_000]);
});

test('family: joining a second family keeps both apart, and leaving it returns to the first', async () => {
  const { a, familyId } = await family();
  const c = await phone(await newUser());
  await setUpBaby(c.db, 'Cam', c.user, { name: 'Leo', birthDate: '2026-07-01' });
  await c.sync();
  const own = (await c.me()).familyId;
  const [inv] = await asUser(server, a.user, 'select * from public.create_invite($1, $2)', [familyId, 'log']);
  await asUser(server, c.user, 'select public.accept_invite($1, $2, $3)', [inv.code, uuid(), 'Cam']);
  assert.equal(await repo.switchFamily(c.db, familyId), false); // not downloaded yet
  await c.sync();
  assert.equal((await repo.getBaby(c.db))!.name, 'Leo'); // still showing their own
  assert.equal(await repo.switchFamily(c.db, familyId), true);
  assert.equal((await repo.getBaby(c.db))!.name, 'Mia');
  assert.equal((await c.me()).permission, 'log');
  assert.deepEqual((await repo.getCaregivers(c.db, familyId)).map((g) => g.name), ['Mom', 'Dad', 'Cam']);
  assert.deepEqual((await repo.getCaregivers(c.db, own)).map((g) => g.name), ['Cam']);

  await asUser(server, a.user, 'select public.set_caregiver_permission($1, $2)', [(await c.me()).id, 'view']);
  await c.sync();
  assert.equal((await c.me()).permission, 'view');
  await asUser(server, c.user, 'select public.remove_caregiver($1)', [(await c.me()).id]);
  await c.sync();
  assert.equal((await repo.getBaby(c.db))!.name, 'Leo');
  assert.equal((await repo.getFamilies(c.db)).length, 1);
});

const count = (p: Phone, t: string) => p.db.raw.prepare(`SELECT count(*) n FROM ${t}`).get().n;

test('deletion: deleting the family needs full access, erases it, and clears every phone', async () => {
  const { a, b, familyId, baby } = await family('log');
  await wet(a, baby);
  await a.sync();
  await b.sync();
  await wet(b, baby); // not sent yet
  await assert.rejects(asUser(server, b.user, 'select public.delete_family($1)', [familyId]), /not_allowed/);
  await asUser(server, a.user, 'select public.delete_family($1)', [familyId]);
  for (const t of ['entries', 'babies', 'active_timers', 'invites'])
    assert.equal((await server.query(`select 1 from public.${t} where family_id = $1`, [familyId])).rows.length, 0, t);
  for (const p of [a, b]) {
    await p.sync();
    for (const t of ['families', 'caregivers', 'babies', 'entries', 'sync_state']) assert.equal(count(p, t), 0, t);
  }
});

test('deletion: an account leaves its shared family without its name', async () => {
  const { a, b, familyId, baby } = await family('full');
  await wet(b, baby);
  await b.sync();
  assert.deepEqual(await repo.soleFullFamilies(b.db), []);
  await asUser(server, b.user, 'select public.delete_account()');
  assert.equal((await server.query('select 1 from auth.users where id = $1', [b.user])).rows.length, 0);
  await a.sync();
  assert.equal((await entries(a, baby))[0].createdBy, 'Former caregiver');
  assert.deepEqual((await repo.getCaregivers(a.db, familyId)).map((g) => g.name), ['Mom']);
  assert.equal((await repo.soleFullFamilies(a.db)).length, 1);
});

test('deletion: the last full-access caregiver must agree to erase the family', async () => {
  const { a, b, familyId } = await family('log');
  await a.sync();
  assert.deepEqual((await repo.soleFullFamilies(a.db)).map((f) => [f.familyId, f.babyName]), [[familyId, 'Mia']]);
  await assert.rejects(asUser(server, a.user, 'select public.delete_account()'), /confirm_needed/);
  assert.equal((await server.query('select 1 from auth.users where id = $1', [a.user])).rows.length, 1);
  await asUser(server, a.user, 'select public.delete_account($1)', [[familyId]]);
  await b.sync();
  assert.equal(await repo.getBaby(b.db), null);
  await assert.rejects(asUser(server, null, 'select public.delete_account()'), /permission denied/);
  await assert.rejects(asUser(server, b.user, 'select private.wipe_family($1)', [familyId]), /permission denied/);
});

test('babies: a sibling syncs, each phone picks who it shows, and their timers stay apart', async () => {
  const { a, b, baby } = await family();
  const leo = await addBaby(a.db, { name: 'Leo', birthDate: '2026-08-01' });
  assert.equal((await repo.getBaby(a.db))!.id, leo); // a new baby is shown right away
  await startSleep(a.db, baby, (await a.me()).id, 1000);
  await startSleep(a.db, leo, (await a.me()).id, 2000);
  await a.sync();
  await b.sync();
  assert.deepEqual((await repo.getBabies(b.db)).map((x) => x.name), ['Mia', 'Leo']);
  assert.equal((await repo.getBaby(b.db))!.id, baby); // the other phone keeps its own choice
  assert.equal((await repo.getTimers(b.db, baby, leo)).length, 2);
  assert.equal((await repo.getTimers(b.db, leo))[0].segments[0].start, 2000);
  assert.equal((await repo.getFamilies(b.db))[0].babyName, 'Mia & Leo');
  await wet(b, leo);
  await b.sync();
  await a.sync();
  assert.deepEqual([(await entries(a, leo)).length, (await entries(a, baby)).length], [1, 0]);
});

test('babies: removing one deletes only its data on every phone, and the last one stays', async () => {
  const { a, b, baby } = await family();
  const leo = await addBaby(a.db, { name: 'Leo', birthDate: '2026-08-01' });
  await wet(a, baby);
  await wet(a, leo);
  await startSleep(a.db, leo, (await a.me()).id);
  await a.sync();
  await b.sync();
  await repo.selectBaby(b.db, (await repo.getBabies(b.db))[1]);
  assert.equal(await repo.removeBaby(a.db, leo), true);
  await a.sync();
  await b.sync();
  assert.equal((await repo.getBaby(b.db))!.id, baby); // falls back to the sibling
  for (const p of [a, b]) {
    assert.deepEqual([(await entries(p, leo)).length, (await entries(p, baby)).length, (await repo.getTimers(p.db, leo)).length], [0, 1, 0]);
    assert.equal(await repo.removeBaby(p.db, baby), false);
    assert.deepEqual(await pendingCounts(p.db), { waiting: 0, refused: 0 });
  }
});

test('babies: someone who can only log cannot add a baby, even past the app', async () => {
  const { a, b } = await family('log');
  await repo.saveBaby(b.db, { name: 'Nope', birthDate: '2026-08-01' });
  await b.sync();
  await a.sync();
  assert.equal((await repo.getBabies(a.db)).length, 1);
  assert.equal((await pendingCounts(b.db)).refused, 1);
});

test('sync: new entries are announced once to the other caregiver’s phone, edits and deletes are not', async () => {
  const { buildMessages } = await import('../supabase/functions/notify-entries/message');
  const { a, b, baby } = await family();
  await asUser(server, b.user, `select public.register_push_token('ExponentPushToken[dad]', 'ios', true, array['diaper'], false, null, null, 'UTC')`);
  const sent: ReturnType<typeof buildMessages>[] = [];
  let pending: Promise<void> = Promise.resolve();
  // What the notify-entries Edge Function does, with the real SQL.
  a.api.notify = (ids) =>
    (pending = (async () => {
      const { rows } = await server.query<any>('select * from public.claim_push($1, $2)', [a.user, ids]);
      sent.push(buildMessages(rows, Date.now()));
    })());

  const id = await wet(a, baby);
  await a.sync();
  await pending;
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].map((m) => [m.to, m.title]), [['ExponentPushToken[dad]', 'Mom logged a diaper']]);

  // Editing or deleting it, or syncing again, announces nothing new.
  await repo.updateEntry(a.db, id, { startTime: Date.now() - 60_000, data: { kind: 'both' } }, (await a.me()).id);
  await a.sync();
  await repo.deleteEntry(a.db, id);
  await a.sync();
  await pending;
  assert.equal(sent.length, 1);

  // Dad's own entries never notify Dad.
  b.api.notify = (ids) =>
    (pending = (async () => {
      const { rows } = await server.query<any>('select * from public.claim_push($1, $2)', [b.user, ids]);
      sent.push(buildMessages(rows, Date.now()));
    })());
  await wet(b, baby);
  await b.sync();
  await pending;
  assert.deepEqual(sent.at(-1), [], 'Mom has no phone registered, and Dad is never told about his own entry');
});
