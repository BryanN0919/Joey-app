# Push notifications: setup

"Alex logged a bottle" on other caregivers' phones, even when Joey is closed. The server side is
already live on the `joey-test` Supabase project (the `push_tokens` table and the `notify-entries`
Edge Function). What's left needs your accounts.

Expo Go can't receive Joey's pushes, so this uses a **development build**: your own copy of Joey on
your iPhone that loads code from your Mac like Expo Go does.

## What you need

- An **Apple Developer Program** membership ($99/year). Free Apple IDs can't use push notifications.
- A free **Expo account** (expo.dev).

## One-time setup

1. Sign in to Expo:

   ```bash
   npx eas-cli login
   ```

2. Link the project to Expo. This adds `extra.eas.projectId` to `app.json` (commit that change):

   ```bash
   cd ~/Developer/Joey-app && npx eas-cli init
   ```

3. Register your iPhone (and your partner's), so the build can be installed on them. Open the link
   it shows on each phone:

   ```bash
   npx eas-cli device:create
   ```

4. Build Joey for your phones. When asked, sign in with your Apple Developer account and let EAS
   create the certificates and the **push notification key** for you (answer yes):

   ```bash
   npm run build:dev:ios
   ```

   It builds in the cloud (about 15 minutes) and gives you a link/QR code. Open it on each iPhone
   to install. On iOS 16+, turn on **Settings → Privacy & Security → Developer Mode** if asked.

## Every day

Start Metro for the development build instead of Expo Go, then open the **Joey** app (not Expo Go):

```bash
npx expo start --dev-client
```

## Turn it on

On each phone: **More → Reminders → From other caregivers → Tell me when someone logs**, and choose
what to hear about. Quiet hours apply to these pushes too.

Then log a bottle on one phone: the other gets "Alex logged a bottle" within seconds, even locked
with Joey closed.

## How it works

1. Each phone registers its Expo push token with its choices and quiet hours (`register_push_token`).
2. After a phone uploads new entries, it calls `notify-entries` with their ids.
3. The function checks the caller's sign-in, then `claim_push` picks the caller's own fresh entries
   (last 6 hours), marks them sent so a retry can't notify twice, and finds the family's other
   caregivers' phones. Removed caregivers and the logger get nothing.
4. Pushes go out through Expo's push service. Phones that didn't choose that type, or are in quiet
   hours, get a silent push instead, so Joey can wake up, sync and move its own reminders.

## Limits

- Silent wake-ups are best effort: iOS allows only a few an hour and none after the app is
  force-quit (swiped away). Reminders then catch up the next time Joey opens.
- Reminders themselves (feed, medicine, nap window) are scheduled on each phone and fire when Joey
  is closed, as before.
- To redeploy the function after changing it: `npx supabase login`, then `npm run push:deploy`.
  `supabase/config.toml` keeps its JWT check off; the function checks sign-in itself.
