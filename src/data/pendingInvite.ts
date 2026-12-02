import 'expo-sqlite/localStorage/install';
import { useEffect } from 'react';
import { useRouter } from 'expo-router';

// Someone who opens an invite before signing in must still land on it afterwards.
// '' means they tapped "I have an invite" and will type the code.
const KEY = 'joey.invite';

export const setPendingInvite = (code: string) => localStorage.setItem(KEY, code);
export const clearPendingInvite = () => localStorage.removeItem(KEY);
/** "Get started" cancels an earlier "I have an invite" tap, but keeps a code that came from a link. */
export const cancelInvitePrompt = () => {
  if (localStorage.getItem(KEY) === '') clearPendingInvite();
};

/** For the first screens after sign-in: opens the waiting invite, once. */
export function usePendingInvite() {
  const router = useRouter();
  useEffect(() => {
    const code = localStorage.getItem(KEY);
    if (code === null) return;
    clearPendingInvite();
    router.navigate({ pathname: '/join', params: { code } });
  }, [router]);
}
