import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { AppModal } from './AppModal';
import { useTheme } from '../utils/themeContext';
import { Radius, Spacing } from '../constants/theme';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  iconName?: keyof typeof Ionicons.glyphMap;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  visible, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel',
  destructive = false, loading = false, iconName, onConfirm, onCancel,
}) => {
  const { colors } = useTheme();

  return (
    <AppModal
      visible={visible}
      onClose={onCancel}
      title={title}
      size="sm"
      scrollable={false}
      dismissOnBackdrop={!loading}
      loading={loading}
      footer={[
        { label: cancelLabel, onPress: onCancel, variant: 'secondary', disabled: loading },
        {
          label: confirmLabel,
          onPress: onConfirm,
          primary: true,
          variant: destructive ? 'danger' : 'primary',
          loading,
          disabled: loading,
        },
      ]}
    >
      <View style={styles.content}>
        {iconName ? (
          <View style={[styles.iconContainer, { backgroundColor: destructive ? colors.dangerLight : colors.primaryLight }]}>
            <Ionicons name={iconName} size={24} color={destructive ? colors.danger : colors.primary} />
          </View>
        ) : null}
        {description ? <AppText style={[styles.description, { color: colors.text.secondary }]}>{description}</AppText> : null}
      </View>
    </AppModal>
  );
};

const styles = StyleSheet.create({
  content: { alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.xxl },
  iconContainer: {
    width: 48, height: 48, borderRadius: Radius.pill,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.xxl,
  },
  description: { textAlign: 'center' },
});
