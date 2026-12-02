import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState as Native } from 'react-native';
import { supabase } from '../supabase';

type Account = { id: string; email: string | null };
type Auth = {
  /** undefined while loading, null when signed out. */
  account: Account | null | undefined;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);
const KEY = 'joey.account';

// Remembered separately from the session: offline with an expired token, Supabase reports no
// session, but the person hasn't signed out and must still be able to open Joey and log.
function remembered(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        const next = { id: session.user.id, email: session.user.email ?? null };
        localStorage.setItem(KEY, JSON.stringify(next));
        setAccount((prev) => (prev?.id === next.id && prev.email === next.email ? prev : next));
      } else if (event === 'SIGNED_OUT') {
        localStorage.removeItem(KEY);
        setAccount(null);
      } else {
        setAccount(remembered());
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
      signOut: async () => {
        // 'local' signs out this phone only, not the person's other devices.
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        localStorage.removeItem(KEY);
        setAccount(null);
      },
    }),
    [account],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
