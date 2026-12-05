# Joey — project context for Claude Code

Joey is a baby tracker (sleep, feeding, diapers, and more) for **iPhone and Android**, built once in
**React Native + Expo + TypeScript + Expo Router**. The full product spec is `APP_SPEC.md` (v1.1) — keep
it in the repo root next to this file. Screen IDs from the spec (S-HOME-01, S-LOG-SLEEP, …) are used in code comments.

## Where things stand

- **Design:** core-flow screens and design tokens are on a Claude design canvas
  (https://claude.ai/artifact/Sz2EUbVLq7Ktpiijwef24t). Tokens are mirrored in `src/theme/tokens.ts`.
  Look: big soft-tinted category cards, Nunito font, navy primary `#243B6B`, warm ground `#F5F2EC`,
  a navy/orange dark look (follows the phone by default; Appearance in More), plus a dim amber Night Mode.
  In components use `dark` from `useTheme()` for contrast; it is true for the dark look and Night Mode. Each of the 14 categories has a fixed tile/icon color (see tokens).
- **Build step 2 is done** (accounts, sync, caregiver sharing); see Backend below. Passed the two-phone check on 2026-12-03,
  together with the 14 categories and several babies below.
- **Build step 1 is done**: the app shell. Setup, Home, Quick Add, Sleep/Breast/Bottle/Diaper
  log sheets (timer, manual, edit, delete), Timeline (list + 24h view), Sleep tab (age-based nap window),
  More (profile, units, 24h, Night Mode). Data is in on-device SQLite.
- **All 14 log categories** are built. The newer ten share `src/components/log.tsx`
  (`useLogForm`, `LogSheet`); choices are in `src/lib/options.ts`, health tips and dose checks in `src/lib/health.ts`.
  Saved foods and medicines come from past entries, not their own tables. Growth is stored in metric (`src/lib/units.ts`).
  Left for later: photos, milk stash, percentiles, medicine/follow-up reminders, milestone animation.
- **Several babies per family**. `useBaby()` is the one being shown, `useApp().babies` is all
  of them; the choice is per phone (settings key `baby:<family id>`). `timer(type)` is the shown baby's, `timers` is everyone's.
  Every log sheet starts with `<SheetBaby />` so it's clear who an entry is for. Not yet: per-baby caregiver access, all names in invite previews.
- **Reminders and notifications** (branch `reminders`, step 3 started; not yet tested on phones). Reminders are a synced
  table (`supabase/migrations/20261204000000_reminders.sql`); each phone works out its own notifications from them with
  the pure planner `src/lib/reminders.ts` and `NotificationsHost` schedules them (`src/data/notifications.ts`, local only, "joey:" ids).
  Screens: `src/app/reminders/` (list with quiet hours and timer alerts, create/edit). Medicine and doctor sheets offer a prefilled
  reminder. Permission is asked when the first reminder is saved. Not yet: server push (another caregiver's log moves a
  reminder only after this phone syncs), Android exact alarms, iOS Time Sensitive, the onboarding primer.
- **Food scanning, phase A** (branch `reminders`; not yet tested on phones). The Solids sheet can scan a
  barcode (`expo-camera`) or look a food up; `src/components/FoodFinder.tsx`, client `src/data/food.ts`. Lookups go
  through the Edge Function `supabase/functions/food-lookup/` (Open Food Facts, then USDA FoodData Central; secret `FDC_API_KEY`),
  one self-contained file that the tests also load. A copy of the product and the grams eaten are saved in the meal entry;
  maths and allergens are in `src/lib/nutrition.ts`. No intake targets or "missing nutrient" advice yet (phase B/C need dietitian review).
- **Fewer taps** (branch `reminders`, not yet tested on phones). One set of quick actions (`src/lib/quicklog.ts`,
  `src/data/quicklog.ts`) behind: the Home "repeat last feed" tile, `joey://quick?action=…&baby=…` links for Siri/Shortcuts
  (`src/app/quick.tsx`, list in More → Siri and Shortcuts), the widget buttons and notification buttons. Voice/text logging:
  `src/app/voice.tsx` → Edge Function `supabase/functions/voice-log/` (Claude, secret `ANTHROPIC_API_KEY`; excluded from tsc
  because it imports `npm:`) → drafts checked by `src/lib/voice.ts` → confirmed before saving. Uses keyboard dictation for now.
- **Native extras** (`expo-widgets`): iOS Live Activity for sleep/breast timers (`src/native/TimerActivity.tsx`) and the
  home/lock-screen widget (`src/native/QuickLogWidget.tsx`), kept current by `src/components/ExtrasHost.tsx`. They need a
  development or store build: `src/native/index.ts` loads them only when the native module exists, so Expo Go still works.
  Code inside a `'widget'` function can't use anything outside it (no app imports, hooks or module constants).
  Android shows a quiet ongoing notification for running timers instead (expo-notifications, works in Expo Go).
- **Expo SDK 58**: the App Store / Play Store Expo Go is 58.0.5 (checked 2026-12-02). Expo Go runs one SDK at a
  time, so check the store version before changing SDK. Expo Go requires being logged in (`npx expo login` + the app).
  `overrides` in `package.json` pins reanimated/worklets to the SDK's versions; update them with the SDK.
- Git: GitHub repo `BryanN0919/Joey-app`, working branch `updated-1`.
  On Windows the repo lives on D: and needed `git config --global --add safe.directory`.

## Architecture rules (keep these)

- Routes in `src/app/` only; components, data and logic live outside it. Path alias `@/*` → `src/*`.
- All writes go through `src/data/repo.ts`, which calls `notifyChange(topic)`; screens read with `useLiveQuery`.
- Local-first and sync-ready: every table has `created_at/updated_at/deleted_at/version/synced`; deletes are soft.
- Timers are stored as start/end segments (`src/lib/timer.ts`), never as a running counter.
- Pure logic in `src/lib/` has no React Native imports and is unit-tested (`npm test`).
- Use `npx expo install <pkg>` for dependencies so versions match the SDK.
- Accessibility: 48pt+ tap targets (64pt+ for primary log buttons), labels on icon buttons.
- Any guidance, prediction or insight screen shows: "General information only, not medical advice."

## Backend (build step 2, Supabase)

- Schema, permissions and server functions: `supabase/migrations/`. Phones can only read tables (row-level security);
  every write goes through a function that checks permission. Never edit an applied migration; add a new one.
- Sign-in: email one-time code (`src/data/auth/`). Apple and Google come later as extra methods there.
- Sync: `src/data/sync/engine.ts` (no React or Supabase imports), run by `SyncProvider`. Deletes win, then newest edit,
  and the earliest start wins for timers. `synced`: 0 waiting, 1 same as server, 2 refused.
- `src/lib/stage.ts` decides which screens someone sees. Don't navigate by hand after sign-in, setup or deletion.
- Permissions: `src/lib/permissions.ts` hides controls; the server enforces the same rules. Change both together.
- Family, invite and deletion calls that need a connection are in `src/data/family.ts`.
- Signing out clears the phone. Deleting a family leaves blank removed caregiver rows so other phones clear themselves.
- `.env.local` holds the keys. `SUPABASE_SECRET_KEY` is for `scripts/` only, never the app.

## Next

Before anyone outside the Supabase team can sign in: custom SMTP. Before store builds: Apple/Google sign-in,
registering the app ID `app.joeytracker.mobile` with Apple and Google, https invite links (need a domain), privacy review.
Then the rest of step 3: server push for reminders, insights, paywall (one subscription layer across both stores),
then native extras (Live Activities / Android ongoing notification, widgets, Watch, Siri, Quick Settings).
Open decisions are listed in spec §18.

## Commands

```bash
npm install
npx expo start --clear   # scan QR with Expo Go
npm run typecheck
npm test                  # includes the real server SQL, run in-process
npm run lint
npm run test:rls          # permission check on the hosted project (throwaway users)
npm run dev:code -- <email>  # sign-in code without sending email
npm run release:ios       # release build on the simulator (needs CocoaPods and free disk); shows the real launch screen
npm run release:android
```
