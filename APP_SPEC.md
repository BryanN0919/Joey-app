# Joey!! — Cross-Platform Baby Tracker: Full Screen & Feature Spec (v1.1)

Platforms: iPhone (iOS 17+) and Android phones (Android 10+ / API 29+), one shared codebase.
Companion surfaces: iOS widgets, Live Activities, Apple Watch; Android widgets, ongoing timer notifications, Quick Settings tiles.
Tech stack: React Native + Expo (TypeScript). Native add-ons only where the OS requires them (see §17).
Style goals: calm, soft, one-handed, readable at 3 a.m. Light + Dark + dim "Night Mode" (red/amber tint, very low brightness).
Screen IDs (e.g. S-HOME-01) are referenced later when wiring the backend. Keep them on the designs and use them as screen component names in code.

Platform tags used below: **[iOS]** iPhone only · **[Android]** Android only · **[Both]** shared (the default when no tag is shown).

---------------------------------------------------------------------
## CHANGES IN v1.1 (from the iOS-only v1.0)
---------------------------------------------------------------------
- Platform: iOS-only → iOS + Android, built once in React Native + Expo.
- Data storage: "stored in your iCloud" → Joey's own cloud backend (§17). Required because caregivers on iPhone and Android must share the same baby's data.
- Sign in: Sign in with Apple only → Apple (iOS), Google (both), and email one-time code (both).
- Apple Health → Apple Health [iOS] + Health Connect [Android].
- Subscriptions: StoreKit only → App Store + Google Play billing through one subscription layer.
- System surfaces split into iOS and Android versions (§13). Apple Watch stays iOS-only; Wear OS is a later option.
- Siri & Shortcuts, Focus Filters, StandBy, Lock Screen widgets, Control Center → iOS only, with Android equivalents where they exist.
- Invite links → Universal Links [iOS] + App Links [Android].
- Data model: sync fields added (soft delete, versioning, auth IDs) and new Account and Device models (§15).
- New §17 Technical Architecture and §18 Open Decisions.

---------------------------------------------------------------------
## 0. GLOBAL DESIGN RULES
---------------------------------------------------------------------
- Minimum tap target 48pt/dp; primary log buttons 64pt/dp+. Thumb-reachable actions in the bottom half.
- One design across both platforms (Joey's own look, not stock iOS or Material). Platform-native only where users expect it:
  date/time pickers, share sheet, permission prompts, haptics, and the system back gesture [Android].
- [Android] The system back gesture or button closes the top sheet or dialog first, then goes back a screen. On Home it leaves the app.
- [Android] Draw edge-to-edge: content sits behind the status and navigation bars with correct insets.
- Every category has a fixed color + icon used everywhere (cards, timeline, charts, widgets):
  Sleep (indigo/moon), Breastfeed (pink/drop), Bottle (blue/bottle), Solids (orange/spoon), Pumping (purple/pump),
  Diaper (teal/diaper), Growth (green/ruler), Medicine (red/pill), Temperature (coral/thermometer),
  Symptom (amber/alert), Doctor (slate/stethoscope), Activity (yellow/sun), Note (gray/pencil), Milestone (gold/star).
  Icons ship as one custom SVG set used on both platforms (not SF Symbols or Material icons), so they look identical.
- Time display respects 12/24h setting. Relative times everywhere ("2h 14m ago").
- Every entry shows "Logged by [Caregiver]" avatar.
- Every list/screen needs designs for: Empty state, Loading (skeleton), Offline banner, Error state.
- Accessibility: Dynamic Type up to XXL [iOS] and font scale up to 200% [Android]; VoiceOver [iOS] and TalkBack [Android] labels; Reduce Motion / Remove animations.
- Units: oz/ml, lb-oz/kg, in/cm, °F/°C (user setting).
- Medical disclaimer footer on any insight/prediction/guidance screen: "General information only, not medical advice."

---------------------------------------------------------------------
## 1. NAVIGATION STRUCTURE
---------------------------------------------------------------------
Bottom Tab Bar (5 tabs), same on both platforms:
  1. Home        (dashboard)
  2. Timeline    (history / day view)
  3. [+]         (center Quick Add button — opens Quick Add sheet, not a tab page)
  4. Sleep       (predictions, schedule, sleep tools)
  5. More        (insights, growth, learn, family, settings)

Persistent elements:
  - Baby switcher (top-left avatar + name + age, tap to switch baby) on Home, Timeline, Sleep, Insights.
  - Active timer pill (floating above tab bar) when any timer is running: icon, label, elapsed time, Stop button. Tap opens that timer screen.
  - Sync status indicator (subtle; shows "Offline — will sync" when offline, "Syncing…" while uploading).

Deep links (both platforms): joey://… plus https links that open the app — Universal Links [iOS] and App Links [Android].
Used for invites, notifications, widgets and shortcuts. Every S-* screen gets a route.

---------------------------------------------------------------------
## 2. ONBOARDING & ACCOUNT
---------------------------------------------------------------------
S-ONB-01 Splash
  - Logo, loading. Routes to Welcome (new) or Home (signed in).

S-ONB-02 Welcome Carousel (3–4 slides)
  - Slides: Track everything in one tap / Share with your caregivers (iPhone or Android) / Predict the next nap / Private by design.
  - Buttons: "Get Started", "I have an invite".

S-ONB-03 Sign In  [Changed v1.1]
  - [iOS] Sign in with Apple (primary), Continue with Google, Continue with email.
  - [Android] Continue with Google (primary), Continue with email.
  - Email flow: enter email → 6-digit code screen (S-ONB-03b) → continue. No passwords.
  - Privacy note: "Your data is encrypted and synced so your caregivers can see it. We never sell it."
  - Links: Terms, Privacy Policy.
  - States: signing in, cancelled, network error, account already exists with another sign-in method (offer to link).

S-ONB-03b Email Code  [New v1.1]
  - 6-digit code input (auto-fill from SMS/email where the OS supports it), Resend (with countdown), Change email.

S-ONB-04 Add Your Baby
  - Fields: Photo (optional), First name*, Birth date*, Due date (optional, "born early?" toggle for adjusted age),
    Sex (Girl / Boy / Prefer not to say), Feeding method (Breast / Bottle / Both / Solids started — multi-select).
  - "Add another baby" (twins) link.
  - Button: Continue.

S-ONB-05 Your Role & Name
  - Your display name, role (Mom, Dad, Parent, Grandparent, Nanny, Other), avatar color.

S-ONB-06 Preferences
  - Units (Imperial / Metric), Time format (12h / 24h), Week starts on.

S-ONB-07 Invite a Caregiver (skippable)
  - Share invite link button (system share sheet), "Skip for now". Copy: "Works on iPhone and Android."

S-ONB-08 Notifications Primer  [Changed v1.1]
  - Explain value (nap windows, feed & medicine reminders) → "Enable Notifications" / "Not now".
  - [iOS] Triggers the iOS permission prompt.
  - [Android 13+] Triggers the notification permission prompt. If medicine reminders are turned on later, also ask for
    the "Alarms & reminders" (exact alarm) permission so doses fire on time; explain why on a follow-up sheet.

S-ONB-09 Trial Offer (skippable) → see S-PAY-01

S-ONB-10 Accept Invite (from invite link)
  - Card: "[Name] invited you to help track [Baby]". Role picker. Accept / Decline.
  - If not signed in: sign in first (S-ONB-03), then return here.
  - If the app isn't installed: the link opens a small web page with App Store and Google Play buttons; the invite is kept and applied after install and sign-in.
  - States: invalid/expired link, already a member.

---------------------------------------------------------------------
## 3. HOME
---------------------------------------------------------------------
S-HOME-01 Home Dashboard
  Header:
    - Baby switcher (avatar, name, age e.g. "4 mo 2 wk"), date, Night Mode toggle (moon icon).
  "Since Last" cards (2-column grid, each tappable → quick log for that type; long-press → last entry detail):
    - Awake for / Asleep for (live counter) + Start/Stop Sleep button.
    - Last Feed: time ago, type, side/amount (e.g. "2h 10m ago · Left 12m"), "Next side: Right" hint.
    - Last Diaper: time ago, type.
    - Last Pump (if pumping enabled).
    - Next Medicine due (if active medicine schedule).
  Next Nap card:
    - "Next nap window: 1:15 – 1:45 PM" + countdown + confidence label. Tap → Sleep tab.
  Today Summary strip:
    - Total sleep, # naps, # feeds / total oz, # wet, # dirty. Tap → Timeline today.
  Today mini-timeline:
    - Horizontal 24h colored bar (sleep blocks, feed ticks, diaper ticks). Tap → Timeline.
  Quick Log row:
    - Big buttons: Sleep, Breast, Bottle, Diaper, Pump, More…
  Tip of the day card (dismissible) → Learn article.
  States: first-day empty ("Log your first feed"), multiple active timers, offline.

S-HOME-02 Quick Add Sheet (from [+] tab or "More…")
  - Grid of all 14 categories with icons. Recent/most-used at top.
  - "Add past entry" toggle (opens chosen log in manual-entry mode).

---------------------------------------------------------------------
## 4. LOGGING SCREENS (each has: Timer mode where relevant, Manual mode, Edit mode, Delete)
---------------------------------------------------------------------
Common to all log screens:
  - Date/time picker (defaults to now; native picker per platform), Notes field, optional Photo, "Logged by" (auto), Save / Cancel.
  - Edit mode: same layout + Delete (with confirmation) + "Last edited by X at Y".
  - Presented as bottom sheet (half → full height).
  - Saves locally first and syncs in the background, so logging works offline.
  - Timers are stored as a start timestamp, never as a running counter, so they survive app restarts and stay correct on every device.

S-LOG-SLEEP Sleep
  - Timer mode: big circular timer, Start / Pause / Stop, "Started at" editable.
  - Manual mode: Start time, End time (or "Still sleeping"), duration auto-calculated.
  - Type: Nap / Night sleep (auto-suggested by time of day).
  - Optional: Location (Crib, Bassinet, Bed, Stroller, Car, Carrier, Contact/Arms, Other),
    How fell asleep (Independently, Fed, Rocked, Held, Pacifier, Other),
    Mood on waking (Happy, Neutral, Fussy), Night wakings (if night sleep: add wake events with time + duration + what helped).
  - Validation: overlap warning with existing sleep.

S-LOG-BREAST Breastfeeding
  - Two large side buttons: LEFT / RIGHT, each with its own timer; tap to start/pause, switching sides auto-pauses the other.
  - Shows "Last side: Right" and suggested start side.
  - Totals: Left time, Right time, Total.
  - Manual mode: Left duration, Right duration, start time, which side finished last.
  - Optional: Latch quality (Good/OK/Poor), notes.

S-LOG-BOTTLE Bottle
  - Amount stepper + numeric keypad (oz/ml), quick chips (2, 3, 4, 5, 6 oz).
  - Contents: Formula / Breast milk / Mixed (+ split amounts if mixed).
  - Optional: Formula brand (saved list), Amount left over (calculates consumed), start time, duration timer.
  - If Breast milk: option "Use from milk stash" (decrements stash).

S-LOG-SOLIDS Solids
  - Food search/picker (with "new food" add), multi-food per meal.
  - Per food: amount (Taste / Some / Lots or grams/tbsp), reaction (Loved / Liked / Disliked / Refused),
    Allergic reaction toggle → symptoms (Rash, Hives, Vomiting, Swelling, Other) + severity.
  - Meal: Breakfast / Lunch / Dinner / Snack. Photo.
  - "First time trying" badge auto-detected.

S-LOG-PUMP Pumping
  - Timer (single) or Left/Right timers.
  - Amount Left, Amount Right, Total (auto).
  - Destination: Fed now / Fridge / Freezer (adds to milk stash with expiry date).

S-LOG-DIAPER Diaper
  - Big choices: Wet / Dirty / Both / Dry.
  - If Dirty: Color swatches (Yellow, Green, Brown, Black, Red, White/Gray — red/black/white show "contact doctor" info tip),
    Consistency (Runny, Seedy, Soft, Formed, Hard), Size (S/M/L).
  - Optional: Diaper rash toggle, cream applied, photo, leak/blowout toggle.
  - Save in one tap from Wet/Dirty/Both with "Add details" expandable.

S-LOG-GROWTH Growth
  - Weight, Length/Height, Head circumference (each optional), date, measured at (Home / Doctor).
  - After save: shows percentile for each + link to Growth Charts.

S-LOG-MED Medicine / Vitamin
  - Medicine picker (saved list + add new: name, form [liquid/tablet/drops], default dose, unit).
  - Dose amount, time given.
  - Optional schedule: "Remind me for next dose in X hours" / recurring daily times / end date.
  - Safety: shows last dose time & "Next dose not before X" if min interval set. The check uses doses logged by every caregiver, on any device.

S-LOG-TEMP Temperature
  - Value, unit, method (Forehead, Ear, Armpit, Rectal, Oral). Color-coded fever indicator with age-based info tip.

S-LOG-SYMPTOM Symptom
  - Multi-select: Cough, Congestion, Fever, Vomiting, Diarrhea, Rash, Teething, Fussy, Spit-up, Other. Severity 1–3. Notes.

S-LOG-DOCTOR Doctor Visit
  - Type (Well visit, Sick visit, Specialist, ER), Provider name, Date, Notes, Vaccines given (multi-select from schedule list),
    Measurements (opens Growth fields), Attachments/photos, Follow-up date (creates reminder).

S-LOG-ACTIVITY Activity
  - Type: Tummy time (with timer), Bath, Play, Outdoors, Reading, Skin-to-skin, Screen-free time, Custom.
  - Duration timer or manual.

S-LOG-NOTE Note
  - Free text, photo, optional tag.

S-LOG-MILESTONE Milestone
  - Pick from milestone list (grouped by category: Motor, Social, Language, Cognitive) or custom.
  - Date achieved, photo/video, notes. Celebration animation on save (skipped when Reduce Motion is on).

---------------------------------------------------------------------
## 5. TIMELINE (HISTORY)
---------------------------------------------------------------------
S-TL-01 Timeline — Day View
  - Date header with ← → arrows and calendar picker. "Today" jump.
  - 24-hour vertical bar view (sleep blocks, feeds, diapers as colored markers) OR list view (toggle).
  - List: chronological entries (icon, time, summary, caregiver avatar). Swipe left = Delete, tap = Edit.
    [Android] Also long-press → menu (Edit / Delete), since swipe-to-delete is less expected there.
  - Filter chips: All, Sleep, Feeding, Diaper, Pump, Health, Activity, Notes.
  - Day summary at top: sleep total, feeds, diapers.
  - Empty state per day.

S-TL-02 Timeline — Week View
  - 7 columns of 24h bars (pattern view, like a sleep log chart). Tap a day → Day View.

S-TL-03 Search
  - Search notes, foods, medicines; results grouped by date. Works offline on data already on the device.

S-TL-04 Entry Detail (read view; Edit button → corresponding S-LOG screen in edit mode)

---------------------------------------------------------------------
## 6. SLEEP HUB (TAB)
---------------------------------------------------------------------
S-SLEEP-01 Sleep Home
  - Hero: Next nap window (start–end), countdown, "Why this time?" info (age, last wake, recent patterns).
  - Current state: Awake for X / Asleep for X + Start/Stop.
  - Today's predicted schedule (list): Wake, Nap 1, Nap 2, Nap 3, Bedtime — predicted vs actual (checkmark when logged).
  - Last night summary: bedtime, wake time, total night sleep, # wakings, longest stretch.
  - Entry points: Age Schedules, Sleep Plan (Premium), White Noise, Sleep Tips.
  - Premium lock overlay for prediction accuracy features (free users see age-based window only).

S-SLEEP-02 Prediction Settings
  - Desired wake time, desired bedtime, nap reminder toggle + lead time (5/10/15/30 min), prediction style (Age-based / Personalized).

S-SLEEP-03 Age-Based Schedules
  - Age selector (0–24 months buckets). For each: awake windows, # naps, total sleep target range, sample day schedule.
  - "Nap transition" cards (4→3, 3→2, 2→1): signs, how-to.
  - Sleep regressions cards (4 mo, 8–10 mo, 12 mo, 18 mo).

S-SLEEP-04 Sleep Plan Questionnaire (Premium)
  - Multi-step form (progress bar): sleep goals, current routine, how baby falls asleep, night wakings, parent comfort with crying (methods slider: Gentle → Structured), constraints (room sharing, daycare).
  - Submit → generating state.

S-SLEEP-05 My Sleep Plan (Premium)
  - Personalized plan: target schedule, bedtime routine steps (checklist), settling method steps, what to do on night wakings, week-by-week progress, "Check-in" (rate how it's going) → plan adjusts.
  - Disclaimer + "Talk to your pediatrician if…" section.

S-SLEEP-06 White Noise & Sounds
  - Sound grid (White, Pink, Brown noise, Rain, Ocean, Fan, Heartbeat, Shush, Lullabies).
  - Volume, Timer (15/30/60 min/Continuous), fade out, mix two sounds. Mini-player persists across app.
  - Keeps playing in the background with lock-screen controls: Now Playing [iOS], media notification [Android].

---------------------------------------------------------------------
## 7. INSIGHTS & REPORTS (More → Insights)
---------------------------------------------------------------------
S-INS-01 Insights Overview
  - Range picker: 7 days / 14 days / 30 days / Custom.
  - Cards with sparkline + avg + trend arrow: Total sleep/day, Night sleep, Longest stretch, Naps/day, Feeds/day, Oz/day, Breastfeed minutes/day, Wet & dirty diapers/day, Pump output/day.
  - "Compared to typical for age" range band on each (informational).
  - Highlight insights ("Longest night stretch this week: 6h 20m ↑").

S-INS-02 Sleep Insights — stacked bar (day vs night per day), bedtime/wake time consistency chart, nap length distribution.
S-INS-03 Feeding Insights — feeds per day, oz per day, left vs right balance, feed interval chart, foods tried list & allergy log.
S-INS-04 Diaper Insights — wet/dirty per day, newborn adequacy indicator (first 2 weeks).
S-INS-05 Pumping & Milk Stash — output per day/session, stash inventory (fridge/freezer, by date, expiring soon), mark used/discarded.

S-INS-06 Growth Charts
  - Tabs: Weight / Length / Head. WHO (0–2y) or CDC curves with 3rd–97th percentile lines, baby's points plotted, current percentile.
  - Toggle adjusted age (preemie). List of measurements below (edit/delete).

S-INS-07 Reports & Export
  - Pediatrician Report: choose date range + sections (sleep, feeding, diapers, growth, meds, symptoms, notes) → preview → Share PDF.
  - Export CSV (all data or per category) → system share sheet.
  - PDFs are built on the device so they work offline.

---------------------------------------------------------------------
## 8. REMINDERS & NOTIFICATIONS (More → Reminders)
---------------------------------------------------------------------
S-REM-01 Reminders List
  - Sections: Active / Upcoming / Off. Each row: type icon, description, next fire time, toggle.
S-REM-02 Create/Edit Reminder
  - Types: Feed (X hours since last feed — smart, resets on log), Medicine (dose schedule), Pumping (interval), Nap window, Diaper check, Vaccine/Appointment (date), Custom.
  - Fields: interval or times, days, which caregivers receive it, quiet hours override, sound.
  - Smart reminders that depend on another caregiver's log (e.g. feed timer resets when Alex logs a bottle) are re-scheduled by a silent push from the backend.
S-REM-03 Notification Settings
  - Per-category toggles; "Notify me when other caregivers log" (per type); Quiet hours (start/end).
  - Medicine reminders can bypass quiet hours:
    [iOS] Time Sensitive notifications (Critical Alerts need a special Apple entitlement; treat as a later request).
    [Android] Separate high-importance "Medicine" notification channel + exact alarm permission.
  - [Android] Each notification type is its own notification channel so users can tune them in system settings.
S-REM-04 Vaccine & Checkup Schedule
  - Age-based list of well visits & vaccines (CDC schedule), status (Upcoming / Done / Overdue), tap → log Doctor Visit or set reminder.

Notification designs needed (lock-screen banners, with action buttons on both platforms):
  - Nap window opening (Action: Start Sleep)
  - Feed due (Actions: Log Breast / Log Bottle)
  - Medicine due (Action: Mark Given)
  - Timer running long ("Sleep timer running 4h — still asleep?" Actions: Still asleep / Stop)
  - Caregiver activity ("Alex logged a bottle · 4 oz")
  - Caregiver joined, Weekly summary ready, Milestone suggestion
  Push delivery: APNs [iOS] and FCM [Android], sent from the backend.

---------------------------------------------------------------------
## 9. LEARN / CONTENT (More → Learn)
---------------------------------------------------------------------
S-LRN-01 Learn Home — "This week for [Baby] (17 weeks)" hero, article cards by topic (Sleep, Feeding, Development, Health, Parent wellbeing), search.
S-LRN-02 Article Detail — title, read time, body, images, related articles, bookmark, sources.
S-LRN-03 Saved Articles.
S-LRN-04 Milestone Checklist — by age bracket (2, 4, 6, 9, 12, 15, 18, 24 mo), checkbox per milestone (checking → log Milestone), "talk to doctor if" info.
S-LRN-05 Milestone Gallery / Memories — photo grid of logged milestones & firsts (first foods, first smile), share card generator.
Content is served from the backend (or a headless CMS) so articles can be updated without an app release.

---------------------------------------------------------------------
## 10. FAMILY & SHARING (More → Family)
---------------------------------------------------------------------
S-FAM-01 Family Overview — babies list (add baby), caregivers list with role + permission + last active + device type icon (iPhone/Android).
S-FAM-02 Baby Profile (edit) — photo, name, birth date, due date (adjusted age), sex, feeding methods, color theme, archive/delete baby.
S-FAM-03 Invite Caregiver — role picker, permission (Full access / Can log only / View only), generate link / share sheet / QR code. Pending invites list (resend/revoke). Links work on iPhone and Android.
S-FAM-04 Caregiver Detail — name, role, permission change, which babies they can access, remove caregiver.
S-FAM-05 Caregiver Activity Feed — who logged what, recent first.
Permissions are enforced by the backend, not only hidden in the UI.

---------------------------------------------------------------------
## 11. SETTINGS (More → Settings)
---------------------------------------------------------------------
S-SET-01 Settings Home — sections below.
  Account: name, avatar, sign-in email (masked) and method (Apple / Google / Email), linked sign-in methods, Sign out.
  Subscription: plan, renewal date, Manage (→ App Store [iOS] / Google Play subscriptions [Android]), Restore purchases → S-PAY-01.
    Note: a subscription bought on one platform unlocks Premium on the other when signed in to the same account.
  Preferences: Units, 12/24h, Week start, Default feed type, Breastfeeding side logic, Default bottle amount, Home card order (drag to reorder), Enabled categories (hide unused like Pumping).
  Appearance: Light / Dark / System, Night Mode schedule (auto on 8 PM–7 AM), App icon picker [iOS; Android later].
  Privacy & Security: App lock with Face ID / Touch ID [iOS] or fingerprint / face unlock [Android], device passcode fallback; Hide baby photo in widgets; Privacy policy; "How your data is stored" explanation (encrypted in transit and at rest, who can see it, how to delete it).
  Integrations:
    - Apple Health [iOS] / Health Connect [Android]: growth sync toggles.
    - Siri & Shortcuts [iOS]: list of phrases + "Add to Siri".
    - App shortcuts [Android]: long-press icon shortcuts (Start sleep, Log diaper, Log bottle).
    - Apple Watch [iOS]: status.
    - Focus Filters [iOS]: info.
  Data: Export all (CSV/PDF), Import (from CSV), Delete all data (double confirmation), Delete account (removes server data too; required by both stores).
  Support: Help center/FAQ, Contact support, Rate app (native review prompt per platform), What's new.
  About: version, Terms, Privacy, Medical disclaimer, Acknowledgements (open-source licenses).

---------------------------------------------------------------------
## 12. PAYWALL / SUBSCRIPTION
---------------------------------------------------------------------
S-PAY-01 Paywall
  - Headline, benefits list (Personalized nap predictions, Sleep plan, Advanced insights & reports, Unlimited caregivers, Milk stash, Ad-free/content).
  - Plans: Monthly, Annual (badge "Best value", per-month price), optional Lifetime. Free trial callout (7 days).
  - Prices are shown from the store in the user's local currency (never hard-coded).
  - CTA "Start Free Trial", Restore, Terms/Privacy, close (X).
  - States: purchasing, success, failed, already subscribed (including "subscribed on your other device").
  - Billing: App Store in-app purchase [iOS] and Google Play Billing [Android], unified by one subscription service (see §17).
S-PAY-02 Premium Lock (inline component) — blurred preview + "Unlock with Premium" button, used on locked features.

Free vs Premium:
  Free: all logging, timers, timer notifications/Live Activities, widgets, 1 extra caregiver, 7-day history insights, age-based nap window, basic growth chart, CSV export.
  Premium: personalized predictions & nap notifications, sleep plan, unlimited history insights, PDF pediatrician reports, unlimited caregivers, milk stash, white noise full library, Watch app [iOS] (optional gate).
  Premium belongs to the family: one subscriber unlocks it for every caregiver in the family, on either platform.

---------------------------------------------------------------------
## 13. SYSTEM SURFACES (design each)
---------------------------------------------------------------------
13A — iOS [iOS]
Live Activities / Dynamic Island:
  - Sleep timer: compact (moon + elapsed), minimal, expanded (elapsed, started at, Stop button).
  - Breastfeeding timer: current side, L/R elapsed, Switch side + Stop buttons.
  - Pumping & Tummy time timers.
  - Nap window countdown (optional).
Home Screen Widgets:
  - Small: "Since last" single metric (feed, diaper, or awake time) — configurable.
  - Medium: 3 since-last metrics + next nap.
  - Large: today's mini-timeline + summary + quick-log buttons.
  - Interactive buttons (iOS 17): Log Wet, Log Dirty, Start/Stop Sleep, Start Feed.
Lock Screen Widgets: circular (awake timer), rectangular (last feed + side), inline ("Nap ~1:15 PM").
StandBy mode: large clock-style awake/asleep timer for nightstand.
Apple Watch App:
  - W-01 Home: since-last cards, active timer.
  - W-02 Quick log grid (Sleep, Breast L/R, Bottle, Diaper).
  - W-03 Timer screen (big Stop).
  - W-04 Bottle amount (Digital Crown).
  - Complications: awake time, last feed.
Siri & Shortcuts phrases (App Intents): "Start sleep", "Baby woke up", "Log wet diaper", "Log dirty diaper", "Start feeding on the left", "Log a 4 ounce bottle", "When did the baby last eat?", "How long has the baby been awake?"
Control Center controls (iOS 18): Start/Stop sleep, Log diaper.
Focus Filters: in Sleep focus show only medicine & nap alerts.

13B — Android [Android]  [New v1.1]
Ongoing timer notification (Android's version of Live Activities):
  - Sleep timer: icon + "Asleep" + live elapsed counter, Stop action. Stays pinned while the timer runs.
  - Breastfeeding timer: current side, elapsed, Switch side + Stop actions.
  - Pumping & Tummy time timers.
Home Screen Widgets (resizable):
  - 2×2: single "since last" metric — configurable.
  - 4×2: 3 since-last metrics + next nap.
  - 4×4: today's mini-timeline + summary + quick-log buttons.
  - Buttons work without opening the app: Log Wet, Log Dirty, Start/Stop Sleep, Start Feed.
Quick Settings tiles: Start/Stop sleep, Log diaper.
App shortcuts (long-press the app icon): Start sleep, Log diaper, Log bottle, Start feed.
Not on Android at launch: Lock Screen widgets, StandBy, Watch app (Wear OS is a later option), voice assistant phrases.

---------------------------------------------------------------------
## 14. SHARED UI COMPONENTS TO DESIGN
---------------------------------------------------------------------
- Category icon set (14, SVG) + color tokens (light/dark/night variants)
- Since-Last card, Summary stat tile, Mini 24h bar, Timeline row, Entry chip
- Circular timer, Dual L/R timer, Floating active-timer pill
- Amount stepper + quick-chips, Time picker sheet, Segmented choice with large icons
- Color swatch picker (diaper), Severity selector, Reaction picker (emoji scale)
- Chart styles: bar, stacked bar, line w/ range band, percentile curves, sleep pattern grid
- Caregiver avatar + attribution label, Baby switcher
- Premium lock overlay, Empty state illustrations, Toasts ("Diaper logged · Undo"), Confirm dialogs, Offline banner, Sync status
- Bottom sheet (with Android back-gesture behavior)

---------------------------------------------------------------------
## 15. DATA MODEL REFERENCE (so UI fields match the backend)  [Changed v1.1]
---------------------------------------------------------------------
Sync fields on every synced record (marked "+sync" below): createdAt, updatedAt, deletedAt? (soft delete so deletions sync), version (int, increments on each change).
All IDs are UUIDs created on the device, so entries can be made offline.

Account { id, email, authProviders[apple|google|email], createdAt }                                   [New]
Device { id, accountId, platform: ios|android, pushToken, appVersion, lastSeenAt }                   [New]
Family { id, name, members[], babies[], subscriptionId? } +sync
Caregiver { id, accountId, familyId, displayName, role, avatarColor, permission, notificationPrefs } +sync   [appleUserId → accountId]
Baby { id, familyId, name, birthDate, dueDate?, sex?, photo?, feedingMethods[], colorTheme, archived } +sync
Entry (base) { id, babyId, type, startTime, endTime?, notes?, photos[], createdBy, updatedBy } +sync
  SleepEntry { kind: nap|night, location?, fellAsleepHow?, wakeMood?, wakings[] }
  BreastfeedEntry { leftSeconds, rightSeconds, lastSide, latch? }
  BottleEntry { amount, unit, contents, formulaBrand?, leftover?, fromStash? }
  SolidsEntry { mealType, foods[{ foodId, amount, reaction, allergic, symptoms[], severity, firstTime }] }
  PumpEntry { leftAmount, rightAmount, destination, stashItemId? }
  DiaperEntry { kind: wet|dirty|both|dry, color?, consistency?, size?, rash?, blowout? }
  GrowthEntry { weight?, length?, head?, measuredAt }
  MedicineEntry { medicineId, dose, unit }
  TemperatureEntry { value, unit, method }
  SymptomEntry { symptoms[], severity }
  DoctorVisitEntry { visitType, provider?, vaccines[], followUpDate? }
  ActivityEntry { activityType }
  MilestoneEntry { milestoneId|customName, category }
ActiveTimer { id, babyId, type, startedAt, pausedAt?, segments[{ side?, start, end? }], startedBy } +sync   [New — shared so a timer started on one phone shows on the other]
Medicine { id, familyId, name, form, defaultDose, unit, minIntervalHours? } +sync
Food { id, familyId, name, category, firstTriedDate? } +sync
StashItem { id, familyId, amount, storedIn: fridge|freezer, pumpedAt, expiresAt, status } +sync
Reminder { id, type, schedule, babyId, recipients[], enabled } +sync
Invite { id, familyId, role, permission, token, expiresAt, acceptedBy? }                              [New]
SleepPlan { id, babyId, answers, plan, checkIns[] } +sync
Subscription { id, familyId, status, plan, store: app_store|play_store, expiresAt, purchasedBy }        [store added]
Photos: stored in cloud file storage; entries keep a reference, never the image itself.

---------------------------------------------------------------------
## 16. WHAT TO BRING BACK FOR BACKEND BUILD
---------------------------------------------------------------------
- Exported screens with the Screen IDs above
- Design tokens: colors (light/dark/night), typography, spacing, corner radii, icons (SVG) — exported as JSON for the React Native theme
- Any screens/fields you added, removed, or renamed vs. this spec
- Final app name, iOS bundle identifier and Android application ID (e.g. com.yourname.joey for both)

---------------------------------------------------------------------
## 17. TECHNICAL ARCHITECTURE  [New v1.1]
---------------------------------------------------------------------
App
  - React Native + Expo, TypeScript, file-based routing (each Screen ID = one route/screen file).
  - Local-first: every write goes to an on-device SQLite database first, then syncs. The UI reads from the local database,
    so the app is instant and fully usable offline.
  - Sync engine: upload queue for local changes; pull changes since last sync; live updates while the app is open so a
    caregiver's log appears on the other phone within seconds.
  - Conflicts: last write wins per record using updatedAt + version; deletes win over edits. Timers resolve by startedAt.
  - Shared theme file generated from the design tokens; one SVG icon set.

Backend (recommended: Supabase — Postgres database, auth, file storage, realtime, server functions)
  - Auth: Apple, Google and email one-time codes.
  - Row-level security: a caregiver can only read/write families they belong to, limited by their permission.
  - Server functions: invite create/accept, push notifications (caregiver activity, smart reminders), weekly summary,
    subscription webhooks, account deletion.
  - Alternative: Firebase (Firestore + Auth + Cloud Functions). See §18.

Payments
  - One subscription service across both stores (recommended: RevenueCat) so Premium is tied to the family account,
    not to one store, and works on both platforms.

Push notifications
  - Local notifications for reminders the device can schedule itself; server push (APNs/FCM) for anything triggered by
    another caregiver.

Native add-ons (small, platform-specific, reading data the app shares with them)
  - [iOS] Swift: widgets, Live Activities, Watch app, App Intents (Siri/Shortcuts/Control Center), Focus Filter. Data shared through an App Group.
  - [Android] Kotlin: widgets, ongoing timer notification, Quick Settings tiles. Data shared through app storage.
  - Health: Apple HealthKit [iOS] and Health Connect [Android] through React Native libraries.

Privacy & compliance
  - Encryption in transit (TLS) and at rest; no selling or ad sharing of data.
  - In-app account and data deletion (required by Apple and Google).
  - App Store privacy labels and Google Play Data safety form must match what is collected.
  - Baby health-related data is sensitive: have the privacy policy and terms reviewed by a lawyer before launch.

Build & release
  - Expo cloud builds for both stores; TestFlight [iOS] and Play internal testing [Android] for beta.
  - Over-the-air updates for JavaScript-only fixes; store releases for native changes.
  - Crash reporting and basic analytics (opt-out in Settings).

Suggested build order
  1. App shell: theme, tab bar, Home, Quick Add, Sleep/Breast/Bottle/Diaper logs, Timeline — local data only.
  2. Accounts, backend, sync, caregiver invites and sharing.
  3. Reminders and push notifications.
  4. Sleep hub predictions, Insights, Growth charts, Reports.
  5. Paywall and subscriptions.
  6. Native add-ons: timer notifications/Live Activities, widgets, then Watch, Siri, Quick Settings.
  7. Learn content, milestones gallery, polish, beta, store launch.

---------------------------------------------------------------------
## 18. OPEN DECISIONS  [New v1.1]
---------------------------------------------------------------------
- DECIDED (step 2): Backend is Supabase.
- DECIDED (step 2): Sign-in is required. Email one-time code first; Apple and Google later.
- DECIDED (step 2): "Can log only" caregivers can edit and delete only their own entries.
- DECIDED (step 2): Invites are single use and expire in 7 days; joining a second family never merges the two.
- DECIDED (step 2): Signing out clears the phone. Deleting an account keeps a shared family if someone else has full access, otherwise deletes its data after a warning.
- Minimum OS versions: iOS 17+ and Android 10+ proposed; confirm against your target users.
- Should iOS-only features (Watch, Siri, StandBy, Lock Screen widgets) be in v1, or ship after the shared app?
- Is Wear OS wanted at all?
- Is Premium per family (proposed) or per caregiver?
- Free tier "1 extra caregiver" — still right now that sharing runs on your servers and costs money per user?
- DECIDED (step 2): App ID is app.joeytracker.mobile on both platforms (not yet registered with Apple or Google).
- App and store names, and who owns the developer accounts (Apple Developer Program and Google Play Console are separate sign-ups).
