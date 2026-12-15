import { LightColors, Typography, Semibold } from '../../constants/theme';
import { suppressFocusRing } from '../../utils/focusRing';
import { createSharedStyles } from './styles/sharedStyles';
import { createCoaStyles } from './styles/coaStyles';
import { createPharmacopoeiaStyles } from './styles/pharmacopoeiaStyles';
import { createStageModalStyles } from './styles/stageModalStyles';
import { createFormStyles } from './styles/formStyles';

// These controls render as real DOM nodes on web, so CSS-only properties apply even though
// React Native's style types do not declare them.
export const webSelectStyle = (colors: typeof LightColors) => ({
  ...Typography.caption,
  borderWidth: 0,
  backgroundColor: 'transparent',
  color: colors.text.primary,
  ...Semibold,
  ...suppressFocusRing,
  cursor: 'pointer',
});
export const webNoOutlineStyle = suppressFocusRing;

export const createStyles = (colors: typeof LightColors) => ({
  ...createSharedStyles(colors),
  ...createCoaStyles(colors),
  ...createPharmacopoeiaStyles(colors),
  ...createStageModalStyles(colors),
  ...createFormStyles(colors),
});
