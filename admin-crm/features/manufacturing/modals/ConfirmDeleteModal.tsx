import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React, { useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { AppModal } from '../../../components/AppModal';
import { LightColors, Radius, Spacing, withAlpha } from '../../../constants/theme';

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
  const styles = useStyles(createStyles);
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
            <Text style={styles.strongPrimary}>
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
                  <Ionicons name="trash" size={14} color={colors.onPrimary} style={styles.iconSpacing} />
                  <Text style={styles.onPrimaryStrong}>
                    Yes, Delete Material
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}
    >
      <View style={styles.bodyPadding}>
            {/* Raw Material Info Summary Card */}
            <View style={[styles.infoCard, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
              <Text style={styles.titleStrong}>
                 {rawMaterial.name}
              </Text>
              {rawMaterial.botanicalName ? (
                <Text style={styles.italicHint}>
                  {rawMaterial.botanicalName}
                </Text>
              ) : null}
              
              <View style={styles.inlineRowSpaced}>
                <Text style={styles.secondaryCaption}>
                  Category: <Text style={styles.primaryText}>{rawMaterial.category || 'Herb'}</Text>
                </Text>
                <Text style={styles.secondaryCaption}>
                  Stock Qty: <Text style={[styles.qty, isBlocked ? styles.qtyBlocked : styles.qtyOk]}>
                    {stock} {rawMaterial.unit || 'kg'}
                  </Text>
                </Text>
              </View>
            </View>

            {/* Error banner if delete API call fails */}
            {errorMessage ? (
              <View style={[styles.errorBanner, { backgroundColor: withAlpha(colors.danger, 0.082), borderColor: colors.danger }]}>
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={styles.dangerStrongFill}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* Safety Validation Rules */}
            {isBlocked ? (
              <View style={[styles.alertCard, { backgroundColor: withAlpha(colors.danger, 0.031), borderColor: withAlpha(colors.danger, 0.251) }]}>
                <View style={styles.warnRow}>
                  <Ionicons name="shield-half-outline" size={20} color={colors.danger} style={styles.topSpacing} />
                  <View style={styles.flexFill}>
                    <Text style={styles.dangerStrong}>
                      Stock Quantity &gt; 0 Blocked
                    </Text>
                    <Text style={styles.bodySpaced}>
                      This raw material currently has <Text style={styles.dangerStrongInline}>{stock} {rawMaterial.unit}</Text> in inventory.
                    </Text>
                    <Text style={styles.italicFootnote}>
                      Safety Rule: Materials with stock quantity greater than 0 cannot be deleted from the system list. Please adjust or issue remaining stock to 0 first.
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <View style={[styles.alertCard, { backgroundColor: withAlpha(colors.warning, 0.031), borderColor: withAlpha(colors.warning, 0.251) }]}>
                <View style={styles.warnRow}>
                  <Ionicons name="alert-circle-outline" size={20} color={colors.warning} style={styles.topSpacing} />
                  <View style={styles.flexFill}>
                    <Text style={styles.warningStrong}>
                      Are you sure you want to delete this ingredient?
                    </Text>
                    <Text style={styles.bodySpaced}>
                      Double Check: This will remove <Text style={styles.strongInline}>{rawMaterial.name}</Text> from your raw material master catalog.
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </View>

    </AppModal>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  infoCard: {
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    marginBottom: Spacing.md
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    marginBottom: Spacing.md
  },
  alertCard: {
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1
  },

  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.md },
  btnCancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1 },
  btnDelete: { minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.xs },
  strongPrimary: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  iconSpacing: { marginRight: Spacing.xs },
  onPrimaryStrong: { ...Typography.bodySm, fontWeight: '600', color: colors.onPrimary },
  bodyPadding: { padding: Spacing.lg },
  titleStrong: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  italicHint: { ...Typography.caption, fontStyle: 'italic', color: colors.text.secondary, marginTop: Spacing.xs },
  inlineRowSpaced: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: Spacing.sm },
  secondaryCaption: { ...Typography.caption, color: colors.text.secondary },
  primaryText: { color: colors.text.primary },
  dangerStrongFill: { ...Typography.bodySm, fontWeight: '600', color: colors.danger, flex: 1 },
  warnRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  topSpacing: { marginTop: Spacing.xs },
  flexFill: { flex: 1 },
  dangerStrong: { ...Typography.bodySm, fontWeight: '600', color: colors.danger },
  bodySpaced: { ...Typography.caption, color: colors.text.primary, marginTop: Spacing.xs },
  dangerStrongInline: { fontWeight: '600', color: colors.danger },
  italicFootnote: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.sm, fontStyle: 'italic' },
  warningStrong: { ...Typography.bodySm, fontWeight: '600', color: colors.warning },
  strongInline: { fontWeight: '600' },

  qty: { fontWeight: '600' },
  qtyBlocked: { color: colors.danger },
  qtyOk: { color: colors.success },
});
