import { formatDate, formatQty } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../AppText';
import { PressableOpacity as TouchableOpacity } from '../PressableOpacity';
import { EmptyState, StatusPill } from '../WorkspacePrimitives';
import { ListRow } from '../ListRow';
import { Spacing, Typography, LightColors, Semibold } from '../../constants/theme';
import type { DashboardSummary, ExpiryAlert } from '../../utils/api';
import { WorkspaceButton } from '../WorkspaceButton';
import { rowKey } from '../../utils/listKey';

const createDashboardWidgetStyles = (colors: typeof LightColors) => StyleSheet.create({
    sectionTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.lg },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  headerIcon: { marginRight: Spacing.sm },
  scrollList: { maxHeight: 240 },
  rowMeta: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  rowDanger: { ...Typography.body, color: colors.danger, ...Typography.bodyStrong },
  cardHeaderTap: { minHeight: 44, justifyContent: 'center' },
  errorBlock: { gap: Spacing.sm },
  errorText: { ...Typography.body, color: colors.text.secondary },
  emptyText: { color: colors.text.muted },
});

type LowStockProduct = NonNullable<DashboardSummary['lowStock']>[number];

export function LowStockAlerts({ products }: { products: LowStockProduct[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  
  return (
    <View style={styles.chartCard}>
      <View style={styles.cardHeader}>
        <Ionicons name="warning" size={18} color={colors.warning} style={styles.headerIcon} />
        <Text style={styles.sectionTitle}>Reorder level alerts</Text>
      </View>
      {products.length === 0 ? (
        <EmptyState icon="checkmark-circle-outline" title="Stock levels look good" message="No products are currently below their reorder level." />
      ) : (
        <ScrollView style={styles.scrollList} nestedScrollEnabled>
          {products.map((p, i) => (
            <ListRow
              key={rowKey(p, i)}
              last={i === products.length - 1}
              title={p.name}
              meta={`SKU: ${p.sku}`}
              trailing={(
                <>
                  <Text style={styles.rowDanger}>{formatQty(p.stockLevel)} pcs in stock</Text>
                  <Text style={styles.rowMeta}>Reorder at {formatQty(p.minReorder || 0)} pcs</Text>
                </>
              )}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function ExpiryAlerts({ alerts, total, loading, error, onRetry }: { alerts: ExpiryAlert[]; total?: number; loading: boolean; error?: string | null; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  const router = useRouter();

  if (loading) {
    return (
      <View style={styles.chartCard}>
        <View style={styles.cardHeader}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={styles.headerIcon} />
          <Text style={styles.sectionTitle}>Finished goods expiry alerts</Text>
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
          <Text style={styles.sectionTitle}>Finished goods expiry alerts</Text>
        </View>
      </TouchableOpacity>
      {error ? (
        <View style={styles.errorBlock}>
          <Text style={styles.errorText}>{error}</Text>
          <WorkspaceButton label="Retry" onPress={onRetry} variant="secondary" />
        </View>
      ) : alerts.length === 0 ? (
        <Text style={styles.emptyText}>No near-expiry or expired finished goods.</Text>
      ) : (
        <ScrollView style={styles.scrollList} nestedScrollEnabled>
          {alerts.map((a, i) => {
            const isExpired = a.status === 'expired';
            const expDate = formatDate(a.expiryDate);
            return (
              <ListRow
                key={a._id}
                last={i === alerts.length - 1}
                title={`${a.productType} ${a.size ? `(${a.size})` : ''}`.trim()}
                meta={`Batch: ${a.batchNo} • ${a.warehouseName}`}
                detail={`Exp: ${expDate} • ${a.qtyBoxes} boxes`}
                trailing={<StatusPill tone={isExpired ? 'danger' : 'warning'} label={isExpired ? 'Expired' : `${a.daysToExpiry}d left`} />}
              />
            );
          })}
          {total !== undefined && total > alerts.length ? (
            <Text style={styles.emptyText}>
              {`Newest ${alerts.length} of ${total} batches with a date inside the window.`}
            </Text>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

