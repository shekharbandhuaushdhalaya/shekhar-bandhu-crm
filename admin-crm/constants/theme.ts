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
  primaryLight: 'rgba(163, 61, 46, 0.08)',
  success: '#2F6B4F',
  successLight: 'rgba(47, 107, 79, 0.10)',
  warning: '#8A6420',
  warningLight: 'rgba(138, 100, 32, 0.10)',
  danger: '#B3402F',
  dangerLight: 'rgba(179, 64, 47, 0.10)',
  info: '#35606B',
  infoLight: 'rgba(53, 96, 107, 0.10)',
  purple: '#6B5A7E',
  pipeline: {
    lead: '#A33D2E',
    contacted: '#367582',
    proposal: '#B58A4A',
    negotiation: '#6E5C8C',
    won: '#2B7A4B',
    lost: '#A33D2E',
  },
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
  pipeline: {
    lead: '#E27A68',
    contacted: '#64A6B5',
    proposal: '#D0AA67',
    negotiation: '#9886B8',
    won: '#5FB37B',
    lost: '#E27A68',
  },
};

export const Spacing = { xs: 4, sm: 8, md: 16, lg: 28, xl: 40 };

export const ControlHeight = { input: 44, buttonSm: 40, buttonMd: 44 };

export const Radius = { sm: 8, md: 10, lg: 14, xl: 20 };

// One motion vocabulary: 160ms for state changes, 240ms for surfaces entering.
export const Motion = {
  fast: 160,
  base: 240,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
};

export const Shadows = {
  card: { boxShadow: 'none', elevation: 0 },
  header: { boxShadow: 'none', elevation: 0 },
  hover: { boxShadow: '0px 2px 4px rgba(43,26,24,0.08), 0px 10px 24px rgba(43,26,24,0.09)', elevation: 3 },
  floating: { boxShadow: '0px 6px 14px rgba(0,0,0,0.18)', elevation: 12 },
  modal: { boxShadow: '0px 10px 15px rgba(0,0,0,0.2)', elevation: 10 },
};

export type Stage = 'lead' | 'contacted' | 'proposal' | 'negotiation' | 'won' | 'lost';
export const STAGES: Stage[] = ['lead', 'contacted', 'proposal', 'negotiation', 'won', 'lost'];
export const getStageColors = (colors: typeof LightColors) => ({
  lead: colors.pipeline.lead,
  contacted: colors.pipeline.contacted,
  proposal: colors.pipeline.proposal,
  negotiation: colors.pipeline.negotiation,
  won: colors.pipeline.won,
  lost: colors.pipeline.lost,
});



// Named font weights are bundled locally, so offline and native rendering match web.
// One compact type scale shared by every page, table, form and navigation surface.
export const Typography = {
  display: { fontFamily: 'Manrope_700', fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.3 },
  h1: { fontFamily: 'Manrope_700', fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2 },
  h2: { fontFamily: 'Manrope_700', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  h3: { fontFamily: 'Manrope_700', fontSize: 14, lineHeight: 19, fontWeight: '700' },
  body: { fontFamily: 'Inter_500', fontSize: 14, lineHeight: 21, fontWeight: '500' },
  bodySm: { fontFamily: 'Inter_500', fontSize: 13, lineHeight: 19, fontWeight: '500' },
  caption: { fontFamily: 'Inter_600', fontSize: 11, lineHeight: 15, fontWeight: '600' },
  eyebrow: { fontFamily: 'Inter_600', fontSize: 11, lineHeight: 15, fontWeight: '600', letterSpacing: 0.1 },
} satisfies Record<string, TextStyle>;

// Money and counts must align digit-to-digit in every table and KPI.
export const NumericText = { fontVariant: ['tabular-nums'] } as TextStyle;

export function withAlpha(color: string, alpha = 0.1): string {
  const hex = color.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return `rgba(${parseInt(hex.slice(0, 2), 16)},${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},${alpha})`;
  const rgb = color.match(/rgba?\(([^)]+)\)/);
  return rgb ? `rgba(${rgb[1].split(',').slice(0, 3).join(',')},${alpha})` : color;
}
