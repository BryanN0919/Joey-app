// Decides which part of the app someone should be in. The root layout shows only that part's
// screens, so nothing navigates by hand after signing in, setting up or deleting.
export type Stage = 'welcome' | 'checking' | 'setup' | 'claim' | 'other-account' | 'home';

export function stageFor(s: {
  /** Signed-in account, or null. */
  accountId: string | null;
  hasBaby: boolean;
  /** Account this phone's family belongs to; null for data logged before accounts existed. */
  ownerId: string | null;
  /** Whether the server has been asked if this account already has a family. */
  checked: boolean;
}): Stage {
  if (!s.accountId) return 'welcome';
  if (s.ownerId && s.ownerId !== s.accountId) return 'other-account';
  if (!s.hasBaby) return s.checked ? 'setup' : 'checking';
  if (!s.ownerId) return 'claim';
  return 'home';
}

/** Each stage's first screen. Without this the router picks by file name, and /join beats /setup. */
export const STAGE_START: Record<Stage, string> = {
  welcome: '/welcome',
  checking: '/checking',
  setup: '/setup',
  claim: '/claim',
  'other-account': '/other-account',
  home: '/',
};
