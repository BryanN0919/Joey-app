import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ImageSourcePropType } from 'react-native';
import type { BabySex } from '@/data/types';
import { brands, categories, dark, darkCategory, light, night, nightCategory, type BrandKey, type CategoryKey, type Palette } from './tokens';

const MASCOT: Record<BrandKey, { full: ImageSourcePropType; sleep: ImageSourcePropType; face: ImageSourcePropType } | null> = {
  girl: { full: require('../../assets/mascot-girl.png'), sleep: require('../../assets/mascot-girl-sleep.png'), face: require('../../assets/mascot-girl-face.png') },
  boy: { full: require('../../assets/mascot-boy.png'), sleep: require('../../assets/mascot-boy-sleep.png'), face: require('../../assets/mascot-boy-face.png') },
  neutral: null,
};

export type Brand = {
  key: BrandKey;
  /** Full-body kangaroo, or null for the neutral look. */
  mascot: ImageSourcePropType | null;
  /** The same kangaroo with eyes closed, for the sleep animation. */
  sleeping: ImageSourcePropType | null;
  /** Head-only crop for round avatars. */
  face: ImageSourcePropType | null;
  /** Soft background behind the mascot. */
  tint: string;
};

type Theme = {
  look: 'light' | 'dark' | 'night';
  /** Dark surfaces: the dark look or Night Mode. Use it to pick contrast. */
  dark: boolean;
  c: Palette;
  cat: (key: CategoryKey) => { label: string; tile: string; icon: string; ink: string };
  brand: Brand;
};

export function brandKey(sex: BabySex | null | undefined): BrandKey {
  return sex === 'girl' || sex === 'boy' ? sex : 'neutral';
}

/** The look for a given sex, for screens that preview it before it's saved (setup, add baby). */
export function brandFor(sex: BabySex | null | undefined, look: 'light' | 'dark' | 'night' = 'light'): Brand {
  const key = brandKey(sex);
  const tint = look === 'night' ? nightCategory.tile : brands[key][look === 'dark' ? 'dark' : 'light'].tint;
  return { key, mascot: MASCOT[key]?.full ?? null, sleeping: MASCOT[key]?.sleep ?? null, face: MASCOT[key]?.face ?? null, tint };
}

const Ctx = createContext<Theme>({ look: 'light', dark: false, c: light, cat: (k) => categories[k], brand: brandFor(null) });

export function ThemeProvider({ look, sex, children }: { look: 'light' | 'dark' | 'night'; sex?: BabySex | null; children: ReactNode }) {
  const value = useMemo<Theme>(() => {
    const key = brandKey(sex);
    const base = { light, dark, night }[look];
    // The girl / boy color replaces the primary in the light and dark looks. Night Mode stays amber.
    const c: Palette = look === 'night' ? base : { ...base, ...pick(brands[key][look]) };
    return {
      look,
      dark: look !== 'light',
      c,
      // Night Mode collapses every category to the amber ramp.
      cat: (k) => (look === 'light' ? categories[k] : { label: categories[k].label, ...(look === 'night' ? nightCategory : darkCategory(categories[k])) }),
      brand: brandFor(sex, look),
    };
  }, [look, sex]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const pick = ({ primary, onPrimary }: { primary: string; onPrimary: string }) => ({ primary, onPrimary });

export function useTheme() {
  return useContext(Ctx);
}
