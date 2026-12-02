import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanInviteCode, familyErrorText, formatInviteCode, inviteCodeFromLink, inviteMessage } from '../src/lib/invites';
import { canEdit, canLog, canManage } from '../src/lib/permissions';

test('invite codes and links', () => {
  assert.equal(cleanInviteCode(' abcde-fghjk '), 'ABCDEFGHJK');
  assert.equal(formatInviteCode('abcdefghjk'), 'ABCDE-FGHJK');
  assert.equal(formatInviteCode('abcde'), 'ABCDE'); // so the hyphen can be deleted while typing
  for (const l of ['joey://join?code=ABCDE-FGHJK', 'exp://127.0.0.1:8082/--/join?code=abcdefghjk', '/join?x=1&code=ABCDE%2DFGHJK'])
    assert.equal(inviteCodeFromLink(l), 'ABCDEFGHJK', l);
  for (const l of ['joey://home', 'joey://rejoin?code=A', 'joey://join', 'joey://join?code=']) assert.equal(inviteCodeFromLink(l), null, l);
  assert.equal(inviteCodeFromLink(inviteMessage('ABCDEFGHJK', 'Mia').match(/joey:\S+/)![0]), 'ABCDEFGHJK');
});

test('family errors', () => {
  assert.match(familyErrorText({ message: 'invalid_invite' }), /isn't valid/);
  assert.match(familyErrorText(new TypeError('Network request failed')), /connection/);
  assert.match(familyErrorText(null), /went wrong/);
});

test('permissions match the table in the plan', () => {
  const who = (permission: 'full' | 'log' | 'view') => ({ id: 'me', permission });
  assert.deepEqual((['full', 'log', 'view'] as const).map((p) => [canLog(who(p)), canManage(who(p)), canEdit(who(p), 'me'), canEdit(who(p), 'x')]), [
    [true, true, true, true],
    [true, false, true, false],
    [false, false, false, false],
  ]);
});
