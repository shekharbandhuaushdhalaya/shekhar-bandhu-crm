import { formatDate } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../AppText';
import { PressableOpacity as TouchableOpacity } from '../PressableOpacity';
import { EmptyState } from '../WorkspacePrimitives';
import { Spacing, Radius, Typography, LightColors } from '../../constants/theme';
import type { Product, ExpiryAlert } from '../../utils/api';

const createDashboardWidgetStyles = (colors: typeof LightColors) => StyleSheet.create({
  chartCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.md },
  activityItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
  activityDot: { width: 9, height: 9, borderRadius: Radius.sm, marginTop: Spacing.xs },
  activityText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  activityTime: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
});

export function LowStockAlerts({ products }: { products: Product[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  
  return (
    <View style={styles.chartCard}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md }}>
        <Ionicons name="warning" size={18} color={colors.warning} style={{ marginRight: Spacing.sm }} />
        <Text style={styles.sectionTitle}>Reorder Level Alerts</Text>
      </View>
      {products.length === 0 ? (
        <EmptyState icon="checkmark-circle-outline" title="Stock levels look good" message="No products are currently below their reorder level." />
      ) : (
        <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
          {products.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: i === products.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>SKU: {p.sku}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ ...Typography.bodySm, color: colors.danger, fontWeight: '600' }}>{p.stockLevel} in stock</Text>
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>Min required: {p.minReorder || 0}</Text>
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
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md }}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={{ marginRight: Spacing.sm }} />
          <Text style={styles.sectionTitle}>Finished Goods Expiry Alerts</Text>
        </View>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.chartCard}>
      <TouchableOpacity onPress={() => router.push('/inventories')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open finished goods inventory for expiry alerts" style={{ minHeight: 44, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md }}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={{ marginRight: Spacing.sm }} />
          <Text style={styles.sectionTitle}>Finished Goods Expiry Alerts</Text>
        </View>
      </TouchableOpacity>
      {error ? (
        <View style={{ gap: Spacing.sm }}>
          <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{error}</Text>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Retry loading finished goods expiry alerts" style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingVertical: 6 }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : alerts.length === 0 ? (
        <Text style={{ color: colors.text.muted }}>No near-expiry or expired finished goods.</Text>
      ) : (
        <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
          {alerts.map((a, i) => {
            const isExpired = a.status === 'expired';
            const expDate = formatDate(a.expiryDate);
            return (
              <View key={a._id} style={{ paddingVertical: Spacing.sm, borderBottomWidth: i === alerts.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{a.productType} {a.size ? `(${a.size})` : ''}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted }}>Batch: {a.batchNo} • {a.warehouseName}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted }}>Exp: {expDate} • {a.qtyBoxes} boxes</Text>
                  </View>
                  <View style={{ backgroundColor: isExpired ? colors.danger + '20' : colors.warning + '20', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.xs }}>
                    <Text style={{ ...Typography.caption, color: isExpired ? colors.danger : colors.warning }}>
                      {isExpired ? `EXPIRED` : `${a.daysToExpiry}d left`}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

