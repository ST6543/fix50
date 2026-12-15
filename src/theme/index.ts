/**
 * FIX50 design system — overgenomen uit het ontwerp (FIX50 — Ontwerp, 15 dec 2026).
 * Kleuren, maten, radii en schaduwen komen uit de ontwerpbestanden.
 *
 * Achtergrond: koolzwart (#0E0F11) met een warme gloed bovenaan (#2E1C0F).
 * Accent: oranje #F97316 → #EA580C. Status: groen #4FD18B, geel #F5B74A, rood #FF6B6B.
 * Typografie: Inter (400/500/600/700).
 */
export const fonts = {
  display: 'Inter_700Bold',
  displayBold: 'Inter_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

export const colors = {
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
  dangerDim: '#7F1D1D',
  success: '#4FD18B',
  successSubtle: 'rgba(79,209,139,0.12)',
  successBorder: 'rgba(79,209,139,0.32)',
  warning: '#F5B74A',
  info: '#38BDF8',
  overlay: 'rgba(0,0,0,0.6)',
} as const;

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

export const typography = {
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    fontWeight: '700' as const,
    color: colors.text,
    letterSpacing: -0.5,
  },
  /** Grote schermkop uit het ontwerp: 28px, dik, strak. */
  pageTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    fontWeight: '700' as const,
    color: colors.text,
    letterSpacing: -0.5,
    lineHeight: 34,
  },
  /** Groot scherm- of hero-cijfer. */
  hero: {
    fontFamily: fonts.displayBold,
    fontSize: 32,
    fontWeight: '700' as const,
    color: colors.text,
    letterSpacing: -1,
  },
  heading: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 19,
    fontWeight: '600' as const,
    color: colors.text,
    letterSpacing: -0.2,
  },
  subheading: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    fontWeight: '600' as const,
    color: colors.text,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '400' as const,
    color: colors.text,
  },
  caption: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '400' as const,
    color: colors.textMuted,
  },
  metric: {
    fontFamily: fonts.displayBold,
    fontSize: 38,
    fontWeight: '700' as const,
    color: colors.text,
    letterSpacing: -1,
  },
  /** Kleine uppercase labels boven secties. */
  eyebrow: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    fontWeight: '600' as const,
    color: colors.textMuted,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  eyebrowBrand: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    fontWeight: '600' as const,
    color: colors.primary,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  /** Cijfers in tiles en readouts. */
  stat: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: '700' as const,
    color: colors.text,
    letterSpacing: -0.3,
  },
} as const;

export const radii = {
  s: 10,
  m: 14,
  l: 22,
  xl: 26,
  pill: 999,
} as const;

export const shadows = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  /** Oranje gloed onder primaire acties (ontwerp: 0 8px 24px rgba(249,115,22,.35)). */
  glow: {
    shadowColor: '#F97316',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

export const theme = { colors, spacing, typography, radii, shadows, fonts, layout };
export type Theme = typeof theme;
