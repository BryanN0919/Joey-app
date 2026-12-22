import { createContext, useContext, type ReactNode } from 'react';
import { useLiveQuery } from './hooks';
import { DEFAULT_SETTINGS, getBabies, getBaby, getMe, getSettings, getTimers } from './repo';
import type { ActiveTimer, Baby, Me, Settings, TimerType } from './types';

type AppState = {
  ready: boolean;
  /** The baby being shown. */
  baby: Baby | null;
  /** Every baby in this family. */
  babies: Baby[];
  me: Me | null;
  settings: Settings;
  /** Timers of every baby in this family. */
  timers: ActiveTimer[];
  /** A timer of the baby being shown. */
  timer: (type: TimerType) => ActiveTimer | undefined;
};

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  // Read together, so the shown baby is always one of the list.
  const loaded = useLiveQuery(async (db) => ({ baby: await getBaby(db), babies: await getBabies(db) }), ['babies', 'family'], []);
  const baby = loaded?.baby;
  const babies = loaded?.babies ?? [];
  const ids = babies.map((b) => b.id);
  const me = useLiveQuery(getMe, ['family'], []);
  const settings = useLiveQuery(getSettings, ['settings'], []);
  const timers = useLiveQuery((db) => getTimers(db, ...ids), ['timers'], [ids.join()]);

  const value: AppState = {
    ready: baby !== undefined && me !== undefined && settings !== undefined,
    baby: baby ?? null,
    babies,
    me: me ?? null,
    settings: settings ?? DEFAULT_SETTINGS,
    timers: timers ?? [],
    timer: (type) => (timers ?? []).find((t) => t.type === type && t.babyId === baby?.id),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppStateProvider');
  return v;
}

const NO_BABY: Baby = { id: '', familyId: '', name: '', birthDate: '', sex: null, weeksAtBirth: null };
const NO_ME: Me = { id: '', familyId: '', accountId: null, name: '', permission: 'view' };

/**
 * For screens shown after setup (a baby exists). Returns an empty placeholder for the
 * moment between "Delete all data" and the redirect to setup, instead of crashing.
 */
export function useBaby(): Baby {
  return useApp().baby ?? NO_BABY;
}

/** The caregiver using this phone. Pass `me.id` as the author of writes; show `me.name`. */
export function useMe(): Me {
  return useApp().me ?? NO_ME;
}

/** "Mia & Leo": for text about the whole family. */
export function useBabyNames(): string {
  return useApp().babies.map((b) => b.name).join(' & ');
}
