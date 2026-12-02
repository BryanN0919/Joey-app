// Checks permissions on the hosted dev project with throwaway users, then deletes them.
// Run: npm run test:rls   (needs .env.local; sends no email; never prints keys)
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';

const { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: pub, SUPABASE_SECRET_KEY: secret } = process.env;
if (!url || !secret?.startsWith('sb_secret_')) throw new Error('Set the URL and SUPABASE_SECRET_KEY in .env.local');
const hasPub = !!pub?.startsWith('sb_publishable_');
const clientKey = hasPub ? pub : secret; // with a user's token attached, access is still the user's

async function call(path, { key = secret, token, method = 'GET', body } = {}) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { ok: res.ok, status: res.status, data: text ? JSON.parse(text) : null };
}
const must = (r, what) => {
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${r.data?.message ?? r.data?.msg ?? r.data?.error_code ?? ''}`);
  return r.data;
};

const users = [];
const families = [];
async function newUser(name) {
  const email = `joey-test-${uuid()}@example.com`;
  const u = must(await call('/auth/v1/admin/users', { method: 'POST', body: { email, email_confirm: true } }), 'create user');
  users.push(u.id);
  const link = must(await call('/auth/v1/admin/generate_link', { method: 'POST', body: { type: 'magiclink', email } }), 'make code');
  const s = must(await call('/auth/v1/verify', { key: clientKey, method: 'POST', body: { type: 'email', email, token: link.email_otp } }), 'sign in');
  return { name, token: s.access_token, codeLength: link.email_otp.length };
}
const rpc = (u, fn, body) => call(`/rest/v1/rpc/${fn}`, { key: clientKey, token: u.token, method: 'POST', body });
const read = (u, q) => call(`/rest/v1/${q}`, { key: clientKey, token: u.token });
async function push(u, family, table, row) {
  return must(await rpc(u, 'sync_push', { p_family: family, p_changes: [{ table, row }] }), `${u.name} push`)[0];
}

let passed = 0;
let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log('ok  ', name);
  } catch (e) {
    failed++;
    console.log('FAIL', name, '-', e.message.split('\n')[0]);
  }
}

// Make sure clean-up will be possible before creating anything.
must(await call('/rest/v1/families?select=id&limit=1'), 'secret key cannot manage families, so clean-up would fail');

try {
  const [mom, nanny, gran, stranger] = [await newUser('mom'), await newUser('nanny'), await newUser('gran'), await newUser('stranger')];
  console.log(`email code length: ${mom.codeLength}`);
  const fam = uuid();
  const baby = uuid();
  const t = Date.now() - 60_000;
  const entry = () => ({ id: uuid(), baby_id: baby, type: 'diaper', start_time: t, data: { kind: 'wet' }, created_at: t, updated_at: t, version: 1 });
  families.push(fam);
  must(await rpc(mom, 'create_family', { p_family: fam, p_caregiver: uuid(), p_display_name: 'Mom' }), 'create family');
  const b = await push(mom, fam, 'babies', { id: baby, name: 'Test', birth_date: '2026-08-01', created_at: t, updated_at: t, version: 1 });
  assert.equal(b.status, 'ok', b.reason);
  for (const [u, permission] of [[nanny, 'log'], [gran, 'view']]) {
    const [inv] = must(await rpc(mom, 'create_invite', { p_family: fam, p_permission: permission }), 'invite');
    must(await rpc(u, 'accept_invite', { p_code: inv.code, p_caregiver: uuid(), p_display_name: u.name }), 'accept');
  }
  const moms = entry();

  await check('full access can add entries', async () => assert.equal((await push(mom, fam, 'entries', moms)).status, 'ok'));
  await check('log-only can add entries', async () => assert.equal((await push(nanny, fam, 'entries', entry())).status, 'ok'));
  await check("log-only cannot edit another person's entry", async () =>
    assert.equal((await push(nanny, fam, 'entries', { ...moms, updated_at: t + 5, version: 2 })).reason, 'not_allowed'));
  await check('view-only can read but not add', async () => {
    assert.equal(must(await read(gran, `entries?id=eq.${moms.id}`), 'read').length, 1);
    assert.equal((await push(gran, fam, 'entries', entry())).status, 'rejected');
  });
  await check('log-only cannot invite', async () => assert.equal((await rpc(nanny, 'create_invite', { p_family: fam, p_permission: 'full' })).ok, false));
  await check('a stranger sees nothing and cannot push', async () => {
    for (const q of ['families', 'caregivers', 'babies', 'entries', 'active_timers', 'invites?select=id'])
      assert.deepEqual(must(await read(stranger, q), q), [], q);
    assert.equal((await rpc(stranger, 'sync_push', { p_family: fam, p_changes: [] })).ok, false);
  });
  await check('direct table writes are refused, even for full access', async () => {
    const r = await call(`/rest/v1/entries?id=eq.${moms.id}`, { key: clientKey, token: mom.token, method: 'DELETE' });
    assert.equal(r.status, 403);
    assert.equal((await read(mom, 'invites?select=code_hash')).status, 403);
  });
  await check('only full access can delete the family', async () =>
    assert.equal((await rpc(nanny, 'delete_family', { p_family: fam })).data?.message, 'not_allowed'));
  await check('deleting an account ends it, and the family keeps its entries', async () => {
    const before = must(await read(mom, 'entries?select=id'), 'read').length;
    must(await rpc(nanny, 'delete_account', {}), 'delete account');
    assert.equal((await call(`/auth/v1/admin/users/${users[1]}`)).status, 404);
    assert.equal(must(await read(mom, 'entries?select=id'), 'read').length, before);
  });
  await check('the last full-access caregiver must agree to delete the data', async () => {
    assert.equal((await rpc(mom, 'delete_account', {})).data?.message, 'confirm_needed');
    must(await rpc(mom, 'delete_family', { p_family: fam }), 'delete family');
    assert.deepEqual(must(await read(gran, 'entries?select=id'), 'read'), []);
  });
  if (hasPub) {
    await check('signed out: no reading, no functions', async () => {
      assert.equal((await call('/rest/v1/entries', { key: pub })).ok, false);
      assert.equal((await call('/rest/v1/rpc/sync_push', { key: pub, method: 'POST', body: { p_family: fam, p_changes: [] } })).ok, false);
    });
  } else console.log('SKIP signed out: needs the sb_publishable_ key in .env.local');
} catch (e) {
  failed++;
  console.log('FAIL setup -', e.message);
} finally {
  for (const id of families) must(await call(`/rest/v1/families?id=eq.${id}`, { method: 'DELETE' }), `clean up family ${id}`);
  for (const id of users) {
    const r = await call(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
    if (r.status !== 404) must(r, `clean up user ${id}`); // 404: the test already deleted it
  }
  console.log(`cleaned up ${users.length} users, ${families.length} families`);
}
console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
