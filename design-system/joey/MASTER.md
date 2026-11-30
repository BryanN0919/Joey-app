# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/joey/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Joey: newborn & postpartum care tracker
**Generated:** 2026-11-30 with ui-ux-pro-max (`--design-system`, product match: *Parenting & Baby Tracker*)
**Category:** Parenting & Baby Tracker
**Design Dials:** Motion 2/10 (Subtle) | Density 5/10 (Standard)
**Tokens:** `tokens.css` in this folder is the implementation of this file. Components reference tokens only.

### Who it's for
New parents and caregivers of a 0–12-month-old, often logging one-handed, half-awake, at 3 AM.
Primary jobs: log fast, see the state of things at a glance, hand off cleanly to the next caregiver.

### Where this deviates from the raw search output, and why
| Search output | Joey decision | Reason |
|---|---|---|
| Palette "soft pink + trust blue" (`#EC4899` / `#0284C7`) | Palette taken from the Joey logo, used as soft pastels | Joey has an established brand (kangaroo amber, navy wordmark, teal and coral icons). The product row's actual guidance ("soft pastels + warm accents") is kept. |
| On Primary `#000000` | `#FFFFFF` on `#AF5A0A` (4.9:1) | Black on pink is off-brand; the brand amber `#E8871E` fails with white text (2.6:1), so the CTA uses a deeper amber. |
| Body font Nunito Sans | Atkinson Hyperlegible Next | Brief requires numbers, stats and small text in a highly readable font. ui-ux-pro-max ranks Atkinson Hyperlegible #1 for legibility ("Accessibility First"). It has distinct 0/O, 1/l/I shapes and tabular figures. |
| Page pattern "Trust & Authority + Conversion" | In-app dashboard pattern | That pattern targets a marketing landing page (pricing, case studies). Joey's screens are an app. |
| Card `:hover` lift + `cursor: pointer` | Static cards, no hover lift | Cards are not clickable; hover does not exist on phones. |

---

## Global Rules

### Style
**Claymorphism + Soft UI Evolution** (primary recommendation for *Parenting & Baby Tracker*)

- Soft 3D surfaces: double shadows (outer soft drop + inner highlight/shade), no hard outlines on cards
- Chunky, rounded shapes: radii 18–32px on surfaces, pills on controls
- Bubbly, toy-like accents in one place only: the **Pouch** feature card and its round quick-log badges
- Pastel surfaces carry category meaning (feed mint, sleep sky, diaper butter, care blush)
- Everything else stays calm and flat enough to read at a glance

### Color Palette (light)

| Role | Name | Hex | CSS Variable |
|------|------|-----|--------------|
| Primary / CTA | Kangaroo Amber Deep | `#AF5A0A` | `--color-primary` |
| On Primary | White | `#FFFFFF` | `--color-on-primary` |
| Secondary | Billabong Teal | `#0E7C87` | `--color-secondary` |
| On Secondary | White | `#FFFFFF` | `--color-on-secondary` |
| Brand accent (decorative only) | Brand Amber | `#E8871E` | `--color-amber` |
| Background | Eucalyptus Mist | `#EEF6F1` | `--color-background` |
| Foreground | Outback Navy | `#14395E` | `--color-foreground` |
| Card | White | `#FFFFFF` | `--color-surface` |
| Feature surface | Pouch Peach | `#FBE6CC` | `--color-surface-pastel` |
| Text on feature surface | Pouch Ink | `#8A4B0E` | `--color-pastel-ink` |
| Muted Foreground | Slate | `#4A5F73` | `--color-muted-foreground` |
| Subtle Foreground (timestamps) | Mist Slate | `#5E7184` | `--color-subtle-foreground` |
| Well / track | Gum Leaf | `#E2EEE7` | `--color-well` |
| Divider | Pale Gum | `#DCE8E0` | `--color-border` |
| Control boundary | Storm | `#7D93A6` | `--color-border-control` |
| Destructive / warning | Heartbeat Coral | `#B23A26` on `#FBE4DF` | `--color-danger` / `--color-danger-bg` |
| Success | Deep Teal | `#0B6A72` on `#DCF1EF` | `--color-ok` / `--color-ok-bg` |
| Caution | Wattle Brown | `#8A5208` on `#FCEFD6` | `--color-warn` / `--color-warn-bg` |
| Ring (focus) | Kangaroo Amber Deep | `#AF5A0A` | `--color-ring` |

**Verified contrast (WCAG 2.2):** navy on white 11.8:1 · navy on mist 10.7:1 · muted on white 6.6:1 · subtle on white 5.0:1 · white on CTA 4.9:1 · white on teal 4.9:1 · pouch ink on peach 5.6:1 · all status pairs ≥ 4.9:1 · control boundary 3.2:1.

### Color Palette (3 AM night mode)
Warm, low-blue, dim. Every text pair ≥ 4.5:1 (checked independently of light mode).

| Role | Hex |
|------|-----|
| Background | `#101B28` |
| Card | `#172638` |
| Feature surface | `#2E2318` |
| Foreground | `#F2DCC4` (11.5:1 on card) |
| Muted / subtle | `#CDB59C` (7.8:1) / `#A8927C` (5.2:1) |
| Primary / on primary | `#E59A4E` / `#1A1108` (8.0:1) |
| Status | ok `#86D0C2` on `#16322F` · warn `#F0BE72` on `#38270F` · danger `#F49A84` on `#3C1E18` (all ≥ 7:1) |

### Chart Colors

| Category | Light | Night | Pastel tint (icon wells) |
|---|---|---|---|
| Feeding | `#128E9B` | `#4FB3AA` | `#DDF2EF` |
| Sleep | `#2F5D8C` | `#8EA2D6` | `#E3EAF6` |
| Diaper | `#B7791F` | `#D9A845` | `#FBF0D5` |
| Care | `#D9503C` | `#E07A63` | `#FBE4DF` |
| Hydration (Mom) | `#7A5AA6` | `#B39AD9` | `#EEE8F6` |
| Track | `#E2EEE7` | `#213449` | n/a |

Every chart color is ≥ 3:1 against its surface (non-text contrast). White icons on the light chart colors are ≥ 3.6:1.

### Typography

- **Heading Font:** Varela Round 400 (search result for *Parenting & Baby Tracker*: soft, rounded, friendly). Single weight; never faux-bold (`font-synthesis: none`).
- **Body Font:** Atkinson Hyperlegible Next 400–800. Also the **data font**: every number, stat, timer, dose, date, percentage and anything under 16px.
- Numbers always use `font-variant-numeric: tabular-nums` so ticking timers and columns don't jitter.
- Both fonts are embedded as subset WOFF2 so they work offline.
- **Google Fonts:** [Varela Round + Atkinson Hyperlegible Next](https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;700;800&family=Varela+Round&display=swap)

| Token | Size / line-height | Font | Use |
|---|---|---|---|
| `--text-display` | 33 / 1.1 | Varela Round | Welcome headline, Pouch status |
| `--text-h1` | 27 / 1.15 | Varela Round | Screen titles |
| `--text-h2` | 21 / 1.2 | Varela Round | Card titles |
| `--text-h3` | 18 / 1.3 | Atkinson 700 | List item titles |
| `--text-body` | 16 / 1.5 | Atkinson 400 | Body, inputs (16px prevents iOS zoom-on-focus) |
| `--text-small` | 14 / 1.45 | Atkinson 400–500 | Meta lines, helper text |
| `--text-caption` | 12 / 1.4 | Atkinson 500 | Timestamps, nav labels. **The floor: nothing smaller.** |
| `--data-xl` | 46 / 1 | Atkinson 700 tnum | Live timers |
| `--data-lg` | 34 / 1 | Atkinson 700 tnum | Donut total |
| `--data-md` | 20 / 1 | Atkinson 700 tnum | Legend counts, percentages, log counts |

### Spacing Variables
*Density: 5/10, Standard. 4/8 rhythm.*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` | Tight gaps (label ↔ value) |
| `--space-sm` | `8px` | Icon gaps, button rows |
| `--space-ms` | `12px` | List row padding, field gaps |
| `--space-md` | `16px` | Standard padding |
| `--space-ml` | `20px` | Card padding |
| `--space-lg` | `24px` | Section spacing |
| `--space-xl` | `32px` | Large gaps |
| `--space-2xl` | `48px` | Screen-level separation |
| `--space-3xl` | `64px` | Hero spacing |
| `--gutter` | `18px` | Screen side padding (phone) |

### Shape
| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 12px | Inputs, tags, small wells |
| `--radius-md` | 18px | Quick-add tiles, list wells |
| `--radius-lg` | 24px | Cards, sheets |
| `--radius-xl` | 32px | Pouch feature card |
| `--radius-pill` | 999px | Buttons, chips, segmented controls, nav |

### Shadow Depths (clay)
| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-clay-sm` | `0 2px 6px rgba(20,57,94,.08), inset 0 -2px 0 rgba(20,57,94,.05)` | Chips, icon buttons, secondary buttons |
| `--shadow-clay-md` | `0 8px 22px rgba(20,57,94,.08), 0 1px 2px rgba(20,57,94,.06), inset 0 -3px 0 rgba(20,57,94,.04)` | Cards |
| `--shadow-clay-lg` | `0 14px 30px rgba(138,75,14,.14), inset 0 3px 0 rgba(255,255,255,.6), inset 0 -5px 0 rgba(138,75,14,.08)` | Pouch feature card |
| `--shadow-clay-btn` | `inset 0 2px 0 rgba(255,255,255,.28), inset 0 -3px 0 rgba(0,0,0,.18), 0 6px 14px rgba(175,90,10,.28)` | Primary button |
| `--shadow-clay-pressed` | `inset 0 3px 6px rgba(0,0,0,.22)` | Pressed state (replaces the outer shadow, no layout shift) |
| `--shadow-float` | `0 12px 28px rgba(20,57,94,.3)` | Bottom nav, toast, sheets |

---

## Component Specs

### Buttons

```css
/* Primary: one per view region. Clay pill. */
.btn-primary {
  min-height: 48px;                     /* ≥ 44px touch target */
  padding: 12px 24px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--color-primary);     /* #AF5A0A */
  color: var(--color-on-primary);       /* #FFFFFF, 4.9:1 */
  font: 700 16px/1.2 var(--font-body);
  box-shadow: var(--shadow-clay-btn);
  transition: box-shadow var(--dur-press) var(--ease-out), background-color var(--dur-state) ease;
  cursor: pointer;
}
.btn-primary:active { box-shadow: var(--shadow-clay-pressed); }   /* soft press, no movement */

/* Secondary: white clay pill with a 3:1 boundary */
.btn-secondary {
  min-height: 44px;
  padding: 10px 16px;
  border: 2px solid var(--color-border-control);   /* #7D93A6 */
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-foreground);
  font: 700 15px/1.2 var(--font-body);
  box-shadow: var(--shadow-clay-sm);
  cursor: pointer;
}

/* Hero CTA (welcome, setup save): primary at 56px tall, 18px label */
/* Text link: underlined, 14px, muted foreground; still ≥ 44px tall hit area */
/* Icon button: 44×44 circle, white, clay-sm, visible aria-label */
```

Hover (pointer devices only, `@media (hover: hover)`): tint the background, 150–200ms. No translate or scale.

### Cards

```css
.card {
  background: var(--color-surface);
  border-radius: var(--radius-lg);      /* 24px */
  padding: var(--space-ml);             /* 20px */
  box-shadow: var(--shadow-clay-md);
  margin-bottom: var(--space-md);
}
/* Feature card ("the Pouch"): pastel peach, 32px radius, clay-lg, curved bottom edge.
   Only one per screen (Home). */
.card-feature {
  background: var(--color-surface-pastel);
  border-radius: var(--radius-xl) var(--radius-xl) 50% 50% / var(--radius-xl) var(--radius-xl) 30% 30%;
  box-shadow: var(--shadow-clay-lg);
}
```
- List rows inside cards: 12px vertical padding, 1px `--color-border` divider, title 16–18px Atkinson 700, meta 14px, timestamp 12px.
- Category rows lead with a 36px icon **well** in the category's pastel tint with the category-color icon.

### Inputs
```css
.input {
  height: 48px;
  padding: 12px 14px;
  border: 1.5px solid var(--color-border-control);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  font: 400 16px var(--font-body);
}
.input:focus { border-color: var(--color-ring); box-shadow: 0 0 0 3px rgba(175, 90, 10, .25); }
```
Labels always visible above the field (never placeholder-only).

### Chips, tags & segmented controls
- Segmented control (caregiver, analytics range): `--color-well` track, 44px tall segments, selected segment = white clay pill + 700 weight.
- Choice chips: 44px, 2px control boundary; selected = Pouch Peach + amber-deep border + `aria-pressed`.
- Status tags: pastel background + dark text, always carry a word ("Ready to dose", "Watch (48h)"), never color alone. Tappable tags keep a 44px hit area.

### Navigation
- Floating bottom nav, 4 items (≤ 5), icon + text label, navy bar.
- Active item: Pouch Peach pill with navy label (9.7:1).
- Respects `env(safe-area-inset-bottom)`; scroll content has 112px bottom inset so nothing hides behind it.

### Modals (bottom sheets)
- Sheet: surface, 28px top radius, drag handle, `role="dialog"` + `aria-modal`.
- Scrim `rgba(10,25,41,.6)`. No backdrop blur.
- No entrance animation that would replay on the app's once-a-second timer re-render.

### Icons
- One family: 24px line icons, 2px stroke, round caps (Lucide-style), inline SVG, `aria-hidden` when beside text.
- Sizes: `--icon-sm` 16, `--icon-md` 22, `--icon-lg` 26.
- Emoji are allowed only as **user content** (Baby Moments) and in friendly copy, never as structural icons.

---

## Charts

| Chart | Data | Rules |
|---|---|---|
| Donut (Activity) | Part-to-whole, 4 categories | ≤ 5 slices, 3px gaps, total in the center in the data font, legend shows **count and %** for every slice (direct labels, not color alone), `role="img"` with a text summary |
| Progress bars (overview, hydration) | Value vs goal | Label left, value right in the data font (always visible), 12px bar on `--chart-track`, category color fill |
| Cooldown meter (meds) | Time remaining | Thin coral bar under the "Wait Xh" tag; the tag text carries the meaning |
| Food rainbow | Presence per color group | Check / dot mark plus label; inactive groups dimmed, not hidden |

---

## Motion
Subtle (2/10). Motion only answers an action.
- Press: shadow changes in 120ms; no scale/translate on press.
- State changes: 150–200ms ease-out.
- Live indicators (nap running dot): 1s pulse, synced to the 1s re-render.
- `prefers-reduced-motion: reduce` → all transitions and animations off.

---

## Anti-Patterns (Do NOT Use)

From ui-ux-pro-max (style + checklist):
- ❌ Inconsistent styling between screens
- ❌ Poor contrast ratios (body < 4.5:1, controls/icons < 3:1)
- ❌ Emojis as structural icons (nav, quick-log buttons, status)
- ❌ Missing `cursor: pointer` on clickable elements
- ❌ Layout-shifting hover/press effects
- ❌ Instant (0ms) state changes
- ❌ Invisible focus states

Specific to a newborn tracker:
- ❌ **Disabling pinch-zoom** (`user-scalable=no`, `maximum-scale=1`). Tired eyes need zoom.
- ❌ **Tap targets under 44px.** Parents log one-handed while holding a baby.
- ❌ **Text under 12px or ambiguous numerals** in doses, times and weights. Use the data font with tabular figures.
- ❌ **Color-only status** for allergens, meds or vaccines. Every state needs a word.
- ❌ **Alarm red for routine data.** Coral is reserved for real warnings (med cooldown, reactions, rashes).
- ❌ **Bright white, blue-heavy screens at night.** Night mode stays warm and dim.
- ❌ **Scores, grades or streaks** on feeding, sleep or a parent's self-care. Supportive prompts only.
- ❌ **Hover-only affordances** or hover lift on non-interactive cards.
- ❌ **Decorative auto-playing motion**, or animations that replay on every timer tick.
- ❌ **White text on Brand Amber `#E8871E`** (2.6:1). Use `--color-primary` for fills under text.
- ❌ **Gradient washes and glass blur** behind text.
- ❌ **Content hidden behind the floating nav** or under the home indicator.
- ❌ **Raw hex values in components.** Use tokens.
- ❌ **Marketing patterns inside the app** (testimonials, pricing, logo carousels).

---

## Pre-Delivery Checklist

- [ ] No emojis used as structural icons (SVG line icons, one family)
- [ ] `cursor: pointer` on all clickable elements
- [ ] Hover states (pointer devices) with 150–300ms transitions, no movement
- [ ] Light mode: text contrast ≥ 4.5:1; controls and meaningful icons ≥ 3:1
- [ ] Night mode contrast checked separately
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] All touch targets ≥ 44×44px
- [ ] No text under 12px; all numbers in the data font with tabular figures
- [ ] Pinch-zoom enabled; safe areas respected
- [ ] Responsive: 360px, 375px, 430px phones; landscape; centered column on tablet/desktop
- [ ] No content hidden behind fixed nav; no horizontal scroll
