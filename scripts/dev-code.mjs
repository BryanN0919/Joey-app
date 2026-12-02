// Prints a sign-in code for testing, without sending email. Dev project only.
// Run: npm run dev:code -- you@example.com   then use "I already have a code" in Joey.
const { EXPO_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const email = process.argv[2]?.trim().toLowerCase();
if (!email?.includes('@')) throw new Error('Usage: npm run dev:code -- you@example.com');
if (!url || !key?.startsWith('sb_secret_')) throw new Error('Set the URL and SUPABASE_SECRET_KEY in .env.local');
const res = await fetch(`${url}/auth/v1/admin/generate_link`, {
  method: 'POST',
  headers: { apikey: key, 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'magiclink', email }),
});
const data = await res.json();
if (!res.ok) throw new Error(`HTTP ${res.status}: ${data.msg ?? data.message ?? data.error_code}`);
console.log(`Code for ${email}: ${data.email_otp}  (works once, expires in about an hour)`);
