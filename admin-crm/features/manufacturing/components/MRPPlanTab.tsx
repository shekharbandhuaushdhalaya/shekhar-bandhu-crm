import { formatDate, formatNumber } from '../../../utils/format';
import { WorkspaceLoading, StatusPill } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import React, { useState } from 'react';
import { View, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { Spacing, Typography, withAlpha } from '../../../constants/theme';
import { MrpResponse, MrpSuggestion } from '../../../utils/api/types';
import { createMrpPlanStyles } from './mrpPlanStyles';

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
  const styles = useStyles(createMrpPlanStyles);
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
    <View style={styles.screenStack}>
      {/* Header Banner */}
      <View style={[styles.card, { backgroundColor: colors.bg.card, borderColor: colors.border }]}>
        <View style={{ flexDirection: isDesktop ? 'row' : 'column', justifyContent: 'space-between', alignItems: isDesktop ? 'center' : 'flex-start', gap: Spacing.md }}>
          <View style={styles.headerTitleRow}>
            <View style={[styles.iconBadge, { backgroundColor: withAlpha(colors.primary, 0.094) }]}>
              <Ionicons name="cart-outline" size={24} color={colors.primary} />
            </View>
            <View>
              <Text style={[styles.title, { color: colors.text.primary }]}>Material Requirements Plan (MRP)</Text>
              <Text style={[styles.subtitle, { color: colors.text.muted }]}>
                Derived from projected 3-month sales demand & standard BOM formulation ratios • Generated: {generatedAt}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: Spacing.md, alignSelf: isDesktop ? 'auto' : 'stretch' }}>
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
      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.md }}>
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
        <View style={[styles.card, { padding: Spacing.xxxl, alignItems: 'center', backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <WorkspaceLoading />
          <Text style={styles.mutedIntro}>Calculating Material Requirements Plan...</Text>
        </View>
      ) : suggestions.length === 0 ? (
        <View style={[styles.card, { padding: Spacing.xxxl, alignItems: 'center', backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <Ionicons name="checkmark-circle-outline" size={48} color={colors.success} />
          <Text style={styles.emptyTitle}>Raw Material Stock Sufficient</Text>
          <Text style={styles.emptyHint}>
            No raw material purchase recommendations found. All current stocks satisfy projected production demand and safety stock thresholds.
          </Text>
        </View>
      ) : (
        <View style={[styles.card, { padding: 0, overflow: 'hidden', backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.fullWidth} contentContainerStyle={{ minWidth: '100%' }}>
            <View style={styles.tableMinWidth}>
              {/* Table Header */}
              <View style={[styles.tableHeader, { backgroundColor: colors.bg.primary, borderBottomColor: colors.border }]}>
                <Text style={[styles.th, { flex: 2.5, paddingRight: Spacing.sm }]}>Raw material</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Prod need</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Avail stock</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Safety stock</Text>
                <Text style={[styles.th, { flex: 1.8, textAlign: 'right', paddingHorizontal: Spacing.sm }]}>Suggested purchase</Text>
                <Text style={[styles.th, { flex: 1.5, paddingLeft: Spacing.xl, paddingRight: Spacing.sm }]}>Preferred vendor</Text>
                <Text style={[styles.th, { flex: 2.3, textAlign: 'center' }]}>Actions</Text>
              </View>

              {/* Table Rows */}
              {suggestions.map((item: MrpSuggestion, idx: number) => {
                const isExpanded = !!expandedItems[item.rawMaterialId];
                const productIds = item.drivenByProducts.map(p => p.productId);

                return (
                  <View key={item.rawMaterialId} style={styles.divider}>
                    <View style={[styles.tableRow, idx % 2 === 1 && { backgroundColor: withAlpha(colors.bg.primary, 0.251) }]}>
                      {/* Raw Material Name & Details */}
                      <View style={styles.colWide}>
                        <Text style={styles.bodyStrongText}>{item.rawMaterialName}</Text>
                        <Text style={styles.mutedCaptionSpaced}>
                          Unit: {item.unit} • Category: {item.category || 'General'}
                        </Text>
                      </View>

                      {/* Required for Production */}
                      <View style={styles.colNarrowRight}>
                        <Text style={styles.warningStrong}>
                          {formatNumber(item.requiredForProduction, { minDecimals: 2, maxDecimals: 2 })} {item.unit}
                        </Text>
                      </View>

                      {/* Current Available Stock */}
                      <View style={styles.colNarrowRight}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: item.currentAvailableStock > 0 ? colors.text.primary : colors.danger }}>
                          {formatNumber(item.currentAvailableStock, { minDecimals: 2, maxDecimals: 2 })} {item.unit}
                        </Text>
                      </View>

                      {/* Min Reorder Threshold */}
                      <View style={styles.colNarrowRight}>
                        <Text style={styles.secondaryText}>
                          {formatNumber(item.minReorderThreshold, { minDecimals: 2, maxDecimals: 2 })} {item.unit}
                        </Text>
                      </View>

                      {/* Suggested Purchase Qty */}
                      <View style={styles.colMediumRight}>
                        <StatusPill  label={<>
                            {formatNumber(item.suggestedPurchaseQty, { minDecimals: 2, maxDecimals: 2 })} {item.unit}
                          </>} textStyle={{ ...Typography.bodySm, fontWeight: '600', color: item.suggestedPurchaseQty > 0 ? colors.success : colors.text.muted }} />
                      </View>

                      {/* Preferred Vendor */}
                      <View style={styles.colMedium}>
                        <Text style={styles.primaryMediumText}>
                          {item.preferredVendor.vendorName || 'Not Assigned'}
                        </Text>
                      </View>

                      {/* Actions */}
                      <View style={styles.colActionCenter}>
                        {item.drivenByProducts.length > 0 && (
                          <TouchableOpacity
                            style={[styles.btnAction, { borderColor: colors.primary }]}
                            onPress={() => toggleExpand(item.rawMaterialId)}
                          >
                            <Text style={styles.primaryCaptionStrong}>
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
                            <Text style={styles.onPrimaryCaptionStrong}>Plan Production</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    {/* Expandable Accordion: Driven-By Products */}
                    {isExpanded && item.drivenByProducts.length > 0 && (
                      <View style={[styles.expandPanel, { backgroundColor: withAlpha(colors.bg.primary, 0.502), borderColor: colors.border }]}>
                        <Text style={styles.secondaryCaptionSpaced}>
                          PRODUCTS DRIVING THIS RAW MATERIAL SHORTFALL:
                        </Text>

                        {item.drivenByProducts.map((p, pIdx) => (
                          <View key={pIdx} style={styles.drivenRow}>
                            <View style={styles.inlineRow}>
                              <Ionicons name="cube-outline" size={14} color={colors.primary} />
                              <Text style={styles.bodyStrongText}>{p.productName}</Text>
                            </View>
                            <View style={styles.actionRow}>
                              <Text style={styles.secondaryCaption}>
                                Shortfall: <Text style={styles.warningInline}>{p.shortfallUnits} units</Text>
                              </Text>
                              <Text style={styles.secondaryCaption}>
                                Material Needed: <Text style={styles.primaryInline}>{p.requiredQtyForProduct} {item.unit}</Text>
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
