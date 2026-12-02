import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageFor } from '../src/lib/stage';
import { authErrorText, isEmail } from '../src/lib/authErrors';

test('stage: which screens someone sees', () => {
  const s = (accountId: string | null, hasBaby: boolean, ownerId: string | null, checked = true) => stageFor({ accountId, hasBaby, ownerId, checked });
  assert.equal(s(null, false, null), 'welcome');
  assert.equal(s(null, true, 'a'), 'welcome'); // signed out: data stays hidden
  assert.equal(s('a', false, null), 'setup');
  assert.equal(s('a', false, null, false), 'checking'); // may already have a family on the server
  assert.equal(s('a', true, 'a', false), 'home'); // offline start
  assert.equal(s('a', true, null), 'claim'); // data from before accounts needs a yes
  assert.equal(s('a', true, 'a'), 'home');
  assert.equal(s('b', true, 'a'), 'other-account');
  assert.equal(s('b', false, 'a'), 'other-account');
});

test('sign-in errors and email check', () => {
  assert.match(authErrorText({ code: 'otp_expired' }), /wrong or has expired/);
  assert.match(authErrorText({ name: 'AuthRetryableFetchError', status: 0 }), /connection/);
  assert.match(authErrorText(new Error('x')), /went wrong/);
  assert.ok(isEmail(' a@b.co ') && !isEmail('a@b') && !isEmail('a b@c.co'));
});
