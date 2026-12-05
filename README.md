# Joey — baby tracker (iOS + Android)

React Native + Expo (SDK 58), TypeScript, Expo Router. This covers **build steps 1 and 2** from the spec (§17):
real logging saved on the phone, plus accounts, sync and caregiver sharing through Supabase.

## Run it on your phone

1. Install **Node.js LTS** from https://nodejs.org
2. Install **Expo Go** on your phone (App Store / Google Play). It must support **SDK 58**.
3. Create `.env.local` with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (and
   `SUPABASE_SECRET_KEY` for the scripts only).
4. In this folder:
   ```bash
   npm install
   npx expo start
   ```
5. Scan the QR code: **iPhone** → Camera app; **Android** → the scanner in Expo Go.
   Phone and computer must be on the same Wi-Fi. If they aren't, run `npx expo start --tunnel`.

## What works

| Screen ID | What it does |
| --- | --- |
| S-ONB-04 (short) | First-run setup: baby's name, birth date, your name |
| S-HOME-01 | Awake/asleep counter with one-tap Start/Stop sleep, last feed (with next side), last diaper, age-based nap window, today's totals, 24h bar, quick log (incl. one-tap wet diaper with Undo), Night Mode toggle |
| S-HOME-02 | Quick Add sheet: most used, all 14 categories, "Add past entry" |
| S-LOG-SLEEP | Timer (start, pause/resume, edit start time, stop & save, discard) and manual mode with overlap warning; nap/night auto-suggested; where, how they fell asleep, mood |
| S-LOG-BREAST | Left/right timers (switching pauses the other), last side + suggested side, totals, manual mode, latch |
| S-LOG-BOTTLE | Big stepper, quick chips, oz/ml (converts), formula/breast milk/mixed, leftover → consumed |
| S-LOG-DIAPER | Wet/dirty/both/dry, color swatches with the "contact your pediatrician" tip for red/black/white, consistency, size, rash/cream/blowout |
| S-LOG-SOLIDS | Several foods per meal, amount, reaction, allergic reaction with symptoms, "First time trying" |
| S-LOG-PUMP | Timer or manual, left/right amounts, where the milk went |
| S-LOG-GROWTH / TEMP / SYMPTOM | Weight, length, head; temperature with an age-based tip; symptoms and severity |
| S-LOG-MED | Saved medicines, last dose and "not before" time across all caregivers, warning when too soon |
| S-LOG-DOCTOR | Visit type, provider, vaccines, follow-up date, shortcut to measurements |
| S-LOG-ACTIVITY / NOTE / MILESTONE | Activity timer or manual; tagged notes; milestone list or your own |
| Babies | Add, switch and remove babies; log sheets and timers show whose they are |
| S-TL-01 | Day view with ← → and date picker, totals, filters, list or 24-hour bar view; tap to edit, long-press to delete (with Undo) |
| S-SLEEP-01 | Next nap window ("Why this time?"), awake/asleep, today's naps + estimated rest of day, last night, typical for age |
| More | Baby profile, your name, units, 24-hour time, Night Mode, sign out, delete all data, delete account |
| S-ONB-02/03/03b/10 | Welcome, email-code sign-in, accept an invite |
| S-FAM-01/03/04 | Caregivers, invites, permissions (full / log only / view only), switch family |

Also: floating active-timer pill above the tab bar, edit mode for every entry ("Last edited by…"),
toasts with Undo, haptics, VoiceOver/TalkBack labels, 48pt+ tap targets, Night Mode (dim amber).

Timers are stored as start/stop timestamps, so they keep counting if the app is closed or the phone restarts.

## Project layout

```
src/app/                 routes (each file = a screen)
  (tabs)/                Home, Timeline, [+], Sleep, More
  log/                   one sheet per category (14)
  (auth)/, family/       sign-in, caregivers and invites
  quick-add.tsx, setup.tsx, join.tsx
src/components/          shared UI (cards, chips, sheet, icons, timer pill, toast, pickers)
src/data/                SQLite schema, queries, timer actions, live-query hooks
src/lib/                 pure logic: time, timers, sleep windows, daily totals (unit-tested)
src/theme/               design tokens from the design canvas (light + night, 14 categories)
tests/                   logic tests
```

Entries are saved on the phone first and synced when there's a connection (`src/data/sync/`).
The server side is in `supabase/migrations/`.
Food lookups (barcode scan and food search in Solids) use the Edge Function in `supabase/functions/food-lookup/`:
`npx supabase functions deploy food-lookup` and `npx supabase secrets set FDC_API_KEY=…` (free key from USDA FoodData Central).
Voice logging uses `supabase/functions/voice-log/`: `npx supabase functions deploy voice-log` and
`npx supabase secrets set ANTHROPIC_API_KEY=…`. The Live Activity and widgets need a development build (`npx expo run:ios`).

## Scripts

```bash
npm run typecheck   # TypeScript
npm test            # logic, local database, server SQL and sync tests
npm run lint
npm run test:rls    # permission check on the hosted project
npm run dev:code -- you@example.com   # sign-in code without email
npx expo start      # dev server
```

## Not in this build (next steps)

- Apple and Google sign-in; https invite links (need a domain and store builds)
- Custom SMTP: until it's set up, sign-in emails only reach members of the Supabase team
- Per-baby caregiver access, every baby's name in the invite preview
- Photos on entries, milk stash, growth percentiles and charts, milestone animation
- Server push for reminders (today each phone schedules its own), insights and reports, paywall
- Native extras still to come: Watch, Quick Settings tiles, native speech recognition (voice uses keyboard dictation for now)
- Before store builds: register the app ID `app.joeytracker.mobile` with Apple and Google.

General information only, not medical advice.
