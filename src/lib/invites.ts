export const INVITE_LENGTH = 10;

/** Same clean-up as the server: capitals and digits only. */
export const cleanInviteCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, INVITE_LENGTH);

/** ABCDE-FGHJK, easier to read out loud. */
export function formatInviteCode(s: string): string {
  const c = cleanInviteCode(s);
  return c.length > 5 ? `${c.slice(0, 5)}-${c.slice(5)}` : c;
}

/** The code in a joey://join?code=… link (or its Expo Go form), or null if the link is something else. */
export function inviteCodeFromLink(link: string): string | null {
  const m = /(?:^|\/)join\/?\?(?:[^#]*&)?code=([^&#]*)/.exec(link);
  if (!m) return null;
  return cleanInviteCode(m[1].replace(/%[0-9a-f]{2}/gi, '')) || null;
}

// The custom link only opens on a phone with Joey installed, so the code is always included.
export function inviteMessage(code: string, babyName: string): string {
  const c = formatInviteCode(code);
  return `Join me on Joey to follow ${babyName}'s sleep, feeds and diapers.\n\n1. Install Joey and tap "I have an invite".\n2. Enter this code: ${c}\n\nAlready have Joey? Open joey://join?code=${c}\n\nThe code works once and expires in 7 days.`;
}

/** Plain-language text for errors from the family and invite server functions. */
export function familyErrorText(err: unknown): string {
  const m = String((err as { message?: string } | null)?.message ?? '');
  if (/network|fetch|timed? ?out/i.test(m)) return "Can't reach Joey's server. Check your connection and try again.";
  if (m.includes('invalid_invite')) return "That code isn't valid. It may be mistyped, used already, cancelled or expired.";
  if (m.includes('already_member')) return "You're already in this family.";
  if (m.includes('last_full_caregiver')) return 'A family needs at least one caregiver with full access. Give someone else full access first.';
  if (m.includes('not_allowed')) return "You don't have permission to do that.";
  if (m.includes('confirm_needed')) return 'Your family changed while you were deciding. Please try again.';
  if (m.includes('not_signed_in')) return 'Please sign in again.';
  return 'Something went wrong. Please try again.';
}
