// notify-entries: called by a phone right after it uploads new entries. Sends "Alex logged a bottle"
// to the family's other caregivers through the Expo push service, and a silent refresh to phones
// whose reminders may need to move. Deploy: npx supabase functions deploy notify-entries
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildMessages, type Target } from './message.ts';

const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';
const MAX_ENTRIES = 100;

/** The project's server key: the newer sb_secret_ keys if present, else the legacy service role key. */
function serverKey(): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (keys.default) return keys.default;
    const first = Object.values(keys)[0];
    if (first) return first;
  } catch {
    // not set, or not JSON
  }
  return Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const service = serverKey();
  if (!url || !service) return json({ error: 'not_configured' }, 500);
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  // Who is asking: the signed-in caregiver whose phone just uploaded.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !who.user) return json({ error: 'not_signed_in' }, 401);

  let entryIds: string[] = [];
  try {
    const body = await req.json();
    entryIds = Array.isArray(body?.entryIds) ? body.entryIds.filter((x: unknown) => typeof x === 'string').slice(0, MAX_ENTRIES) : [];
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (!entryIds.length) return json({ sent: 0 });

  // Only the caller's own fresh, unannounced entries; claim_push checks all of that.
  const { data: targets, error } = await admin.rpc('claim_push', { p_account: who.user.id, p_entries: entryIds });
  if (error) {
    console.error('claim_push failed', error.message);
    return json({ error: 'claim_failed' }, 500);
  }

  const messages = buildMessages((targets ?? []) as Target[], Date.now());
  if (!messages.length) return json({ sent: 0 });

  const gone: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' },
      body: JSON.stringify(batch),
    });
    if (!res.ok) {
      console.error('expo push failed', res.status, await res.text());
      continue;
    }
    const { data: tickets } = (await res.json()) as { data: { status: string; details?: { error?: string } }[] };
    tickets?.forEach((t, j) => {
      if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered') gone.push(batch[j].to);
    });
  }
  if (gone.length) await admin.rpc('forget_push_tokens', { p_tokens: gone });

  return json({ sent: messages.length - gone.length });
});
