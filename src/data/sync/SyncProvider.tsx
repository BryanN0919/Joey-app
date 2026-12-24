import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as Native } from 'react-native';
import { addNetworkStateListener } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { retryDelay } from '@/lib/merge';
import { useApp } from '../AppState';
import { useAuth } from '../auth/AuthProvider';
import { subscribe } from '../events';
import { deleteAllData, getBaby, getMe } from '../repo';
import { useLiveQuery } from '../hooks';
import { supabase } from '../supabase';
import { supabaseApi } from './api';
import { pendingCounts, retryRefused, syncOnce } from './engine';
import { photoFiles, removeAllPhotos } from '../photos';
import { supabasePhotoStore } from '../photoStore';
import { syncPhotos } from '../photoSync';
import type { SQLiteDatabase } from 'expo-sqlite';

let photosRunning = false;
/** One photo round at a time; the next data sync starts another if needed. */
async function runPhotoSync(db: SQLiteDatabase) {
  if (photosRunning) return;
  photosRunning = true;
  try {
    const me = await getMe(db);
    if (me) await syncPhotos(db, { familyId: me.familyId, canLog: me.permission !== 'view', store: supabasePhotoStore, files: photoFiles });
  } catch (err) {
    console.info('[joey] photo sync will retry', (err as Error)?.message ?? err);
  } finally {
    photosRunning = false;
  }
}

type Status = 'idle' | 'syncing' | 'offline' | 'error';
type Sync = {
  status: Status;
  /** True once this account's families have been looked up, so "no baby" really means none. */
  checked: boolean;
  waiting: number;
  refused: number;
  /** Resolves after a full round that started after this call. Failures show up in `status`. */
  syncNow: () => Promise<void>;
  /** Signs out and removes all family data from this phone. */
  clearPhone: () => Promise<void>;
};

const Ctx = createContext<Sync | null>(null);
const POLL_MS = 60_000;
const AFTER_WRITE_MS = 1500;

export function SyncProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { account, signOut, sessionEnded } = useAuth();
  const { me, baby } = useApp();
  const accountId = account?.id ?? null;
  // Data from before accounts, or another account's data: upload and download nothing.
  const allowed = !!accountId && (me ? me.accountId === accountId : !baby);
  const familyId = allowed ? (me?.familyId ?? null) : null;

  const [status, setStatus] = useState<Status>('idle');
  const [checkedFor, setCheckedFor] = useState<string | null>(null);
  const [foundBaby, setFoundBaby] = useState(false);
  const counts = useLiveQuery(pendingCounts, ['entries', 'timers', 'babies', 'family'], [status]);

  const target = useRef<string | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runRef = useRef<() => Promise<void>>(async () => {});

  const schedule = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => runRef.current(), ms);
  }, []);

  const run = useCallback(async () => {
    const id = target.current;
    if (!id) return;
    again.current = false;
    if (timer.current) clearTimeout(timer.current);
    setStatus('syncing');
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        sessionEnded(); // shows Welcome when the session is really gone; data stays on the phone
        throw new Error('no_session');
      }
      if (data.session.user.id !== id) throw new Error('no_session');
      await syncOnce(db, supabaseApi, id);
      failures.current = 0;
      runPhotoSync(db); // in the background: photos never hold up the rest of the sync
      setFoundBaby(!!(await getBaby(db)));
      setCheckedFor(id);
      setStatus('idle');
    } catch (err) {
      failures.current += 1;
      const e = err as { name?: string; message?: string; code?: string };
      const offline = e.name === 'AuthRetryableFetchError' || /network|fetch|timed? ?out/i.test(e.message ?? '');
      if (!offline) console.warn('[joey] sync failed', e.code ?? '', e.message ?? err);
      setStatus(offline ? 'offline' : 'error');
      schedule(retryDelay(failures.current));
    } finally {
      if (again.current) schedule(0);
    }
  }, [db, schedule, sessionEnded]);

  useEffect(() => {
    // One round at a time; a request during a round queues another.
    runRef.current = () => {
      if (inFlight.current) {
        again.current = true;
        return inFlight.current;
      }
      inFlight.current = run().finally(() => {
        inFlight.current = null;
      });
      return inFlight.current;
    };
  }, [run]);

  useEffect(() => {
    target.current = allowed ? accountId : null;
    if (!allowed) return;
    failures.current = 0;
    retryRefused(db).finally(() => runRef.current());

    const unsubscribe = subscribe(async (topic) => {
      if (topic === 'settings') return;
      // Pulled rows also announce themselves; only this phone's own changes need a sync.
      if ((await pendingCounts(db)).waiting) schedule(AFTER_WRITE_MS);
    });
    const app = Native.addEventListener('change', (s) => {
      if (s === 'active') runRef.current();
    });
    const net = addNetworkStateListener((s) => {
      if (s.isConnected) runRef.current();
    });
    const poll = setInterval(() => {
      if (Native.currentState === 'active') runRef.current();
    }, POLL_MS);
    return () => {
      target.current = null;
      unsubscribe();
      app.remove();
      net.remove();
      clearInterval(poll);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [db, accountId, allowed, schedule]);

  // The server pings this private channel after any change. The ping carries no baby data.
  useEffect(() => {
    if (!familyId || checkedFor !== accountId) return;
    let cancelled = false;
    const channel = supabase.channel(`family:${familyId}`, { config: { private: true } }).on('broadcast', { event: 'changed' }, () => schedule(200));
    supabase.realtime
      .setAuth()
      .then(() => {
        if (!cancelled) channel.subscribe();
      })
      .catch(() => {}); // the poll still covers it
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [familyId, accountId, checkedFor, schedule]);

  const value = useMemo<Sync>(
    () => ({
      status,
      // A baby that was just downloaded reaches `baby` a moment later; until then it isn't "none".
      checked: !!accountId && checkedFor === accountId && (!foundBaby || !!baby),
      waiting: counts?.waiting ?? 0,
      refused: counts?.refused ?? 0,
      syncNow: async () => {
        if (inFlight.current) await inFlight.current;
        await runRef.current();
      },
      clearPhone: async () => {
        await signOut(); // first, so no new sync can bring the data back
        while (inFlight.current) await inFlight.current;
        setCheckedFor(null); // the next sign-in has to look its families up again
        await deleteAllData(db);
        removeAllPhotos();
      },
    }),
    [status, accountId, checkedFor, foundBaby, baby, counts, signOut, db],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSync(): Sync {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSync must be used inside SyncProvider');
  return v;
}

/** Short status text, or null when everything is up to date. */
export function syncText({ status, waiting, refused }: Sync): string | null {
  if (status === 'offline') return waiting ? 'Offline — will sync' : 'Offline';
  if (status === 'error') return "Couldn't sync — will retry";
  if (refused) return `${refused} ${refused === 1 ? 'change' : 'changes'} couldn't be shared`;
  if (status === 'syncing' && waiting) return 'Syncing…';
  return null;
}
