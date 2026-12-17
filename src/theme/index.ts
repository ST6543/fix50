/**
 * FIX50 design system — donker en licht palet uit het ontwerp (FIX50 — Ontwerp, 15 dec 2026).
 *
 * Donker: koolzwart (#0E0F11) met warme gloed bovenaan (#2E1C0F), accent oranje #F97316.
 * Licht: warm papier (#F7F6F3) met lichte kop (#FFF1E3), witte kaarten en koperaccent #D95A00.
 *
 * Kleuren lopen via een actieve kleurmodus, zodat bestaande schermen zonder eigen
 * theme-hook meekleuren. `createThemedStyles` bouwt de StyleSheet per modus lui op.
 */
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

export const fonts = {
  display: 'Inter_700Bold',
  displayBold: 'Inter_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

export type ResolvedScheme = 'dark' | 'light';
export type ThemePreference = ResolvedScheme | 'auto';

export interface ColorPalette {
  background: string;
  backgroundTop: string;
  surface: string;
  surfaceAlt: string;
  surfaceHigh: string;
  cardTop: string;
  cardBottom: string;
  heroTop: string;
  heroBottom: string;
  border: string;
  borderSoft: string;
  hairline: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  primary: string;
  primaryLight: string;
  primaryDim: string;
  primaryDeep: string;
  primarySubtle: string;
  primaryBorder: string;
  onPrimary: string;
  danger: string;
  dangerSubtle: string;
  dangerBorder: string;
  dangerDim: string;
  success: string;
  successSubtle: string;
  successBorder: string;
  warning: string;
  warningSubtle: string;
  warningBorder: string;
  info: string;
  infoSubtle: string;
  infoBorder: string;
  overlay: string;
}

export const darkColors: ColorPalette = {
  background: '#0E0F11',
  /** Warme gloed bovenaan het scherm (ontwerp: #2E1C0F → #0E0F11). */
  backgroundTop: '#2E1C0F',
  surface: '#15171B',
  surfaceAlt: '#1E2126',
  surfaceHigh: '#24272C',
  cardTop: '#1E2126',
  cardBottom: '#15171B',
  heroTop: '#2B2F36',
  heroBottom: '#1F2227',
  border: '#2A2D33',
  borderSoft: '#24272C',
  /** 1px lichtrand bovenaan kaarten. */
  hairline: 'rgba(255,255,255,0.06)',
  text: '#F3F1EC',
  textMuted: '#A4A8B0',
  textSubtle: '#8B919C',
  primary: '#F97316',
  primaryLight: '#FB923C',
  primaryDim: '#EA580C',
  primaryDeep: '#C2410C',
  primarySubtle: 'rgba(249,115,22,0.12)',
  primaryBorder: 'rgba(249,115,22,0.35)',
  /** Tekst op oranje knoppen (ontwerp: #111). */
  onPrimary: '#111111',
  danger: '#FF6B6B',
  /** Zacht rood vlak en rand voor waarschuwings- en foutblokken. */
  dangerSubtle: 'rgba(255,107,107,0.12)',
  dangerBorder: 'rgba(255,107,107,0.32)',
  dangerDim: '#7F1D1D',
  success: '#4FD18B',
  successSubtle: 'rgba(79,209,139,0.12)',
  successBorder: 'rgba(79,209,139,0.32)',
  warning: '#F5B74A',
  warningSubtle: 'rgba(245,183,74,0.12)',
  warningBorder: 'rgba(245,183,74,0.30)',
  info: '#38BDF8',
  infoSubtle: 'rgba(56,189,248,0.12)',
  infoBorder: 'rgba(56,189,248,0.30)',
  overlay: 'rgba(0,0,0,0.6)',
};

/**
 * Licht palet uit "Home, lichte modus": warme achtergrond, witte kaarten met
 * rand #E3E1DA, donkere tekst en koperaccent voor acties en actieve tab.
 */
export const lightColors: ColorPalette = {
  background: '#F7F6F3',
  backgroundTop: '#FFF1E3',
  surface: '#FFFFFF',
  surfaceAlt: '#FFFFFF',
  surfaceHigh: '#ECEAE4',
  cardTop: '#FFFFFF',
  cardBottom: '#FFFFFF',
  heroTop: '#ECEAE4',
  heroBottom: '#ECEAE4',
  border: '#E3E1DA',
  borderSoft: '#E3E1DA',
  hairline: 'rgba(20,24,31,0.06)',
  text: '#14181F',
  textMuted: '#5B616B',
  textSubtle: '#7A8089',
  primary: '#D95A00',
  primaryLight: '#EA580C',
  primaryDim: '#C2410C',
  primaryDeep: '#9A3F00',
  primarySubtle: 'rgba(217,90,0,0.10)',
  primaryBorder: 'rgba(217,90,0,0.30)',
  onPrimary: '#FFFFFF',
  danger: '#C62828',
  dangerSubtle: 'rgba(198,40,40,0.10)',
  dangerBorder: 'rgba(198,40,40,0.28)',
  dangerDim: '#7F1D1D',
  success: '#1B8A5A',
  successSubtle: 'rgba(27,138,90,0.12)',
  successBorder: 'rgba(27,138,90,0.28)',
  warning: '#A15C00',
  warningSubtle: 'rgba(227,154,27,0.14)',
  warningBorder: 'rgba(161,92,0,0.28)',
  info: '#0284C7',
  infoSubtle: 'rgba(2,132,199,0.10)',
  infoBorder: 'rgba(2,132,199,0.28)',
  overlay: 'rgba(20,24,31,0.45)',
};

const palettes: Record<ResolvedScheme, ColorPalette> = {
  dark: darkColors,
  light: lightColors,
};

let activeScheme: ResolvedScheme = 'dark';

export function setActiveScheme(scheme: ResolvedScheme): void {
  activeScheme = scheme;
}

export function getActiveScheme(): ResolvedScheme {
  return activeScheme;
}

export function getPalette(scheme: ResolvedScheme = activeScheme): ColorPalette {
  return palettes[scheme];
}

/** Actieve kleuren; leest bij elke toegang het huidige palet. */
export const colors: ColorPalette = new Proxy({} as ColorPalette, {
  get: (_target, prop) => {
    if (typeof prop !== 'string') return undefined;
    return (palettes[activeScheme] as unknown as Record<string, unknown>)[prop];
  },
  ownKeys: () => Object.keys(palettes.dark),
  getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
});

type NamedStyles = Record<string, ViewStyle | TextStyle | ImageStyle>;

export function createThemedStyles<T extends NamedStyles>(
  factory: (palette: ColorPalette) => T,
): T {
  const cache: Partial<Record<ResolvedScheme, T>> = {};
  const compiled = (): T => {
    const scheme = activeScheme;
    if (!cache[scheme]) {
      cache[scheme] = StyleSheet.create(factory(palettes[scheme]) as never) as T;
    }
    return cache[scheme]!;
  };
  return new Proxy({} as T, {
    get: (_target, prop) => {
      if (typeof prop !== 'string') return undefined;
      return (compiled() as Record<string, unknown>)[prop];
    },
    ownKeys: () => Object.keys(compiled()),
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  });
}

export const spacing = {
  xs: 4,
  s: 8,
  m: 12,
  l: 16,
  xl: 20,
  xxl: 32,
} as const;

/** Vaste schermrand en kaartpadding, zodat elk scherm hetzelfde ritme heeft. */
export const layout = {
  screenPadding: 20,
  cardPadding: 16,
  maxWidth: 720,
} as const;

function buildTypography(c: ColorPalette) {
  return {
    title: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      fontWeight: '700' as const,
      color: c.text,
      letterSpacing: -0.5,
    },
    /** Grote schermkop uit het ontwerp: 28px, dik, strak. */
    pageTitle: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      fontWeight: '700' as const,
      color: c.text,
      letterSpacing: -0.5,
      lineHeight: 34,
    },
    /** Groot scherm- of hero-cijfer. */
    hero: {
      fontFamily: fonts.displayBold,
      fontSize: 32,
      fontWeight: '700' as const,
      color: c.text,
      letterSpacing: -1,
    },
    heading: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 19,
      fontWeight: '600' as const,
      color: c.text,
      letterSpacing: -0.2,
    },
    subheading: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 16,
      fontWeight: '600' as const,
      color: c.text,
    },
    body: {
      fontFamily: fonts.body,
      fontSize: 15,
      fontWeight: '400' as const,
      color: c.text,
    },
    caption: {
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '400' as const,
      color: c.textMuted,
    },
    metric: {
      fontFamily: fonts.displayBold,
      fontSize: 38,
      fontWeight: '700' as const,
      color: c.text,
      letterSpacing: -1,
    },
    /** Kleine uppercase labels boven secties. */
    eyebrow: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 12,
      fontWeight: '600' as const,
      color: c.textMuted,
      letterSpacing: 0.8,
      textTransform: 'uppercase' as const,
    },
    eyebrowBrand: {
      fontFamily: fonts.bodySemiBold,
      fontSize: 12,
      fontWeight: '600' as const,
      color: c.primary,
      letterSpacing: 0.8,
      textTransform: 'uppercase' as const,
    },
    /** Cijfers in tiles en readouts. */
    stat: {
      fontFamily: fonts.displayBold,
      fontSize: 22,
      fontWeight: '700' as const,
      color: c.text,
      letterSpacing: -0.3,
    },
  };
}

export type Typography = ReturnType<typeof buildTypography>;

const typographyByScheme: Record<ResolvedScheme, Typography> = {
  dark: buildTypography(darkColors),
  light: buildTypography(lightColors),
};

export const typography: Typography = new Proxy({} as Typography, {
  get: (_target, prop) => {
    if (typeof prop !== 'string') return undefined;
    return (typographyByScheme[activeScheme] as unknown as Record<string, unknown>)[prop];
  },
  ownKeys: () => Object.keys(typographyByScheme.dark),
  getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
});

export const radii = {
  s: 10,
  m: 14,
  l: 22,
  xl: 26,
  pill: 999,
} as const;

function buildShadows(c: ColorPalette) {
  const light = c.background === lightColors.background;
  return {
    card: {
      shadowColor: '#000',
      shadowOpacity: light ? 0.1 : 0.35,
      shadowRadius: light ? 18 : 28,
      shadowOffset: { width: 0, height: light ? 6 : 12 },
      elevation: light ? 2 : 4,
    },
    /** Oranje gloed onder primaire acties (ontwerp: 0 8px 24px rgba(249,115,22,.35)). */
    glow: {
      shadowColor: c.primary,
      shadowOpacity: light ? 0.28 : 0.35,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6,
    },
  };
}

export type Shadows = ReturnType<typeof buildShadows>;

const shadowsByScheme: Record<ResolvedScheme, Shadows> = {
  dark: buildShadows(darkColors),
  light: buildShadows(lightColors),
};

export const shadows: Shadows = new Proxy({} as Shadows, {
  get: (_target, prop) => {
    if (typeof prop !== 'string') return undefined;
    return (shadowsByScheme[activeScheme] as unknown as Record<string, unknown>)[prop];
  },
  ownKeys: () => Object.keys(shadowsByScheme.dark),
  getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
});

export const theme = { colors, spacing, typography, radii, shadows, fonts, layout };
export type Theme = typeof theme;
