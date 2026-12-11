import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React, { useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../utils/themeContext';
import { AppModal } from '../../../components/AppModal';
import { Radius, Spacing } from '../../../constants/theme';

interface ConfirmDeleteModalProps {
  visible: boolean;
  rawMaterial: any | null;
  onClose: () => void;
  onConfirmDelete: (rawMaterial: any) => Promise<void>;
}

export default function ConfirmDeleteModal({
  visible,
  rawMaterial,
  onClose,
  onConfirmDelete
}: ConfirmDeleteModalProps) {
  const { colors } = useTheme();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!visible || !rawMaterial) return null;

  const stock = rawMaterial.stockLevel || 0;
  const isBlocked = stock > 0;

  const handleDelete = async () => {
    if (isBlocked) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await onConfirmDelete(rawMaterial);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to delete raw material');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={isBlocked ? 'Cannot Delete Ingredient' : 'Double Check Deletion'}
      size="sm"
      scrollable={false}
      dismissOnBackdrop={false}
      loading={submitting}
      footer={(
        <View style={styles.footer}>
          <TouchableOpacity
            onPress={onClose}
            disabled={submitting}
            style={[styles.btnCancel, { borderColor: colors.border, backgroundColor: colors.bg.secondary }]}
          >
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
              {isBlocked ? 'Close' : 'Cancel'}
            </Text>
          </TouchableOpacity>
          {!isBlocked && (
            <TouchableOpacity
              onPress={handleDelete}
              disabled={submitting}
              style={[styles.btnDelete, { backgroundColor: colors.danger }]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <>
                  <Ionicons name="trash" size={14} color={colors.onPrimary} style={{ marginRight: Spacing.xs }} />
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.onPrimary }}>
                    Yes, Delete Material
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}
    >
      <View style={{ padding: Spacing.md }}>
            {/* Raw Material Info Summary Card */}
            <View style={[styles.infoCard, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
              <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
                 {rawMaterial.name}
              </Text>
              {rawMaterial.botanicalName ? (
                <Text style={{ ...Typography.caption, fontStyle: 'italic', color: colors.text.secondary, marginTop: Spacing.xxs }}>
                  {rawMaterial.botanicalName}
                </Text>
              ) : null}
              
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact, marginTop: Spacing.sm }}>
                <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                  Category: <Text style={{ color: colors.text.primary }}>{rawMaterial.category || 'Herb'}</Text>
                </Text>
                <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                  Stock Qty: <Text style={{ fontWeight: '600', color: isBlocked ? colors.danger : colors.success }}>
                    {stock} {rawMaterial.unit || 'kg'}
                  </Text>
                </Text>
              </View>
            </View>

            {/* Error banner if delete API call fails */}
            {errorMessage ? (
              <View style={[styles.errorBanner, { backgroundColor: colors.danger + '15', borderColor: colors.danger }]}>
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.danger, flex: 1 }}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* Safety Validation Rules */}
            {isBlocked ? (
              <View style={[styles.alertCard, { backgroundColor: colors.danger + '08', borderColor: colors.danger + '40' }]}>
                <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' }}>
                  <Ionicons name="shield-half-outline" size={20} color={colors.danger} style={{ marginTop: Spacing.xxs }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.danger }}>
                      Stock Quantity &gt; 0 Blocked
                    </Text>
                    <Text style={{ ...Typography.caption, color: colors.text.primary, marginTop: Spacing.xs }}>
                      This raw material currently has <Text style={{ fontWeight: '600', color: colors.danger }}>{stock} {rawMaterial.unit}</Text> in inventory.
                    </Text>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.tight, fontStyle: 'italic' }}>
                      Safety Rule: Materials with stock quantity greater than 0 cannot be deleted from the system list. Please adjust or issue remaining stock to 0 first.
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <View style={[styles.alertCard, { backgroundColor: colors.warning + '08', borderColor: colors.warning + '40' }]}>
                <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' }}>
                  <Ionicons name="alert-circle-outline" size={20} color={colors.warning} style={{ marginTop: Spacing.xxs }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.warning }}>
                      Are you sure you want to delete this ingredient?
                    </Text>
                    <Text style={{ ...Typography.caption, color: colors.text.primary, marginTop: Spacing.xs }}>
                      Double Check: This will remove <Text style={{ fontWeight: '600' }}>{rawMaterial.name}</Text> from your raw material master catalog.
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </View>

    </AppModal>
  );
}

const styles = StyleSheet.create({
  infoCard: {
    padding: Spacing.compact,
    borderRadius: Radius.sm,
    borderWidth: 1,
    marginBottom: Spacing.compact
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.tight,
    padding: Spacing.snug,
    borderRadius: Radius.sm,
    borderWidth: 1,
    marginBottom: Spacing.compact
  },
  alertCard: {
    padding: Spacing.compact,
    borderRadius: Radius.sm,
    borderWidth: 1
  },

  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.snug },
  btnCancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1 },
  btnDelete: { minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xs },
});
