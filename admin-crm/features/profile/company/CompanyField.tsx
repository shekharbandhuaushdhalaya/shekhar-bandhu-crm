import { ReactNode } from 'react';
import { View } from 'react-native';
import { FormField } from '../../../components/FormField';
import { Spacing, Radius } from '../../../constants/theme';
import { useStyles } from '../../../utils/themeContext';
import { createStyles } from '../profileStyles';

type FieldGrow = 'base' | 'wider' | 'wide' | 'indented';

const GROW_STYLE: Record<FieldGrow, 'field' | 'fieldWider' | 'fieldWide' | 'fieldIndented'> = {
  base: 'field',
  wider: 'fieldWider',
  wide: 'fieldWide',
  indented: 'fieldIndented',
};

export function Field({ label, grow = 'base', required, hint, children }: { label: string; grow?: FieldGrow; required?: boolean; hint?: ReactNode; children: ReactNode }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles[GROW_STYLE[grow]]}>
      <FormField label={label} required={required}>{children}</FormField>
      {hint}
    </View>
  );
}

export const qrImageCss = (borderColor: string, backgroundColor: string) => ({
  height: 105,
  width: 105,
  borderRadius: Radius.sm,
  borderWidth: 1,
  borderStyle: 'solid' as const,
  borderColor,
  backgroundColor,
  padding: Spacing.xs,
  objectFit: 'contain' as const,
});
