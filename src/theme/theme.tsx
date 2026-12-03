import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { categories, dark, darkCategory, light, night, nightCategory, type CategoryKey, type Palette } from './tokens';

type Theme = {
  /** Dark surfaces: the dark look or Night Mode. Use it to pick contrast. */
  dark: boolean;
  c: Palette;
  cat: (key: CategoryKey) => { label: string; tile: string; icon: string; ink: string };
};

const Ctx = createContext<Theme>({ dark: false, c: light, cat: (k) => categories[k] });

export function ThemeProvider({ look, children }: { look: 'light' | 'dark' | 'night'; children: ReactNode }) {
  const value = useMemo<Theme>(
    () => ({
      dark: look !== 'light',
      c: { light, dark, night }[look],
      // Night Mode collapses every category to the amber ramp.
      cat: (k) => (look === 'light' ? categories[k] : { label: categories[k].label, ...(look === 'night' ? nightCategory : darkCategory(categories[k])) }),
    }),
    [look],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  return useContext(Ctx);
}
