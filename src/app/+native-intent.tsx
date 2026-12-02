import { inviteCodeFromLink } from '@/lib/invites';
import { setPendingInvite } from '@/data/pendingInvite';

/** Invite links. The code is also remembered, because signed-out people are sent to Welcome first. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const code = inviteCodeFromLink(path);
    if (!code) return path;
    setPendingInvite(code);
    return `/join?code=${code}`;
  } catch {
    return path;
  }
}
