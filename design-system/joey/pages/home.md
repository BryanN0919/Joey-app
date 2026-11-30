# Page Override: Home

> Overrides MASTER.md for the Home screen.

- **Feature card ("the Pouch")**: the only `.card-feature` in the app. Pastel peach, `--shadow-clay-lg`,
  curved pocket bottom edge with a dashed stitch line.
- **Quick-log badges** sit on the Pouch rim: 60px circles, 4px white clay border, category color fill,
  white 26px icon (≥ 3.6:1), 13px label underneath. Middle two badges sit 10px lower to follow the curve.
- **Nap card banner** uses `--color-night-sky` with the live timer at `--data-xl` (Atkinson 700, tabular).
- **Timeline:** vertical thread; each entry leads with a category-tinted dot + icon, title 16px/700,
  detail 14px, time + caregiver 12px.
- **Tabs** (Routines / Add log / Baby moments): underline tabs, 44px tall, 3px amber-deep indicator.

## Dashboard type ramp (typeset pass, 2026-11-30)
Same tokens as MASTER; this sets which role gets which weight on Home.
- **Lead:** status headline, `--text-display` Varela Round, balanced wrap, line-height 1.1.
- **Second:** "Last feed" value and last diaper, `--text-body` Atkinson 600 in foreground; the "Last feed:" key in `--text-small` muted.
- **Section:** card titles `--text-h2` Varela Round with more space above than below.
- **Live data:** nap clock is `--data-xl` only while running (MASTER: live timers). Idle shows the last nap at `--data-lg` in `--color-on-sky-muted`.
- **Timeline entries:** 16px Atkinson **600** (denser than MASTER's 18/700 list-title role, so card titles keep the lead), detail 14/400 muted, time 12/500 subtle.
- **Labels** (check-in label, nap label, side labels, quick-log labels): Atkinson 600, `--text-small` or `--text-caption`.
- **Bold 700 is reserved** for numbers/data, buttons and the active tab.
