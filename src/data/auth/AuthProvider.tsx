import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState as Native } from 'react-native';
import { rememberedAccount } from '@/lib/stage';
import { unregisterPush } from '../push';
import { hasStoredSession, supabase } from '../supabase';

type Account = { id: string; email: string | null };
type Auth = {
  /** undefined while loading, null when signed out. */
  account: Account | null | undefined;
  /** The session ended without signing out here (for example its token stopped working). This phone's data is kept. */
  ended: boolean;
  /** For sync: the server has no session for this phone, so ask the person to sign in again. */
  sessionEnded: () => void;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);
const KEY = 'joey.account';

// Remembered separately from the session: offline with an expired token, Supabase reports no
// session, but the person hasn't signed out and must still be able to open Joey and log.
function readRemembered(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        const next = { id: session.user.id, email: session.user.email ?? null };
        localStorage.setItem(KEY, JSON.stringify(next));
        setAccount((prev) => (prev?.id === next.id && prev.email === next.email ? prev : next));
        setEnded(false);
      } else if (event === 'SIGNED_OUT') {
        localStorage.removeItem(KEY);
        setAccount(null);
      } else {
        // Supabase may have dropped a dead session while starting, before this listener existed.
        const r = rememberedAccount(readRemembered(), hasStoredSession());
        setAccount(r.account);
        setEnded(r.ended);
      }
    });
    // Refresh tokens only while Joey is on screen.
    const sub = Native.addEventListener('change', (s) => {
      if (s === 'active') supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    });
    return () => {
      data.subscription.unsubscribe();
      sub.remove();
    };
  }, []);

  const value = useMemo<Auth>(
    () => ({
      account,
      ended,
      sessionEnded: () => {
        if (hasStoredSession()) return; // only expired: it refreshes once there's a connection
        setAccount(null);
        setEnded(true);
      },
      signOut: async () => {
        await unregisterPush(); // while still signed in, so this phone stops getting the account's pushes
        // 'local' signs out this phone only, not the person's other devices.
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        localStorage.removeItem(KEY);
        setAccount(null);
        setEnded(false);
      },
    }),
    [account, ended],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
