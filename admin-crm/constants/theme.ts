import type { TextStyle } from 'react-native';

export { getStatusTone } from '../utils/status';

// Official Brand Design System for Shekhar Bandhu Aushdhalaya
export const LightColors = {
  // A neutral canvas, not a warm one: the paper tone read as beige next to white cards and
  // fought the brand accent for attention. The accent is the only warm thing on the page.
  bg: {
    primary: '#F6F6F7',
    secondary: '#FFFFFF',
    card: '#FFFFFF',
    cardHover: '#F0F0F2',
  },
  border: '#E3E3E7',
  text: {
    primary: '#18181B',
    secondary: '#52525B',
    muted: '#6B6B73',
  },
  primary: '#9E3B2C',
  onPrimary: '#FFFFFF',
  // The brand's own field: the login art panel and any future full-bleed brand block.
  // It is deeper than `primary` because a large area of the accent glares, and `onBrand`
  // is the only ink that goes on it.
  brandSurface: '#7E2E22',
  onBrand: '#FDF6F3',
  primaryLight: 'rgba(158, 59, 44, 0.08)',
  success: '#1F7A4D',
  successLight: 'rgba(31, 122, 77, 0.10)',
  warning: '#96650F',
  warningLight: 'rgba(150, 101, 15, 0.10)',
  danger: '#B42318',
  dangerLight: 'rgba(180, 35, 24, 0.10)',
  info: '#2F5D8A',
  infoLight: 'rgba(47, 93, 138, 0.10)',
  // Series colour for charts and campaign channels. Not an accent: actions use `primary`.
  purple: '#63588F',
  purpleLight: 'rgba(99, 88, 143, 0.10)',
};

export const DarkColors = {
  bg: {
    primary: '#0F1113',
    secondary: '#16191C',
    card: '#1B1F23',
    cardHover: '#242930',
  },
  border: 'rgba(255, 255, 255, 0.10)',
  text: {
    primary: '#F4F4F5',
    secondary: '#C3C8CE',
    muted: '#8F959D',
  },
  primary: '#E87C6B',
  onPrimary: '#1A1110',
  brandSurface: '#2C1A17',
  onBrand: '#F3E4DF',
  primaryLight: 'rgba(232, 124, 107, 0.16)',
  success: '#5FBF8B',
  successLight: 'rgba(95, 191, 139, 0.12)',
  warning: '#D2A455',
  warningLight: 'rgba(210, 164, 85, 0.15)',
  danger: '#F87171',
  dangerLight: 'rgba(248, 113, 113, 0.15)',
  info: '#7FB0E0',
  infoLight: 'rgba(127, 176, 224, 0.12)',
  purple: '#A79BD0',
  purpleLight: 'rgba(167, 155, 208, 0.15)',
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
// 8 and 14 rather than 6 and 12: at the sizes this app uses, a 12-point corner on a
// 124-point tile reads as a rectangle with rounded ends rather than a soft surface.
export const Radius = { sm: 8, md: 14, pill: 999 };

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
  display: { fontFamily: 'Manrope_700', fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4 },
  // The one role a figure may use when it is the point of the surface. It is
  // larger than `display` so a KPI tile has a focal point, and it is the only
  // place that size is written, so a dashboard cannot invent its own.
  metric: { fontFamily: 'Manrope_700', fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.8 },
  h1: { fontFamily: 'Manrope_700', fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  h2: { fontFamily: 'Manrope_700', fontSize: 16, lineHeight: 22, fontWeight: '700', letterSpacing: -0.2 },
  h3: { fontFamily: 'Manrope_700', fontSize: 14, lineHeight: 20, fontWeight: '700' },
  body: { fontFamily: 'Inter_500', fontSize: 14, lineHeight: 21, fontWeight: '500' },
  // Same metrics as `body`. The name survives only until its call sites move to `body`; 13/19 sat
  // one point below 14/21, which is invisible on screen and costs a decision per screen.
  bodySm: { fontFamily: 'Inter_500', fontSize: 14, lineHeight: 21, fontWeight: '500' },
  caption: { fontFamily: 'Inter_500', fontSize: 11, lineHeight: 15, fontWeight: '500' },
  eyebrow: { fontFamily: 'Inter_500', fontSize: 11, lineHeight: 15, fontWeight: '500', letterSpacing: 0.1 },
} satisfies Record<string, TextStyle>;

// The only place a weight may be written. Style sheets spread one of these
// instead of repeating the literal, so a role change reaches every surface.
const FontWeights = {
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
