import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { categories, light, night, nightCategory, type CategoryKey, type Palette } from './tokens';

type Theme = {
  night: boolean;
  c: Palette;
  cat: (key: CategoryKey) => { label: string; tile: string; icon: string; ink: string };
};

const Ctx = createContext<Theme>({ night: false, c: light, cat: (k) => categories[k] });

export function ThemeProvider({ night: isNight, children }: { night: boolean; children: ReactNode }) {
  const value = useMemo<Theme>(
    () => ({
      night: isNight,
      c: isNight ? night : light,
      // Night Mode collapses every category to the amber ramp.
      cat: (k) => (isNight ? { label: categories[k].label, ...nightCategory } : categories[k]),
    }),
    [isNight],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  return useContext(Ctx);
}
