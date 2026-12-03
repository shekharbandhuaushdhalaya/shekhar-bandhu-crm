export type AvatarPaletteColors = { primary: string; success: string; warning: string; danger: string; info: string };

export function getAvatarColor(name: string, colors: AvatarPaletteColors) {
  const hash = name.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const palettes = [
    { bg: `${colors.primary}15`, text: colors.primary },
    { bg: `${colors.success}15`, text: colors.success },
    { bg: `${colors.warning}15`, text: colors.warning },
    { bg: `${colors.danger}15`, text: colors.danger },
    { bg: `${colors.info}15`, text: colors.info },
    { bg: '#8A2BE215', text: '#8A2BE2' },
    { bg: '#FF00FF15', text: '#FF00FF' },
  ];
  return palettes[hash % palettes.length];
}
