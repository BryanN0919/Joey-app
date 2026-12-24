// Push notification server pieces against the real migrations (PGlite), plus the message builder.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, startServer } from './server';
import { buildMessages, localMinutes } from '../supabase/functions/notify-entries/message';

let db: PGlite;
const now = Date.now();
const A = uuid(); // Alex, who logs
const S = uuid(); // Sam, the other parent
const G = uuid(); // Gran, removed from the family
const O = uuid(); // someone in another family
const fam = uuid();
const other = uuid();
const baby = uuid();
const ids = { alex: uuid(), sam: uuid(), gran: uuid(), out: uuid() };

before(async () => {
  db = await startServer();
  await db.exec(`insert into auth.users values ('${A}'), ('${S}'), ('${G}'), ('${O}')`);
  await db.query(`insert into public.families (id, created_at, updated_at) values ($1, $3, $3), ($2, $3, $3)`, [fam, other, now]);
  await db.query(
    `insert into public.caregivers (id, family_id, account_id, display_name, permission, created_at, updated_at, deleted_at) values
     ($1, $5, $6, 'Alex', 'full', $9, $9, null), ($2, $5, $7, 'Sam', 'full', $9, $9, null),
     ($3, $5, $8, 'Gran', 'log', $9, $9, $9), ($4, $10, $11, 'Olu', 'full', $9, $9, null)`,
    [ids.alex, ids.sam, ids.gran, ids.out, fam, A, S, G, now, other, O],
  );
  await db.query(`insert into public.babies (id, family_id, name, birth_date, created_at, updated_at) values ($1, $2, 'Mia', '2026-08-01', $3, $3)`, [baby, fam, now]);
  // Every account registers a phone.
  for (const [user, token, on] of [
    [A, 'ExponentPushToken[alex-phone]', true],
    [S, 'ExponentPushToken[sam-phone]', true],
    [G, 'ExponentPushToken[gran-phone]', true],
    [O, 'ExponentPushToken[olu-phone]', true],
  ] as const) {
    await asUser(db, user, `select public.register_push_token($1, 'ios', $2, array['bottle','diaper'], true, 1320, 360, 'America/New_York')`, [token, on]);
  }
});
after(() => db.close());

const entry = async (by: string, type: string, createdAt = now) => {
  const id = uuid();
  await db.query(
    `insert into public.entries (id, family_id, baby_id, type, start_time, data, created_by, updated_by, created_at, updated_at) values ($1, $2, $3, $4, $5, '{}', $6, $6, $5, $5)`,
    [id, fam, baby, type, createdAt, by],
  );
  return id;
};

test('push: tokens belong to whoever registered them, and only the service can claim', async () => {
  const rows = await db.query<{ token: string; account_id: string }>('select token, account_id from public.push_tokens order by token');
  assert.equal(rows.rows.length, 4);
  // Signed-out people can't register; nobody but the service can read tokens or claim pushes.
  await assert.rejects(asUser(db, null, `select public.register_push_token('ExponentPushToken[x]', 'ios', true, '{}', false, null, null, 'UTC')`));
  await assert.rejects(asUser(db, A, 'select * from public.push_tokens'));
  await assert.rejects(asUser(db, A, `select * from public.claim_push($1, array[]::uuid[])`, [A]));
  // The same phone signing in to another account moves the token.
  await asUser(db, O, `select public.register_push_token('ExponentPushToken[shared]', 'ios', false, '{}', false, null, null, 'UTC')`);
  await asUser(db, S, `select public.register_push_token('ExponentPushToken[shared]', 'ios', false, '{}', false, null, null, 'UTC')`);
  assert.equal((await db.query<{ account_id: string }>(`select account_id from public.push_tokens where token = 'ExponentPushToken[shared]'`)).rows[0].account_id, S);
  await asUser(db, S, `select public.unregister_push_token('ExponentPushToken[shared]')`);
  assert.equal((await db.query(`select 1 from public.push_tokens where token = 'ExponentPushToken[shared]'`)).rows.length, 0);
});

test('push: a new entry reaches the other caregivers once, never the logger, removed or other families', async () => {
  const bottle = await entry(ids.alex, 'bottle');
  const diaper = await entry(ids.alex, 'diaper');
  const old = await entry(ids.alex, 'bottle', now - 7 * 3600 * 1000);
  const samsOwn = await entry(ids.sam, 'bottle');
  const claim = (account: string, entries: string[]) => db.query<{ token: string; entries: { type: string; baby: string; by: string }[] }>('select * from public.claim_push($1, $2)', [account, entries]);

  const first = (await claim(A, [bottle, diaper, old, samsOwn])).rows;
  assert.deepEqual(first.map((r) => r.token), ['ExponentPushToken[sam-phone]']);
  assert.deepEqual(first[0].entries.map((e) => e.type).sort(), ['bottle', 'diaper'], 'only Alex’s fresh entries');
  assert.equal(first[0].entries[0].by, 'Alex');
  assert.equal(first[0].entries[0].baby, 'Mia');
  assert.equal((await claim(A, [bottle, diaper])).rows.length, 0, 'a retried upload notifies nobody twice');
});

test('push: messages follow each phone’s choices and quiet hours', () => {
  const target = (p: Partial<Parameters<typeof buildMessages>[0][number]>) => ({
    token: 'ExponentPushToken[t]',
    alerts_on: true,
    alert_types: ['bottle', 'diaper'],
    quiet_on: false,
    quiet_start: null,
    quiet_end: null,
    time_zone: 'UTC',
    entries: [{ type: 'bottle', baby: 'Mia', by: 'Alex' }],
    ...p,
  });
  const noon = Date.UTC(2026, 11, 23, 12, 0);
  const [m] = buildMessages([target({})], noon);
  assert.equal(m.title, 'Alex logged a bottle');
  assert.equal(m.body, 'For Mia. Tap to see the timeline.');
  assert.equal(m.contentAvailable, true, 'also wakes the app to move its reminders');

  const two = buildMessages([target({ entries: [{ type: 'bottle', baby: 'Mia', by: 'Alex' }, { type: 'diaper', baby: 'Mia', by: 'Alex' }] })], noon)[0];
  assert.equal(two.title, 'Alex logged 2 entries');

  // Not a type they chose, alerts off, or quiet hours: no alert, but a silent refresh for reminders.
  for (const t of [target({ entries: [{ type: 'sleep', baby: 'Mia', by: 'Alex' }] }), target({ alerts_on: false }), target({ quiet_on: true, quiet_start: 11 * 60, quiet_end: 13 * 60 })]) {
    const [silent] = buildMessages([t], noon);
    assert.equal(silent.title, undefined);
    assert.deepEqual(silent.data, { kind: 'refresh' });
  }
  // Nothing that affects reminders and nothing to show: send nothing (Apple limits silent pushes).
  assert.equal(buildMessages([target({ alerts_on: false, entries: [{ type: 'note', baby: 'Mia', by: 'Alex' }] })], noon).length, 0);

  // Quiet hours are in the phone's own time zone, and can cross midnight.
  assert.equal(localMinutes(Date.UTC(2026, 11, 23, 3, 30), 'America/New_York'), 22 * 60 + 30);
  const night = buildMessages([target({ time_zone: 'America/New_York', quiet_on: true, quiet_start: 22 * 60, quiet_end: 6 * 60 })], Date.UTC(2026, 11, 23, 4, 0))[0];
  assert.equal(night.title, undefined);
});
