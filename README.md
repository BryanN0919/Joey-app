# Joey — baby tracker (iOS + Android)

React Native + Expo (SDK 58), TypeScript, Expo Router. This is **build step 1** from the spec (§17):
the app shell with real logging, saved on the phone. No accounts or cloud sync yet.

## Run it on your phone

1. Install **Node.js LTS** from https://nodejs.org
2. Install **Expo Go** on your phone (App Store / Google Play). It must support **SDK 58**.
3. In this folder:
   ```bash
   npm install
   npx expo start
   ```
4. Scan the QR code: **iPhone** → Camera app; **Android** → the scanner in Expo Go.
   Phone and computer must be on the same Wi-Fi. If they aren't, run `npx expo start --tunnel`.

## What works

| Screen ID | What it does |
| --- | --- |
| S-ONB-04 (short) | First-run setup: baby's name, birth date, your name |
| S-HOME-01 | Awake/asleep counter with one-tap Start/Stop sleep, last feed (with next side), last diaper, age-based nap window, today's totals, 24h bar, quick log (incl. one-tap wet diaper with Undo), Night Mode toggle |
| S-HOME-02 | Quick Add sheet: most used, all 14 categories (4 are live, the rest say "Soon"), "Add past entry" |
| S-LOG-SLEEP | Timer (start, pause/resume, edit start time, stop & save, discard) and manual mode with overlap warning; nap/night auto-suggested; where, how they fell asleep, mood |
| S-LOG-BREAST | Left/right timers (switching pauses the other), last side + suggested side, totals, manual mode, latch |
| S-LOG-BOTTLE | Big stepper, quick chips, oz/ml (converts), formula/breast milk/mixed, leftover → consumed |
| S-LOG-DIAPER | Wet/dirty/both/dry, color swatches with the "contact your pediatrician" tip for red/black/white, consistency, size, rash/cream/blowout |
| S-TL-01 | Day view with ← → and date picker, totals, filters, list or 24-hour bar view; tap to edit, long-press to delete (with Undo) |
| S-SLEEP-01 | Next nap window ("Why this time?"), awake/asleep, today's naps + estimated rest of day, last night, typical for age |
| More | Baby profile, your name, oz/ml, 24-hour time, Night Mode, delete all data |

Also: floating active-timer pill above the tab bar, edit mode for every entry ("Last edited by…"),
toasts with Undo, haptics, VoiceOver/TalkBack labels, 48pt+ tap targets, Night Mode (dim amber).

Timers are stored as start/stop timestamps, so they keep counting if the app is closed or the phone restarts.

## Project layout

```
src/app/                 routes (each file = a screen)
  (tabs)/                Home, Timeline, [+], Sleep, More
  log/                   sleep, breast, bottle, diaper sheets
  quick-add.tsx, setup.tsx
src/components/          shared UI (cards, chips, sheet, icons, timer pill, toast, pickers)
src/data/                SQLite schema, queries, timer actions, live-query hooks
src/lib/                 pure logic: time, timers, sleep windows, daily totals (unit-tested)
src/theme/               design tokens from the design canvas (light + night, 14 categories)
tests/                   logic tests
```

The database already has the sync fields from spec §15 (`updated_at`, `deleted_at`, `version`, `synced`),
and deletes are soft deletes, so step 2 can add the backend without changing the data model.

## Scripts

```bash
npm run typecheck   # TypeScript
npm test            # logic tests (time, timers, sleep windows, totals)
npx expo start      # dev server
```

## Not in this build (next steps)

- Step 2: accounts (Apple / Google / email), backend, sync, caregiver invites
- Other categories: solids, pumping, growth, medicine, temperature, symptom, doctor, activity, note, milestone
- Reminders and notifications, insights and reports, paywall
- Native extras: Live Activities / ongoing timer notification, widgets, Watch, Siri, Quick Settings tiles
- App icon and splash still use the Expo template images. Swap in the Joey kangaroo logo in `assets/`.
- Before store builds: set `ios.bundleIdentifier` and `android.package` in `app.json`.

General information only, not medical advice.
