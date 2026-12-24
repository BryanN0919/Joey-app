// Family photo bucket rules against the real migrations (PGlite), run as each kind of user.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, startServer } from './server';

let db: PGlite;
const now = Date.now();
const [FULL, LOGGER, VIEWER, REMOVED, OUTSIDER] = [uuid(), uuid(), uuid(), uuid(), uuid()];
const fam = uuid();
const other = uuid();

before(async () => {
  db = await startServer();
  await db.exec(`insert into auth.users values ('${FULL}'), ('${LOGGER}'), ('${VIEWER}'), ('${REMOVED}'), ('${OUTSIDER}')`);
  await db.query(`insert into public.families (id, created_at, updated_at) values ($1, $3, $3), ($2, $3, $3)`, [fam, other, now]);
  const cg = (account: string, family: string, permission: string, deleted: number | null) =>
    db.query(`insert into public.caregivers (id, family_id, account_id, display_name, permission, created_at, updated_at, deleted_at) values ($1, $2, $3, 'X', $4, $5, $5, $6)`, [uuid(), family, account, permission, now, deleted]);
  await cg(FULL, fam, 'full', null);
  await cg(LOGGER, fam, 'log', null);
  await cg(VIEWER, fam, 'view', null);
  await cg(REMOVED, fam, 'log', now);
  await cg(OUTSIDER, other, 'full', null);
});
after(() => db.close());

const add = (user: string | null, name: string) => asUser(db, user, `insert into storage.objects (bucket_id, name) values ('family-photos', $1)`, [name]);
const see = async (user: string | null) => (await asUser<{ name: string }>(db, user, `select name from storage.objects where bucket_id = 'family-photos' order by name`)).map((r) => r.name);
const remove = async (user: string | null, name: string) => (await asUser(db, user, `delete from storage.objects where bucket_id = 'family-photos' and name = $1 returning name`, [name])).length;

test('photos: the bucket is private and limited to images', async () => {
  const [b] = (await db.query<{ public: boolean; allowed_mime_types: string[] }>(`select public, allowed_mime_types from storage.buckets where id = 'family-photos'`)).rows;
  assert.equal(b.public, false);
  assert.deepEqual(b.allowed_mime_types, ['image/jpeg', 'image/png', 'image/heic']);
});

test('photos: family members who can log add them; everyone in the family sees them', async () => {
  await add(FULL, `${fam}/a.jpg`);
  await add(LOGGER, `${fam}/b.jpg`);
  await assert.rejects(add(VIEWER, `${fam}/c.jpg`), 'view-only caregivers can’t add');
  await assert.rejects(add(REMOVED, `${fam}/d.jpg`), 'removed caregivers can’t add');
  await assert.rejects(add(OUTSIDER, `${fam}/e.jpg`), 'other families can’t add');
  await assert.rejects(add(null, `${fam}/f.jpg`), 'signed-out people can’t add');
  await assert.rejects(add(FULL, `a.jpg`), 'a photo must be inside a family folder');
  await assert.rejects(add(FULL, `${other}/g.jpg`), 'not into another family’s folder');

  for (const u of [FULL, LOGGER, VIEWER]) assert.deepEqual(await see(u), [`${fam}/a.jpg`, `${fam}/b.jpg`]);
  for (const u of [REMOVED, OUTSIDER, null]) assert.deepEqual(await see(u), [], 'no one outside the family sees anything');
});

test('photos: only family members who can log remove them', async () => {
  assert.equal(await remove(VIEWER, `${fam}/a.jpg`), 0);
  assert.equal(await remove(OUTSIDER, `${fam}/a.jpg`), 0);
  assert.equal(await remove(REMOVED, `${fam}/a.jpg`), 0);
  assert.equal(await remove(LOGGER, `${fam}/a.jpg`), 1);
  assert.deepEqual(await see(FULL), [`${fam}/b.jpg`]);
});
