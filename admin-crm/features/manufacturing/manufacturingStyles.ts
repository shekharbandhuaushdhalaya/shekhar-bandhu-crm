import { LightColors } from '../../constants/theme';
import { suppressFocusRing } from '../../utils/focusRing';
import { createSharedStyles } from './styles/sharedStyles';
import { createCoaStyles } from './styles/coaStyles';
import { createPharmacopoeiaStyles } from './styles/pharmacopoeiaStyles';
import { createStageModalStyles } from './styles/stageModalStyles';
import { createFormStyles } from './styles/formStyles';

export const webNoOutlineStyle = suppressFocusRing;

export const createStyles = (colors: typeof LightColors) => ({
  ...createSharedStyles(colors),
  ...createCoaStyles(colors),
  ...createPharmacopoeiaStyles(colors),
  ...createStageModalStyles(colors),
  ...createFormStyles(colors),
});
