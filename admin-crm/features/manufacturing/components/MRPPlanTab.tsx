import { formatDate, formatNumber } from '../../../utils/format';
import { WorkspaceLoading, StatusPill } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import React, { useState } from 'react';
import { View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../utils/themeContext';
import { LightColors, Spacing, Radius, Typography } from '../../../constants/theme';
import { MrpResponse, MrpSuggestion } from '../../../utils/api/types';

interface MRPPlanTabProps {
  mrpData: MrpResponse | null;
  loading: boolean;
  creatingPlan: boolean;
  isDesktop: boolean;
  onRefresh: () => void;
  onCreateProductionPlans: (productIds?: string[]) => void;
}

export default function MRPPlanTab({
  mrpData,
  loading,
  creatingPlan,
  isDesktop,
  onRefresh,
  onCreateProductionPlans
}: MRPPlanTabProps) {
  const { colors } = useTheme();
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  const toggleExpand = (rmId: string) => {
    setExpandedItems(prev => ({ ...prev, [rmId]: !prev[rmId] }));
  };

  const suggestions = mrpData?.suggestions || [];
  const generatedAt = mrpData?.generatedAt ? formatDate(mrpData.generatedAt, 'dateTime') : 'N/A';

  const totalItemsNeedingPurchase = suggestions.filter(s => s.suggestedPurchaseQty > 0).length;
  const totalProductionDrivenItems = suggestions.filter(s => s.requiredForProduction > 0).length;
  const totalSafetyStockItems = suggestions.filter(s => s.minReorderThreshold > s.currentAvailableStock).length;

  return (
    <View style={{ gap: Spacing.lg }}>
      {/* Header Banner */}
      <View style={[styles.card, { backgroundColor: colors.bg.card, borderColor: colors.border }]}>
        <View style={{ flexDirection: isDesktop ? 'row' : 'column', justifyContent: 'space-between', alignItems: isDesktop ? 'center' : 'flex-start', gap: Spacing.compact }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact }}>
            <View style={[styles.iconBadge, { backgroundColor: colors.primary + '18' }]}>
              <Ionicons name="cart-outline" size={24} color={colors.primary} />
            </View>
            <View>
              <Text style={[styles.title, { color: colors.text.primary }]}>Material Requirements Plan (MRP)</Text>
              <Text style={[styles.subtitle, { color: colors.text.muted }]}>
                Derived from projected 3-month sales demand & standard BOM formulation ratios • Generated: {generatedAt}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: Spacing.snug, alignSelf: isDesktop ? 'auto' : 'stretch' }}>
            <TouchableOpacity
              style={[styles.btnOutline, { borderColor: colors.primary }]}
              onPress={onRefresh}
              disabled={loading}
            >
              <Ionicons name="refresh-outline" size={15} color={colors.primary} />
              <Text style={[styles.btnOutlineText, { color: colors.primary }]}>Refresh</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btnPrimary, { backgroundColor: colors.primary, opacity: creatingPlan ? 0.7 : 1 }]}
              onPress={() => onCreateProductionPlans()}
              disabled={creatingPlan || loading}
            >
              {creatingPlan ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <>
                  <Ionicons name="hammer-outline" size={15} color={colors.onPrimary} />
                  <Text style={styles.btnPrimaryText}>Create All Draft Plans</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Metric Cards */}
      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact }}>
        <View style={[styles.metricCard, { flex: 1, backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <Text style={[styles.metricLabel, { color: colors.text.muted }]}>Items Needing Reorder</Text>
          <Text style={[styles.metricValue, { color: colors.primary }]}>{totalItemsNeedingPurchase}</Text>
          <Text style={[styles.metricSub, { color: colors.text.secondary }]}>Suggested purchase quantity &gt; 0</Text>
        </View>

        <View style={[styles.metricCard, { flex: 1, backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <Text style={[styles.metricLabel, { color: colors.text.muted }]}>Production-Driven Demand</Text>
          <Text style={[styles.metricValue, { color: colors.warning }]}>{totalProductionDrivenItems}</Text>
          <Text style={[styles.metricSub, { color: colors.text.secondary }]}>Driven by sales forecast shortfalls</Text>
        </View>

        <View style={[styles.metricCard, { flex: 1, backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <Text style={[styles.metricLabel, { color: colors.text.muted }]}>Safety Stock Shortfalls</Text>
          <Text style={[styles.metricValue, { color: colors.danger }]}>{totalSafetyStockItems}</Text>
          <Text style={[styles.metricSub, { color: colors.text.secondary }]}>Current stock &lt; Standing min reorder</Text>
        </View>
      </View>

      {/* Main Content Table */}
      {loading ? (
        <View style={[styles.card, { padding: Spacing.xl, alignItems: 'center', backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <WorkspaceLoading />
          <Text style={{ ...Typography.bodySm, marginTop: Spacing.compact, color: colors.text.secondary }}>Calculating Material Requirements Plan...</Text>
        </View>
      ) : suggestions.length === 0 ? (
        <View style={[styles.card, { padding: Spacing.xl, alignItems: 'center', backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <Ionicons name="checkmark-circle-outline" size={48} color={colors.success} />
          <Text style={{ ...Typography.h3, marginTop: Spacing.compact, fontWeight: '600', color: colors.text.primary }}>Raw Material Stock Sufficient</Text>
          <Text style={{ ...Typography.bodySm, marginTop: Spacing.xs, color: colors.text.muted, textAlign: 'center' }}>
            No raw material purchase recommendations found. All current stocks satisfy projected production demand and safety stock thresholds.
          </Text>
        </View>
      ) : (
        <View style={[styles.card, { padding: 0, overflow: 'hidden', backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ width: '100%' }} contentContainerStyle={{ minWidth: '100%' }}>
            <View style={{ minWidth: 960, flex: 1 }}>
              {/* Table Header */}
              <View style={[styles.tableHeader, { backgroundColor: colors.bg.primary, borderBottomColor: colors.border }]}>
                <Text style={[styles.th, { flex: 2.5, paddingRight: Spacing.sm }]}>Raw material</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Prod need</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Avail stock</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Safety stock</Text>
                <Text style={[styles.th, { flex: 1.8, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Suggested purchase</Text>
                <Text style={[styles.th, { flex: 1.5, paddingLeft: Spacing.comfortable, paddingRight: Spacing.sm }]}>Preferred vendor</Text>
                <Text style={[styles.th, { flex: 2.3, textAlign: 'center' }]}>Actions</Text>
              </View>

              {/* Table Rows */}
              {suggestions.map((item: MrpSuggestion, idx: number) => {
                const isExpanded = !!expandedItems[item.rawMaterialId];
                const productIds = item.drivenByProducts.map(p => p.productId);

                return (
                  <View key={item.rawMaterialId} style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
                    <View style={[styles.tableRow, idx % 2 === 1 && { backgroundColor: colors.bg.primary + '40' }]}>
                      {/* Raw Material Name & Details */}
                      <View style={{ flex: 2.5, paddingRight: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{item.rawMaterialName}</Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>
                          Unit: {item.unit} • Category: {item.category || 'General'}
                        </Text>
                      </View>

                      {/* Required for Production */}
                      <View style={{ flex: 1.3, alignItems: 'flex-end', paddingHorizontal: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.warning }}>
                          {item.requiredForProduction.toFixed(2)} {item.unit}
                        </Text>
                      </View>

                      {/* Current Available Stock */}
                      <View style={{ flex: 1.3, alignItems: 'flex-end', paddingHorizontal: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: item.currentAvailableStock > 0 ? colors.text.primary : colors.danger }}>
                          {item.currentAvailableStock.toFixed(2)} {item.unit}
                        </Text>
                      </View>

                      {/* Min Reorder Threshold */}
                      <View style={{ flex: 1.3, alignItems: 'flex-end', paddingHorizontal: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>
                          {item.minReorderThreshold.toFixed(2)} {item.unit}
                        </Text>
                      </View>

                      {/* Suggested Purchase Qty */}
                      <View style={{ flex: 1.8, alignItems: 'flex-end', paddingHorizontal: Spacing.sm }}>
                        <StatusPill  label={<>
                            {item.suggestedPurchaseQty.toFixed(2)} {item.unit}
                          </>} textStyle={{ ...Typography.bodySm, fontWeight: '600', color: item.suggestedPurchaseQty > 0 ? colors.success : colors.text.muted }} />
                      </View>

                      {/* Preferred Vendor */}
                      <View style={{ flex: 1.5, paddingLeft: Spacing.comfortable, paddingRight: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }}>
                          {item.preferredVendor.vendorName || 'Not Assigned'}
                        </Text>
                      </View>

                      {/* Actions */}
                      <View style={{ flex: 2.3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.tight }}>
                        {item.drivenByProducts.length > 0 && (
                          <TouchableOpacity
                            style={[styles.btnAction, { borderColor: colors.primary }]}
                            onPress={() => toggleExpand(item.rawMaterialId)}
                          >
                            <Text style={{ ...Typography.caption, color: colors.primary, fontWeight: '600' }}>
                              {isExpanded ? 'Hide Products' : `Products (${item.drivenByProducts.length})`}
                            </Text>
                            <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={12} color={colors.primary} />
                          </TouchableOpacity>
                        )}

                        {productIds.length > 0 && (
                          <TouchableOpacity
                            style={[styles.btnActionPrimary, { backgroundColor: colors.primary }]}
                            onPress={() => onCreateProductionPlans(productIds)}
                            disabled={creatingPlan}
                          >
                            <Text style={{ ...Typography.caption, color: colors.onPrimary, fontWeight: '600' }}>Plan Production</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    {/* Expandable Accordion: Driven-By Products */}
                    {isExpanded && item.drivenByProducts.length > 0 && (
                      <View style={[styles.expandPanel, { backgroundColor: colors.bg.primary + '80', borderColor: colors.border }]}>
                        <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.tight }}>
                          PRODUCTS DRIVING THIS RAW MATERIAL SHORTFALL:
                        </Text>

                        {item.drivenByProducts.map((p, pIdx) => (
                          <View key={pIdx} style={styles.drivenRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                              <Ionicons name="cube-outline" size={14} color={colors.primary} />
                              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{p.productName}</Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: Spacing.md }}>
                              <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                                Shortfall: <Text style={{ fontWeight: '600', color: colors.warning }}>{p.shortfallUnits} units</Text>
                              </Text>
                              <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                                Material Needed: <Text style={{ fontWeight: '600', color: colors.primary }}>{p.requiredQtyForProduct} {item.unit}</Text>
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...Typography.h2, fontWeight: '600' },
  subtitle: { ...Typography.bodySm, marginTop: Spacing.xxs },
  btnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: Spacing.tight,
    paddingHorizontal: Spacing.airy,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  btnOutlineText: { ...Typography.bodySm, fontWeight: '600' },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: Spacing.tight,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
  },
  btnPrimaryText: { ...Typography.bodySm, fontWeight: '600', color: LightColors.onPrimary },
  metricCard: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  metricLabel: { ...Typography.bodySm, fontWeight: '600' },
  metricValue: { ...Typography.h1, fontWeight: '600', marginVertical: Spacing.xs },
  metricSub: { ...Typography.caption },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: Spacing.snug,
    paddingHorizontal: Spacing.airy,
    borderBottomWidth: 1,
  },
  th: { ...Typography.caption, color: LightColors.text.muted },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.compact,
    paddingHorizontal: Spacing.airy,
  },
  badge: {
    paddingHorizontal: Spacing.snug,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
  },
  btnAction: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  btnActionPrimary: {
    paddingHorizontal: Spacing.snug,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  expandPanel: {
    padding: Spacing.md,
    marginHorizontal: Spacing.airy,
    marginBottom: Spacing.snug,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  drivenRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  }
});
