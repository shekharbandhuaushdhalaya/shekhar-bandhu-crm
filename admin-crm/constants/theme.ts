import type { TextStyle } from 'react-native';

export { getStatusTone } from '../utils/status';

// Official Brand Design System for Shekhar Bandhu Aushdhalaya
export const LightColors = {
  bg: {
    primary: '#F6F7F9',
    secondary: '#FFFFFF',
    card: '#FFFFFF',
    cardHover: '#F1F3F5',
  },
  border: '#E5E8ED',
  text: {
    primary: '#202631',
    secondary: '#586273',
    muted: '#8490A0',
  },
  primary: '#A33D2E',
  primaryLight: 'rgba(163, 61, 46, 0.08)',
  success: '#2B7A4B',
  successLight: 'rgba(43, 122, 75, 0.10)',
  warning: '#8C642C',
  warningLight: 'rgba(156, 117, 58, 0.10)',
  danger: '#D32F2F',
  dangerLight: 'rgba(211, 47, 47, 0.10)',
  info: '#367582',
  infoLight: 'rgba(59, 126, 140, 0.10)',
  purple: '#6E5C8C',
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
    primary: '#11151B',
    secondary: '#191F28',
    card: '#202833',
    cardHover: '#293342',
  },
  border: 'rgba(226, 232, 240, 0.11)',
  text: {
    primary: '#F3F5F8',
    secondary: '#B8C1CE',
    muted: '#8793A3',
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

export const Spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };

export const ControlHeight = { input: 44, buttonSm: 40, buttonMd: 44 };

export const Radius = { sm: 8, md: 10, lg: 14, xl: 18 };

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

export function withAlpha(color: string, alpha = 0.1): string {
  const hex = color.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return `rgba(${parseInt(hex.slice(0, 2), 16)},${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},${alpha})`;
  const rgb = color.match(/rgba?\(([^)]+)\)/);
  return rgb ? `rgba(${rgb[1].split(',').slice(0, 3).join(',')},${alpha})` : color;
}
