/** Plain-language text for a sign-in error. Accepts Supabase auth errors without importing them. */
export function authErrorText(err: unknown): string {
  const e = (err ?? {}) as { name?: string; code?: string; status?: number };
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return "Can't reach Joey's server. Check your connection and try again.";
  switch (e.code) {
    case 'otp_expired':
      return 'That code is wrong or has expired. Check it, or send a new one.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many tries for now. Please wait a while, then try again.';
    case 'email_address_invalid':
    case 'validation_failed':
      return "That email address doesn't look right.";
    case 'email_address_not_authorized':
      return "Joey can't send email to this address yet.";
    default:
      return 'Something went wrong. Please try again.';
  }
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
