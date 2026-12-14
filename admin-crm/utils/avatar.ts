import { withAlpha } from '../constants/theme';

export type AvatarPaletteColors = { primary: string; success: string; warning: string; danger: string; info: string };

export function getAvatarColor(name: string, colors: AvatarPaletteColors) {
  const hash = name.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const palettes = [
    { bg: withAlpha(colors.primary, 0.08), text: colors.primary },
    { bg: withAlpha(colors.success, 0.08), text: colors.success },
    { bg: withAlpha(colors.warning, 0.08), text: colors.warning },
    { bg: withAlpha(colors.danger, 0.08), text: colors.danger },
    { bg: withAlpha(colors.info, 0.08), text: colors.info },
  ];
  return palettes[hash % palettes.length];
}
