# Page Override: Activity (analytics)

> Overrides MASTER.md for the Activity screen.

- Range control: segmented, 4 segments, 44px.
- Donut: 160px, 20px stroke, 3px gaps, center total `--data-lg`, caption "Logs {range}".
- Legend (direct labels): swatch · category · count · percentage of total. Counts and % in the data font.
- Overview bars: label + % value always visible; bar fills use chart tokens; Hydration (Mom) uses
  `--chart-hydration` (violet), so it is never confused with Diaper (gold).
