import { formatDate } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../AppText';
import { PressableOpacity as TouchableOpacity } from '../PressableOpacity';
import { EmptyState } from '../WorkspacePrimitives';
import { Spacing, Radius, Typography, LightColors, withAlpha } from '../../constants/theme';
import type { Product, ExpiryAlert } from '../../utils/api';

const createDashboardWidgetStyles = (colors: typeof LightColors) => StyleSheet.create({
  chartCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.lg },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.lg },
  activityItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
  activityDot: { width: 9, height: 9, borderRadius: Radius.sm, marginTop: Spacing.xs },
  activityText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  activityTime: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  headerIcon: { marginRight: Spacing.sm },
  scrollList: { maxHeight: 240 },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.md },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowText: { flex: 1, paddingRight: Spacing.sm },
  rowTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  rowMeta: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  rowTrailing: { alignItems: 'flex-end' },
  rowDanger: { ...Typography.bodySm, color: colors.danger, fontWeight: '600' },
  cardHeaderTap: { minHeight: 44, justifyContent: 'center' },
  errorBlock: { gap: Spacing.sm },
  errorText: { ...Typography.bodySm, color: colors.text.secondary },
  retryButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.sm },
  retryText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  emptyText: { color: colors.text.muted },
  statusPill: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.xs },
});

export function LowStockAlerts({ products }: { products: Product[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  
  return (
    <View style={styles.chartCard}>
      <View style={styles.cardHeader}>
        <Ionicons name="warning" size={18} color={colors.warning} style={styles.headerIcon} />
        <Text style={styles.sectionTitle}>Reorder Level Alerts</Text>
      </View>
      {products.length === 0 ? (
        <EmptyState icon="checkmark-circle-outline" title="Stock levels look good" message="No products are currently below their reorder level." />
      ) : (
        <ScrollView style={styles.scrollList} nestedScrollEnabled>
          {products.map((p, i) => (
            <View key={i} style={[styles.listRow, i === products.length - 1 ? null : styles.rowDivider]}>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.rowMeta}>SKU: {p.sku}</Text>
              </View>
              <View style={styles.rowTrailing}>
                <Text style={styles.rowDanger}>{p.stockLevel} in stock</Text>
                <Text style={styles.rowMeta}>Min required: {p.minReorder || 0}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function ExpiryAlerts({ alerts, loading, error, onRetry }: { alerts: ExpiryAlert[]; loading: boolean; error?: string | null; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  const router = useRouter();

  if (loading) {
    return (
      <View style={styles.chartCard}>
        <View style={styles.cardHeader}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={styles.headerIcon} />
          <Text style={styles.sectionTitle}>Finished Goods Expiry Alerts</Text>
        </View>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.chartCard}>
      <TouchableOpacity onPress={() => router.push('/inventories')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open finished goods inventory for expiry alerts" style={styles.cardHeaderTap}>
        <View style={styles.cardHeader}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={styles.headerIcon} />
          <Text style={styles.sectionTitle}>Finished Goods Expiry Alerts</Text>
        </View>
      </TouchableOpacity>
      {error ? (
        <View style={styles.errorBlock}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Retry loading finished goods expiry alerts" style={styles.retryButton}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : alerts.length === 0 ? (
        <Text style={styles.emptyText}>No near-expiry or expired finished goods.</Text>
      ) : (
        <ScrollView style={styles.scrollList} nestedScrollEnabled>
          {alerts.map((a, i) => {
            const isExpired = a.status === 'expired';
            const expDate = formatDate(a.expiryDate);
            return (
              <View key={a._id} style={[styles.listRow, i === alerts.length - 1 ? null : styles.rowDivider]}>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{a.productType} {a.size ? `(${a.size})` : ''}</Text>
                  <Text style={styles.rowMeta}>Batch: {a.batchNo} • {a.warehouseName}</Text>
                  <Text style={styles.rowMeta}>Exp: {expDate} • {a.qtyBoxes} boxes</Text>
                </View>
                <View style={[styles.statusPill, { backgroundColor: isExpired ? withAlpha(colors.danger, 0.125) : withAlpha(colors.warning, 0.125) }]}>
                  <Text style={{ ...Typography.caption, color: isExpired ? colors.danger : colors.warning }}>
                    {isExpired ? 'EXPIRED' : `${a.daysToExpiry}d left`}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

