import { formatDate, formatNumber } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { View, useWindowDimensions, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import { DashboardDateRange } from '../../utils/dashboardDateRanges';
import { MetricTile, Panel, EmptyState, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { createStyles } from './dashboardStyles';

export default function FullManufacturingAnalyticsTab({ mfgAnalytics, error, onRetry, dateRange, onDateRangeChange, snapshotDate, onSnapshotDateChange }: { mfgAnalytics: any; error?: string | null; onRetry?: () => void; dateRange: DashboardDateRange; onDateRangeChange: (range: DashboardDateRange) => void; snapshotDate: string | null; onSnapshotDateChange: (date: string | null) => void }) {
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const manufacturingPeriodLabel = dateRange === 'thisMonth' ? 'This Month' : dateRange === 'lastMonth' ? 'Last Month' : 'This Quarter';

  if (!mfgAnalytics) {
    return (
      <View style={{ padding: Spacing.loose, alignItems: 'center', gap: Spacing.snug }}>
        {error ? (
          <>
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' }}>{error}</Text>
            <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={{ padding: Spacing.sm }}>
              <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <WorkspaceLoading />
            <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.compact }}>Loading Manufacturing Analytics...</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: Spacing.md }}>
      {error ? (
        <Panel title="Manufacturing analytics may be out of date" subtitle={error}>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.compact }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.primary }}>
         Manufacturing Facility Financial & Asset Valuation
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm }}>
        <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '600' }}>Batch start window:</Text>
        {([
          { id: 'thisMonth', label: 'This Month' },
          { id: 'lastMonth', label: 'Last Month' },
          { id: 'thisQuarter', label: 'This Quarter' },
        ] as { id: DashboardDateRange; label: string }[]).map((option) => (
          <Pressable
            key={option.id}
            onPress={() => onDateRangeChange(option.id)}
            accessibilityRole="button"
            accessibilityLabel={`${option.label} manufacturing batch start window`}
            accessibilityState={{ selected: dateRange === option.id }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.compact, borderRadius: Radius.sm, backgroundColor: dateRange === option.id ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: dateRange === option.id ? colors.primary : colors.border }}
          >
            <Text style={{ ...Typography.caption, color: dateRange === option.id ? colors.onPrimary : colors.text.secondary, fontWeight: '600' }}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
      <Panel title="Stock valuation history" subtitle="Choose a recorded daily snapshot. Historical values exist only for days when manufacturing analytics captured a snapshot; no historical stock is backfilled.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Show current stock valuation" accessibilityState={{ selected: snapshotDate === null }} onPress={() => onSnapshotDateChange(null)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.compact, borderRadius: Radius.sm, backgroundColor: snapshotDate === null ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: snapshotDate === null ? colors.primary : colors.border }}>
            <Text style={{ ...Typography.caption, color: snapshotDate === null ? colors.onPrimary : colors.text.secondary, fontWeight: '600' }}>Current</Text>
          </Pressable>
          {(mfgAnalytics?.stockSnapshots || []).map((snapshot: any) => (
            <Pressable key={snapshot.dateString} accessibilityRole="button" accessibilityLabel={"Show stock valuation snapshot for " + snapshot.dateString} accessibilityState={{ selected: snapshotDate === snapshot.dateString }} onPress={() => onSnapshotDateChange(snapshot.dateString)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.compact, borderRadius: Radius.sm, backgroundColor: snapshotDate === snapshot.dateString ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: snapshotDate === snapshot.dateString ? colors.primary : colors.border }}>
              <Text style={{ ...Typography.caption, color: snapshotDate === snapshot.dateString ? colors.onPrimary : colors.text.secondary, fontWeight: '600' }}>{snapshot.dateString}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm }}>Valuation date: {mfgAnalytics?.stockSnapshotDate || 'Current live stock'}. Batch counts, yield and waste continue to use the selected batch-start window above.</Text>
      </Panel>

      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.md }}>
        {/* Raw Materials Valuation */}
        <View style={[styles.chartCard, { flex: 1, padding: Spacing.md, marginBottom: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact }}>
            <View style={{ width: 44, height: 44, borderRadius: Radius.xl, backgroundColor: colors.success + '15', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="leaf-outline" size={20} color={colors.success} />
            </View>
            <View>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '600' }}>Raw Stock Valuation</Text>
              <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xs }}>
                {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber((mfgAnalytics?.netRawMaterialValue || 0), { minDecimals: 2 })}`}
              </Text>
            </View>
          </View>
        </View>

        {/* Finished Goods Valuation */}
        <View style={[styles.chartCard, { flex: 1, padding: Spacing.md, marginBottom: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact }}>
            <View style={{ width: 44, height: 44, borderRadius: Radius.xl, backgroundColor: colors.primary + '15', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="cube-outline" size={20} color={colors.primary} />
            </View>
            <View>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '600' }}>Finished Goods Value</Text>
              <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xs }}>
                {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber((mfgAnalytics?.netFinishedGoodsValue || 0), { minDecimals: 2 })}`}
              </Text>
            </View>
          </View>
        </View>

        {/* Facility Total Value */}
        <View style={[styles.chartCard, { flex: 1, padding: Spacing.md, backgroundColor: colors.primary + '05', marginBottom: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact }}>
            <View style={{ width: 44, height: 44, borderRadius: Radius.xl, backgroundColor: colors.primary + '25', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="wallet-outline" size={20} color={colors.primary} />
            </View>
            <View>
              <Text style={{ ...Typography.caption, color: colors.primary, fontWeight: '600' }}>Total Facility Assets</Text>
              <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.primary, marginTop: Spacing.xs }}>
                {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber(((mfgAnalytics?.netRawMaterialValue || 0) + (mfgAnalytics?.netFinishedGoodsValue || 0)), { minDecimals: 2 })}`}
              </Text>
            </View>
          </View>
        </View>
      </View>

      <Panel title="Batch activity" subtitle={`Batches started during ${manufacturingPeriodLabel}; status and yield metrics use this same cohort.`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
          <MetricTile label="Total batches" value={String(mfgAnalytics?.batchesCount?.total || 0)} helper="Started in selected window" icon="layers-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Completed" value={String(mfgAnalytics?.batchesCount?.completed || 0)} helper="Completed batches" icon="checkmark-circle-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="In progress" value={String(mfgAnalytics?.batchesCount?.inProgress || 0)} helper="Currently in progress" icon="time-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="QC hold" value={String(mfgAnalytics?.batchesCount?.qcHold || 0)} helper="Awaiting QC clearance" icon="alert-circle-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Rejected" value={String(mfgAnalytics?.batchesCount?.rejected || 0)} helper="Rejected batches" icon="close-circle-outline" tone="danger" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Total yield" value={String(mfgAnalytics?.yieldStats?.totalYield || 0)} helper="Completed cohort output" icon="trending-up-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Recorded waste" value={String(mfgAnalytics?.yieldStats?.totalWaste || 0)} helper="Waste recorded in cohort" icon="trash-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
        </View>
      </Panel>

      <Panel title="Production material reconciliation" subtitle="Compares the pinned batch formula with independently verified dispensing, recorded consumption and wastage evidence for the selected batch-start window.">
        {mfgAnalytics?.materialConsumptionReconciliation?.error ? (
          <Text accessibilityRole="alert" style={{ ...Typography.bodySm, color: colors.danger }}>{mfgAnalytics.materialConsumptionReconciliation.error}</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
              <MetricTile label="Batches checked" value={String(mfgAnalytics?.materialConsumptionReconciliation?.checkedBatches || 0)} icon="clipboard-outline" tone="info" />
              <MetricTile label="Reconciled" value={String(mfgAnalytics?.materialConsumptionReconciliation?.reconciledBatches || 0)} icon="checkmark-circle-outline" tone="success" />
              <MetricTile label="Discrepant batches" value={String(mfgAnalytics?.materialConsumptionReconciliation?.discrepancyBatches || 0)} icon="alert-circle-outline" tone={mfgAnalytics?.materialConsumptionReconciliation?.discrepancyBatches ? 'warning' : 'success'} />
            </View>
            {mfgAnalytics?.materialConsumptionReconciliation?.truncated ? (
              <Text style={{ ...Typography.caption, color: colors.warning, marginTop: Spacing.sm }}>The report reached its 500-batch limit. Narrow the selected period to verify the full cohort.</Text>
            ) : null}
            {mfgAnalytics?.materialConsumptionReconciliation?.discrepancies?.length ? (
              <View style={{ marginTop: Spacing.snug, gap: Spacing.tight }}>
                {mfgAnalytics.materialConsumptionReconciliation.discrepancies.slice(0, 10).map((item: any) => (
                  <TouchableOpacity key={item.batchNo} onPress={() => router.push('/manufacturing')} accessibilityRole="button" accessibilityLabel={"Open batch " + item.batchNo + " to review " + item.issueCount + " material reconciliation issues"} style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: Spacing.tight }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{item.batchNo}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted }}>{item.issueCodes.join(' · ')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.sm }}>No material genealogy discrepancies were detected in the checked batch cohort.</Text>
            )}
          </>
        )}
      </Panel>

      <Panel title="Quality control status" subtitle={`Current QC status of batches started in ${manufacturingPeriodLabel.toLowerCase()}.`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
          <MetricTile label="Pending" value={String(mfgAnalytics?.qcSummary?.pending || 0)} helper="Awaiting QC testing" icon="time-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="QA review" value={String(mfgAnalytics?.qcSummary?.pendingQaReview || 0)} helper="Awaiting QA review" icon="eye-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Approved" value={String(mfgAnalytics?.qcSummary?.approved || 0)} helper="QC approved" icon="checkmark-circle-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Rejected" value={String(mfgAnalytics?.qcSummary?.rejected || 0)} helper="QC rejected" icon="close-circle-outline" tone="danger" onPress={() => router.push('/manufacturing')} />
        </View>
      </Panel>

      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.md }}>
        <View style={{ flex: 1 }}>
          <Panel title="Product production summary" subtitle="Top products by batch count in the selected batch-start window.">
            {Array.isArray(mfgAnalytics?.productSummary) && mfgAnalytics.productSummary.length ? (
              <View style={{ gap: Spacing.snug }}>
                {mfgAnalytics.productSummary.map((item: any) => (
                  <TouchableOpacity
                    key={String(item.productId)}
                    onPress={() => router.push('/products')}
                    accessibilityRole="button"
                    accessibilityLabel={`Open products for ${item.productName}, ${item.batchCount} batches in selected period`}
                    style={{ minHeight: 48, paddingVertical: Spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{item.productName}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{item.sku || 'SKU unavailable'} · {item.completedCount} completed · Yield {item.totalYield}</Text>
                    </View>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{item.batchCount} batches</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState icon="cube-outline" title="No product activity" message="No batches started in this period." />
            )}
          </Panel>
        </View>
        <View style={{ flex: 1 }}>
          <Panel title="Facility / team summary" subtitle="Batch workload by manufacturing unit for the selected batch-start window.">
            {Array.isArray(mfgAnalytics?.teamSummary) && mfgAnalytics.teamSummary.length ? (
              <View style={{ gap: Spacing.snug }}>
                {mfgAnalytics.teamSummary.map((item: any, index: number) => (
                  <TouchableOpacity
                    key={String(item.manufacturingUnitId || item.manufacturingUnitName || index)}
                    onPress={() => router.push('/manufacturing')}
                    accessibilityRole="button"
                    accessibilityLabel={`Open manufacturing for ${item.manufacturingUnitName}, ${item.batchCount} batches in selected period`}
                    style={{ minHeight: 48, paddingVertical: Spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{item.manufacturingUnitName}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{item.completedCount} completed · Yield {item.totalYield}</Text>
                    </View>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{item.batchCount} batches</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState icon="people-outline" title="No facility activity" message="No manufacturing unit activity in this period." />
            )}
          </Panel>
        </View>
      </View>

      <Panel title="Recent batches" subtitle={`Latest batch starts in ${manufacturingPeriodLabel.toLowerCase()}.`}>
        {Array.isArray(mfgAnalytics?.timeline) && mfgAnalytics.timeline.length > 0 ? (
          <View style={{ gap: Spacing.sm }}>
            {mfgAnalytics.timeline.map((run: any) => (
              <TouchableOpacity
                key={String(run.id || run.batchNo)}
                onPress={() => router.push('/manufacturing')}
                accessibilityRole="button"
                accessibilityLabel={`Open manufacturing workspace for batch ${run.batchNo}, ${run.productName}, status ${run.status}`}
                style={{ minHeight: 48, paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.compact }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{run.batchNo} · {run.productName}</Text>
                  <Text style={{ ...Typography.caption, color: colors.text.muted }}>{run.startDate ? formatDate(run.startDate) : 'Start date unavailable'} · {run.status}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text.muted} />
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <EmptyState icon="layers-outline" title="No batches in this window" message="Try another manufacturing period to review batch activity." />
        )}
      </Panel>

      {/* Yield Efficiencies */}
      <View style={[styles.chartCard, { padding: Spacing.md }]}>
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.md }}>Yield Performance & Recipe Efficiency</Text>
        
        {mfgAnalytics?.yieldPerformance && mfgAnalytics.yieldPerformance.length > 0 ? (
          <View style={{ gap: Spacing.md }}>
            {mfgAnalytics.yieldPerformance.map((item: any, idx: number) => {
              const isLow = item.efficiency < 95;
              const barColor = isLow ? colors.warning : colors.success;
              return (
                <View key={idx}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.tight, alignItems: 'center' }}>
                    <View style={{ flex: 1, marginRight: Spacing.sm }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Batch: {item.batchNo} · {item.productName}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xxs }}>Yielded {item.actualYieldQty} / {item.plannedQty} planned units</Text>
                    </View>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: barColor }}>{item.efficiency}%</Text>
                  </View>
                  {/* Progress bar */}
                  <View style={{ height: 8, width: '100%', backgroundColor: colors.border, borderRadius: Radius.xs, overflow: 'hidden' }}>
                    <View style={{ height: '100%', width: `${Math.min(100, item.efficiency)}%`, backgroundColor: barColor }} />
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={{ alignItems: 'center', padding: Spacing.loose }}>
            <Ionicons name="bar-chart-outline" size={32} color={colors.text.secondary} />
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.sm }}>No completed yield batches to analyze.</Text>
          </View>
        )}
      </View>
    </View>
  );
}
