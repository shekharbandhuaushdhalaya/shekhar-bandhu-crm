import type { TextStyle } from 'react-native';

export { getStatusTone } from '../utils/status';

// Official Brand Design System for Shekhar Bandhu Aushdhalaya
export const LightColors = {
  bg: {
    primary: '#FAF9F7',
    secondary: '#FFFFFF',
    card: '#FFFFFF',
    cardHover: '#F4F1EC',
  },
  border: '#E7E3DD',
  text: {
    primary: '#1C1A18',
    secondary: '#5A544D',
    muted: '#6E675F',
  },
  primary: '#A33D2E',
  onPrimary: '#FFFFFF',
  primaryLight: 'rgba(163, 61, 46, 0.08)',
  success: '#2F6B4F',
  successLight: 'rgba(47, 107, 79, 0.10)',
  warning: '#8A6420',
  warningLight: 'rgba(138, 100, 32, 0.10)',
  danger: '#B3402F',
  dangerLight: 'rgba(179, 64, 47, 0.10)',
  info: '#35606B',
  infoLight: 'rgba(53, 96, 107, 0.10)',
  // Series colour for charts and campaign channels. Not an accent: actions use `primary`.
  purple: '#6B5A7E',
  purpleLight: 'rgba(107, 90, 126, 0.10)',
};

export const DarkColors = {
  bg: {
    primary: '#141210',
    secondary: '#1C1916',
    card: '#221E1A',
    cardHover: '#2B2621',
  },
  border: 'rgba(231, 227, 221, 0.12)',
  text: {
    primary: '#F3EFE9',
    secondary: '#C4BCB2',
    muted: '#948C82',
  },
  primary: '#E27A68',
  onPrimary: '#1B1613',
  primaryLight: 'rgba(226, 122, 104, 0.16)',
  success: '#5FB37B',
  successLight: 'rgba(95, 179, 123, 0.12)',
  warning: '#B58A4A',
  warningLight: 'rgba(181, 138, 74, 0.15)',
  danger: '#F65B50',
  dangerLight: 'rgba(244, 67, 54, 0.15)',
  info: '#64A6B5',
  infoLight: 'rgba(100, 166, 181, 0.12)',
  purple: '#9886B8',
  purpleLight: 'rgba(152, 134, 184, 0.15)',
};

// The ladder steps by 2 below md because dense tables need 6, 10 and 12 far more often
// than the coarse layout rhythm does. Existing keys keep their values.
export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  huge: 64,
};

export const ControlHeight = { input: 44, buttonSm: 40, buttonMd: 44 };

// Smaller than xs is a stray value, not a decision.
// One canvas width for page content. The dashboard is the only full-bleed screen.
export const Layout = { contentMaxWidth: 1440 };

// Three steps: a control, a surface, a capsule. Anything else was drift.
export const Radius = { sm: 6, md: 12, pill: 999 };

// One motion vocabulary: 160ms for state changes, 240ms for surfaces entering.
export const Motion = {
  fast: 160,
  base: 240,
  shimmer: 1400,
};

export const Shadows = {
  card: { boxShadow: 'none', elevation: 0 },
  header: { boxShadow: 'none', elevation: 0 },
  // Overlays only. Two warm neutral greys, never one black blur: a black shadow on
  // a warm canvas reads as dirty rather than deep.
  hover: { boxShadow: '0px 1px 2px rgba(28,26,24,0.04), 0px 8px 20px rgba(28,26,24,0.06)', elevation: 2 },
  floating: { boxShadow: '0px 1px 2px rgba(28,26,24,0.04), 0px 12px 32px rgba(28,26,24,0.06)', elevation: 6 },
  modal: { boxShadow: '0px 2px 4px rgba(28,26,24,0.05), 0px 24px 60px rgba(28,26,24,0.10)', elevation: 10 },
};

export type Stage = 'lead' | 'contacted' | 'proposal' | 'negotiation' | 'won' | 'lost';
export const STAGES: Stage[] = ['lead', 'contacted', 'proposal', 'negotiation', 'won', 'lost'];
// A stage is a position in a sequence, not a kind, so it carries no hue: the
// column order and the label say which stage it is. Only the two outcomes keep a
// colour, because those are the only two a reader acts on.
export const getStageColors = (colors: typeof LightColors): Record<Stage, string> => ({
  lead: colors.text.secondary,
  contacted: colors.text.secondary,
  proposal: colors.text.secondary,
  negotiation: colors.text.secondary,
  won: colors.success,
  lost: colors.danger,
});



// Named font weights are bundled locally, so offline and native rendering match web.
// One compact type scale shared by every page, table, form and navigation surface.
export const Typography = {
  display: { fontFamily: 'Manrope_700', fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.3 },
  // The one role a figure may use when it is the point of the surface. It is
  // larger than `display` so a KPI tile has a focal point, and it is the only
  // place that size is written, so a dashboard cannot invent its own.
  metric: { fontFamily: 'Manrope_700', fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.6 },
  h1: { fontFamily: 'Manrope_700', fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2 },
  h2: { fontFamily: 'Manrope_700', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  h3: { fontFamily: 'Manrope_700', fontSize: 14, lineHeight: 19, fontWeight: '700' },
  body: { fontFamily: 'Inter_500', fontSize: 14, lineHeight: 21, fontWeight: '500' },
  bodySm: { fontFamily: 'Inter_500', fontSize: 13, lineHeight: 19, fontWeight: '500' },
  caption: { fontFamily: 'Inter_500', fontSize: 11, lineHeight: 15, fontWeight: '500' },
  eyebrow: { fontFamily: 'Inter_500', fontSize: 11, lineHeight: 15, fontWeight: '500', letterSpacing: 0.1 },
} satisfies Record<string, TextStyle>;

// The only place a weight may be written. Style sheets spread one of these
// instead of repeating the literal, so a role change reaches every surface.
export const FontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  heavy: '800',
} as const;

type FontWeightStyle = { fontWeight: TextStyle['fontWeight'] };

export const Regular: FontWeightStyle = { fontWeight: FontWeights.regular };
export const Medium: FontWeightStyle = { fontWeight: FontWeights.medium };
export const Semibold: FontWeightStyle = { fontWeight: FontWeights.semibold };
/** Display only — `heavy-weight` holds 700+ to the titles that declare it. */
export const Bold: FontWeightStyle = { fontWeight: FontWeights.bold };
export const Heavy: FontWeightStyle = { fontWeight: FontWeights.heavy };

// Money and counts must align digit-to-digit in every table and KPI.
export const NumericText = { fontVariant: ['tabular-nums'] } as TextStyle;

export function withAlpha(color: string, alpha = 0.1): string {
  const hex = color.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return `rgba(${parseInt(hex.slice(0, 2), 16)},${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},${alpha})`;
  const rgb = color.match(/rgba?\(([^)]+)\)/);
  return rgb ? `rgba(${rgb[1].split(',').slice(0, 3).join(',')},${alpha})` : color;
}
