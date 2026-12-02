// Decides which part of the app someone should be in. The root layout shows only that part's
// screens, so nothing navigates by hand after signing in, setting up or deleting.
export type Stage = 'welcome' | 'setup' | 'claim' | 'other-account' | 'home';

export function stageFor(s: {
  /** Signed-in account, or null. */
  accountId: string | null;
  hasBaby: boolean;
  /** Account this phone's family belongs to; null for data logged before accounts existed. */
  ownerId: string | null;
}): Stage {
  if (!s.accountId) return 'welcome';
  if (s.ownerId && s.ownerId !== s.accountId) return 'other-account';
  if (!s.hasBaby) return 'setup';
  if (!s.ownerId) return 'claim';
  return 'home';
}
