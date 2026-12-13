import React, { type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppModal, type AppModalAction, type AppModalSize } from './AppModal';
import { AppText } from './AppText';
import { FormField } from './FormField';
import { InlineAlert } from './InlineAlert';
import { Spacing, Typography, LightColors } from '../constants/theme';
import { useStyles } from '../utils/themeContext';

export interface ModalFormField {
  key: string;
  label: string;
  required?: boolean;
  description?: string;
  /** Spans both columns on a wide dialog. */
  wide?: boolean;
  /** Stacking order for a control that opens an absolutely positioned panel, so the
   *  panel paints over the fields below it. Higher numbers sit on top. */
  layer?: number;
  control: ReactNode;
}

export interface ModalFormProps {
  fields: ModalFormField[];
  /** Two columns need a panel wide enough to hold them; 'auto' decides from the dialog size. */
  columns?: 1 | 2 | 'auto';
  error?: string | null;
  /** Explanatory line under the fields: how the values are used. */
  note?: string;
  children?: ReactNode;
}

/** zIndex has to come from a value, not a style sheet; a call keeps it out of JSX. */
const layerStyle = (z: number) => ({ zIndex: z });

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg },
  cell: { flexGrow: 1, flexBasis: '100%' },
  cellHalf: { flexBasis: '46%' },
  note: { ...Typography.caption, color: colors.text.muted },
  extra: { width: '100%', gap: Spacing.md },
});

/** Field grid for a dialog: two columns on a wide panel, one on a phone. */
export function ModalForm({ fields, error, note, children, columns = 'auto' }: ModalFormProps) {
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  const twoColumns = columns === 2 || (columns === 'auto' && width >= 768);

  return (
    <View style={styles.grid}>
      {error ? <View style={styles.cell}><InlineAlert message={error} /></View> : null}
      {fields.map(field => (
        <View key={field.key} style={[styles.cell, twoColumns && !field.wide && styles.cellHalf, field.layer ? layerStyle(field.layer) : null]}>
          <FormField label={field.label} required={field.required} description={field.description} tight>
            {field.control}
          </FormField>
        </View>
      ))}
      {note ? <View style={styles.cell}><AppText style={styles.note}>{note}</AppText></View> : null}
      {children ? <View style={styles.extra}>{children}</View> : null}
    </View>
  );
}

export interface ModalFormDialogProps extends Omit<ModalFormProps, 'children'> {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: AppModalSize;
  footer: AppModalAction[];
  busy?: boolean;
  dismissOnBackdrop?: boolean;
  children?: ReactNode;
}

/** AppModal plus the field grid, for dialogs that exist to collect values. */
export function ModalFormDialog({ visible, onClose, title, subtitle, size = 'md', footer, busy = false, dismissOnBackdrop, children, ...form }: ModalFormDialogProps) {
  const columns = form.columns ?? (size === 'sm' ? 1 : 'auto');
  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size={size}
      loading={busy}
      dismissOnBackdrop={dismissOnBackdrop}
      keyboardAvoiding
      footer={footer}
    >
      <ModalForm {...form} columns={columns}>{children}</ModalForm>
    </AppModal>
  );
}
