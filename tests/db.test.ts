// Runs the real migration in PGlite (Postgres inside Node) and checks who can do what.
// Supabase's own pieces (auth.users, auth.uid, realtime) are replaced by small stand-ins.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const mom = uuid(), nanny = uuid(), gran = uuid(), stranger = uuid();
const fam = uuid(), momC = uuid(), nannyC = uuid(), granC = uuid(), baby = uuid();
const otherFam = uuid(), otherC = uuid();
const T0 = Date.now() - 3_600_000;

async function as<T = any>(user: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}
type Result = { status: string; reason: string | null; row: any };
async function push(user: string, table: string, row: object, family = fam): Promise<Result> {
  const rows = await as(user, 'select public.sync_push($1, $2::jsonb) as r', [family, JSON.stringify([{ table, row }])]);
  return rows[0].r[0];
}
const entry = (o: object = {}) => ({
  id: uuid(), baby_id: baby, type: 'diaper', start_time: T0, end_time: null, notes: null, data: { kind: 'wet' },
  created_at: T0, updated_at: T0, deleted_at: null, version: 1, ...o,
});
const timer = (start: number, o: object = {}) => ({
  id: uuid(), baby_id: baby, type: 'sleep', segments: [{ start }], created_at: T0, updated_at: T0, deleted_at: null, version: 1, ...o,
});
async function join(user: string, caregiver: string, permission: string) {
  const [inv] = await as(mom, 'select * from public.create_invite($1, $2)', [fam, permission]);
  await as(user, 'select public.accept_invite($1, $2, $3)', [inv.code, caregiver, permission]);
  return inv.code as string;
}

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema realtime;
    grant usage on schema auth, realtime, public to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table realtime.messages (topic text);
    alter table realtime.messages enable row level security;
    grant select on realtime.messages to authenticated;
    create function realtime.topic() returns text language sql stable as $$ select current_setting('test.topic', true) $$;
    create function realtime.send(jsonb, text, text, boolean) returns void language sql as $$ insert into realtime.messages values ($3) $$;
    -- Older Supabase projects grant everything by default; the migration must take it back.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  for (const u of [mom, nanny, gran, stranger]) await db.query('insert into auth.users values ($1)', [u]);
  await as(mom, 'select public.create_family($1, $2, $3)', [fam, momC, 'Mom']);
  await as(stranger, 'select public.create_family($1, $2, $3)', [otherFam, otherC, 'Stranger']);
  const b = await push(mom, 'babies', { id: baby, name: 'Mia', birth_date: '2026-08-01', created_at: T0, updated_at: T0, version: 1 });
  assert.equal(b.status, 'ok', b.reason ?? '');
  await join(nanny, nannyC, 'log');
  await join(gran, granC, 'view');
});
after(() => db.close());

test('db: strangers and signed-out users see and change nothing', async () => {
  await push(mom, 'entries', entry());
  for (const t of ['families', 'caregivers', 'babies', 'entries', 'active_timers'])
    assert.equal((await as(stranger, `select * from public.${t} where ${t === 'families' ? 'id' : 'family_id'} = $1`, [fam])).length, 0, t);
  await assert.rejects(as(null, 'select * from public.entries'), /permission denied/);
  await assert.rejects(as(null, 'select public.sync_push($1, $2::jsonb)', [fam, '[]']), /permission denied/);
  await assert.rejects(push(stranger, 'entries', entry()), /not_a_member/);
  // Own family, someone else's baby.
  assert.equal((await push(stranger, 'entries', entry(), otherFam)).status, 'rejected');
});

test('db: no direct writes, and private helpers are not callable', async () => {
  await assert.rejects(as(mom, 'update public.caregivers set permission = $1', ['full']), /permission denied/);
  await assert.rejects(as(mom, 'delete from public.entries'), /permission denied/);
  await assert.rejects(as(mom, 'select code_hash from public.invites'), /permission denied/);
  await assert.rejects(as(mom, 'select private.ping($1)', [fam]), /permission denied/);
});

test('db: permission levels', async () => {
  const moms = entry(), nannys = entry();
  assert.equal((await push(mom, 'entries', moms)).status, 'ok');
  assert.equal((await push(nanny, 'entries', nannys)).status, 'ok');
  assert.equal((await push(gran, 'entries', entry())).status, 'rejected');
  assert.equal((await as(gran, 'select * from public.entries where id = $1', [moms.id])).length, 1);
  const edit = { updated_at: T0 + 10, version: 2, notes: 'hi' };
  assert.equal((await push(nanny, 'entries', { ...moms, ...edit })).reason, 'not_allowed');
  assert.equal((await push(nanny, 'entries', { ...nannys, ...edit })).status, 'ok');
  assert.equal((await push(mom, 'entries', { ...nannys, ...edit, updated_at: T0 + 20, version: 3 })).status, 'ok');
  assert.equal((await push(nanny, 'babies', { id: baby, name: 'X', birth_date: '2026-08-01', created_at: T0, updated_at: T0 + 9, version: 2 })).reason, 'not_allowed');
  await assert.rejects(as(nanny, 'select * from public.create_invite($1, $2)', [fam, 'full']), /not_allowed/);
  await assert.rejects(as(nanny, 'select public.set_caregiver_permission($1, $2)', [nannyC, 'full']), /not_allowed/);
  // Renaming yourself can't raise your permission.
  const me = { id: nannyC, display_name: 'Nan', permission: 'full', updated_at: Date.now(), version: 2 };
  assert.equal((await push(nanny, 'caregivers', me)).status, 'ok');
  assert.deepEqual(await as(mom, 'select display_name, permission from public.caregivers where id = $1', [nannyC]), [{ display_name: 'Nan', permission: 'log' }]);
});

test('db: conflicts - newest edit wins, deletes win, author is set by the server', async () => {
  const e = entry({ created_by: granC });
  await push(nanny, 'entries', e);
  assert.equal((await as(mom, 'select created_by from public.entries where id = $1', [e.id]))[0].created_by, nannyC);
  assert.equal((await push(mom, 'entries', { ...e, notes: 'new', updated_at: T0 + 50, version: 2 })).status, 'ok');
  const old = await push(mom, 'entries', { ...e, notes: 'old', updated_at: T0 + 40, version: 5 });
  assert.equal(old.status, 'stale');
  assert.equal(old.row.notes, 'new');
  assert.equal((await push(mom, 'entries', { ...e, updated_at: T0 + 30, deleted_at: T0 + 30, version: 2 })).status, 'ok');
  assert.equal((await push(mom, 'entries', { ...e, updated_at: T0 + 99, version: 9 })).status, 'stale');
});

test('db: a clock running ahead is clamped', async () => {
  const e = entry({ updated_at: Date.now() + 86_400_000 });
  await push(mom, 'entries', e);
  assert.ok(Number((await as(mom, 'select updated_at from public.entries where id = $1', [e.id]))[0].updated_at) <= Date.now() + 1000);
});

test('db: two live timers - earliest start wins in either order', async () => {
  const live = () => as(mom, `select id from public.active_timers where deleted_at is null and type = 'sleep'`);
  const late = timer(T0 + 100), early = timer(T0);
  assert.equal((await push(mom, 'active_timers', late)).status, 'ok');
  assert.equal((await push(nanny, 'active_timers', early)).status, 'ok');
  assert.deepEqual(await live(), [{ id: early.id }]);
  const later = await push(mom, 'active_timers', timer(T0 + 200));
  assert.equal(later.status, 'stale');
  assert.notEqual(later.row.deleted_at, null);
  assert.deepEqual(await live(), [{ id: early.id }]);
});

test('db: one bad row does not block the batch, and every change gets a higher number', async () => {
  const a = entry(), b = entry();
  const bad = { ...entry(), id: 'nope' };
  const changes = [a, bad, b].map((row) => ({ table: 'entries', row }));
  const [{ r }] = await as(mom, 'select public.sync_push($1, $2::jsonb) as r', [fam, JSON.stringify(changes)]);
  assert.deepEqual(r.map((x: Result) => x.status), ['ok', 'rejected', 'ok']);
  const seq = async (id: string) => Number((await as(mom, 'select server_seq from public.entries where id = $1', [id]))[0].server_seq);
  assert.ok((await seq(b.id)) > (await seq(a.id)));
});

test('db: realtime - only members can listen to their family', async () => {
  const hear = (u: string) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('test.uid', $1, true), set_config('test.topic', $2, true)`, [u, `family:${fam}`]);
      await tx.exec('set local role authenticated');
      return (await tx.query('select * from realtime.messages')).rows.length;
    });
  assert.ok((await hear(gran)) > 0);
  assert.equal(await hear(stranger), 0);
});

test('db: invites are single use, expire, can be revoked; removal cuts access', async () => {
  const dad = uuid(), dadC = uuid();
  await db.query('insert into auth.users values ($1)', [dad]);
  const code = await join(dad, dadC, 'full');
  await assert.rejects(as(stranger, 'select * from public.preview_invite($1)', [code]), /invalid_invite/);
  const [i1] = await as(mom, 'select * from public.create_invite($1, $2)', [fam, 'log']);
  const [p] = await as(stranger, 'select * from public.preview_invite($1)', [i1.code.toLowerCase()]);
  assert.deepEqual([p.inviter, p.baby, p.permission], ['Mom', 'Mia', 'log']);
  await assert.rejects(as(dad, 'select * from public.preview_invite($1)', [i1.code]), /already_member/);
  await as(mom, 'select public.revoke_invite($1)', [i1.id]);
  await assert.rejects(as(stranger, 'select public.accept_invite($1, $2, $3)', [i1.code, uuid(), 'S']), /invalid_invite/);
  const [i2] = await as(mom, 'select * from public.create_invite($1, $2)', [fam, 'log']);
  await db.query('update public.invites set expires_at = 1 where id = $1', [i2.id]);
  await assert.rejects(as(stranger, 'select public.accept_invite($1, $2, $3)', [i2.code, uuid(), 'S']), /invalid_invite/);

  await as(mom, 'select public.remove_caregiver($1)', [dadC]);
  assert.equal((await as(dad, 'select * from public.entries')).length, 0);
  assert.equal((await as(dad, 'select deleted_at from public.caregivers'))[0].deleted_at !== null, true);
  await assert.rejects(push(dad, 'entries', entry()), /not_a_member/);
  await assert.rejects(as(mom, 'select public.remove_caregiver($1)', [momC]), /last_full_caregiver/);
  await assert.rejects(as(mom, 'select public.set_caregiver_permission($1, $2)', [momC, 'view']), /last_full_caregiver/);
});
