import { createContext, useContext, type ReactNode } from 'react';
import { useLiveQuery } from './hooks';
import { DEFAULT_SETTINGS, getBaby, getSettings, getTimers } from './repo';
import type { ActiveTimer, Baby, Settings, TimerType } from './types';

type AppState = {
  ready: boolean;
  baby: Baby | null;
  settings: Settings;
  timers: ActiveTimer[];
  timer: (type: TimerType) => ActiveTimer | undefined;
};

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const baby = useLiveQuery(getBaby, ['babies'], []);
  const settings = useLiveQuery(getSettings, ['settings'], []);
  const timers = useLiveQuery((db) => (baby ? getTimers(db, baby.id) : Promise.resolve([])), ['timers'], [baby?.id]);

  const value: AppState = {
    ready: baby !== undefined && settings !== undefined,
    baby: baby ?? null,
    settings: settings ?? DEFAULT_SETTINGS,
    timers: timers ?? [],
    timer: (type) => (timers ?? []).find((t) => t.type === type),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppStateProvider');
  return v;
}

const NO_BABY: Baby = { id: '', name: '', birthDate: '' };

/**
 * For screens shown after setup (a baby exists). Returns an empty placeholder for the
 * moment between "Delete all data" and the redirect to setup, instead of crashing.
 */
export function useBaby(): Baby {
  return useApp().baby ?? NO_BABY;
}
