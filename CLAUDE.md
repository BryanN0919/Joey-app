# Joey — project context for Claude Code

Joey is a baby tracker (sleep, feeding, diapers, and more) for **iPhone and Android**, built once in
**React Native + Expo + TypeScript + Expo Router**. The full product spec is `APP_SPEC.md` (v1.1) — keep
it in the repo root next to this file. Screen IDs from the spec (S-HOME-01, S-LOG-SLEEP, …) are used in code comments.

## Where things stand

- **Design:** core-flow screens and design tokens are on a Claude design canvas
  (https://claude.ai/artifact/Sz2EUbVLq7Ktpiijwef24t). Tokens are mirrored in `src/theme/tokens.ts`.
  Look: big soft-tinted category cards, Nunito font, navy primary `#243B6B`, warm ground `#F5F2EC`,
  plus a dim amber Night Mode. Each of the 14 categories has a fixed tile/icon color (see tokens).
- **Build step 1 is done** (this code): local-only app shell. Setup, Home, Quick Add, Sleep/Breast/Bottle/Diaper
  log sheets (timer, manual, edit, delete), Timeline (list + 24h view), Sleep tab (age-based nap window),
  More (profile, units, 24h, Night Mode, delete all). Data is in on-device SQLite.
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

## Next: build step 2 (needs a decision first)

Backend choice is still open: **Supabase (recommended)** or Firebase. Step 2 = accounts (Apple on iOS, Google,
email one-time code), backend + sync engine, caregiver invites and shared family data. See spec §17–18.
After that: reminders/notifications, insights, paywall (one subscription layer across both stores),
then native extras (Live Activities / Android ongoing notification, widgets, Watch, Siri, Quick Settings).
Open decisions are listed in spec §18.

## Commands

```bash
npm install
npx expo start --clear   # scan QR with Expo Go
npm run typecheck
npm test
```
