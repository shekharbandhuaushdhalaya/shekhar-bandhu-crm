import { formatDate, formatMoney } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { DashboardDateRange } from '../../utils/dashboardDateRanges';
import { MetricTile, Panel, EmptyState, WorkspaceLoading, FilterChip } from '../../components/WorkspacePrimitives';
import { createStyles } from './dashboardStyles';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { rowKey } from '../../utils/listKey';
import type { ManufacturingAnalytics } from '../../utils/api';

export default function FullManufacturingAnalyticsTab({ mfgAnalytics, error, onRetry, dateRange, onDateRangeChange, snapshotDate, onSnapshotDateChange }: { mfgAnalytics: ManufacturingAnalytics | null; error?: string | null; onRetry?: () => void; dateRange: DashboardDateRange; onDateRangeChange: (range: DashboardDateRange) => void; snapshotDate: string | null; onSnapshotDateChange: (date: string | null) => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const manufacturingPeriodLabel = dateRange === 'thisMonth' ? 'This Month' : dateRange === 'lastMonth' ? 'Last Month' : 'This Quarter';
  const reconciliation = mfgAnalytics?.materialConsumptionReconciliation;
  const reconciliationError = reconciliation && 'error' in reconciliation ? reconciliation.error : null;
  const reconciliationSummary = reconciliation && !('error' in reconciliation) ? reconciliation : null;

  if (!mfgAnalytics) {
    return (
      <View style={styles.loadingBox}>
        {error ? (
          <>
            <Text style={styles.errorText}>{error}</Text>
            <WorkspaceButton label="Retry" onPress={onRetry} variant="secondary" />
          </>
        ) : (
          <>
            <WorkspaceLoading />
            <Text style={styles.loadingText}>Loading Manufacturing Analytics...</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      {error ? (
        <Panel title="Manufacturing analytics may be out of date" subtitle={error}>
          <WorkspaceButton label="Retry" onPress={onRetry} variant="secondary" />
        </Panel>
      ) : null}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.periodTitle}>Facility valuation & batch activity</Text>
        <View style={styles.chipRow}>
          {([
            { id: 'thisMonth', label: 'This month' },
            { id: 'lastMonth', label: 'Last month' },
            { id: 'thisQuarter', label: 'This quarter' },
          ] as { id: DashboardDateRange; label: string }[]).map((option) => (
            <FilterChip
              key={option.id}
              label={option.label}
              selected={dateRange === option.id}
              onPress={() => onDateRangeChange(option.id)}
              accessibilityLabel={`${option.label} manufacturing batch start window`}
            />
          ))}
        </View>
      </View>
      <Panel title="Stock valuation history" subtitle="Choose a recorded daily snapshot. Historical values exist only for days when manufacturing analytics captured a snapshot; no historical stock is backfilled.">
        <View style={styles.chipRow}>
          <FilterChip label="Current" selected={snapshotDate === null} onPress={() => onSnapshotDateChange(null)} accessibilityLabel="Show current stock valuation" />
          {(mfgAnalytics?.stockSnapshots || []).map((snapshot) => (
            <FilterChip
              key={snapshot.dateString}
              label={snapshot.dateString}
              selected={snapshotDate === snapshot.dateString}
              onPress={() => onSnapshotDateChange(snapshot.dateString)}
              accessibilityLabel={"Show stock valuation snapshot for " + snapshot.dateString}
            />
          ))}
        </View>
        <Text style={styles.panelNote}>Valuation date: {mfgAnalytics?.stockSnapshotDate || 'Current live stock'}. Batch counts, yield and waste continue to use the selected batch-start window above.</Text>
      </Panel>

      <View style={styles.kpiRow}>
        <MetricTile
          label="Raw stock valuation"
          value={mfgAnalytics?.valuationHidden ? '—' : `${formatMoney((mfgAnalytics?.netRawMaterialValue || 0))}`}
          helper="Raw materials on hand"
          icon="leaf-outline"
          tone="success"
        />
        <MetricTile
          label="Finished goods value"
          value={mfgAnalytics?.valuationHidden ? '—' : `${formatMoney((mfgAnalytics?.netFinishedGoodsValue || 0))}`}
          helper="Released and in-stock output"
          icon="cube-outline"
          tone="primary"
        />
        <MetricTile
          label="Total facility assets"
          value={mfgAnalytics?.valuationHidden ? '—' : `${formatMoney(((mfgAnalytics?.netRawMaterialValue || 0) + (mfgAnalytics?.netFinishedGoodsValue || 0)))}`}
          helper="Raw stock plus finished goods"
          icon="wallet-outline"
          tone="info"
        />
      </View>

      <Panel title="Batch activity" subtitle={`Batches started during ${manufacturingPeriodLabel}; status and yield metrics use this same cohort.`}>
        <View style={styles.quietGrid}>
          <MetricTile quiet flat label="Total batches" value={String(mfgAnalytics?.batchesCount?.total || 0)} helper="Started in selected window" icon="layers-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="Completed" value={String(mfgAnalytics?.batchesCount?.completed || 0)} helper="Completed batches" icon="checkmark-circle-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="In progress" value={String(mfgAnalytics?.batchesCount?.inProgress || 0)} helper="Currently in progress" icon="time-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="QC hold" value={String(mfgAnalytics?.batchesCount?.qcHold || 0)} helper="Awaiting QC clearance" icon="alert-circle-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="Rejected" value={String(mfgAnalytics?.batchesCount?.rejected || 0)} helper="Rejected batches" icon="close-circle-outline" tone="danger" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="Total yield" value={String(mfgAnalytics?.yieldStats?.totalYield || 0)} helper="Completed cohort output" icon="trending-up-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="Recorded waste" value={String(mfgAnalytics?.yieldStats?.totalWaste || 0)} helper="Waste recorded in cohort" icon="trash-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
        </View>
      </Panel>

      <Panel title="Production material reconciliation" subtitle="Compares the pinned batch formula with independently verified dispensing, recorded consumption and wastage evidence for the selected batch-start window.">
        {reconciliationError ? (
          <Text accessibilityRole="alert" style={styles.alertText}>{reconciliationError}</Text>
        ) : (
          <>
            <View style={styles.quietGrid}>
              <MetricTile quiet flat label="Batches checked" value={String(reconciliationSummary?.checkedBatches || 0)} icon="clipboard-outline" tone="info" />
              <MetricTile quiet flat label="Reconciled" value={String(reconciliationSummary?.reconciledBatches || 0)} icon="checkmark-circle-outline" tone="success" />
              <MetricTile quiet flat label="Discrepant batches" value={String(reconciliationSummary?.discrepancyBatches || 0)} icon="alert-circle-outline" tone={reconciliationSummary?.discrepancyBatches ? 'warning' : 'success'} />
            </View>
            {reconciliationSummary?.truncated ? (
              <Text style={styles.panelNoteWarning}>The report reached its 500-batch limit. Narrow the selected period to verify the full cohort.</Text>
            ) : null}
            {reconciliationSummary?.discrepancies.length ? (
              <View style={styles.discrepancyList}>
                {reconciliationSummary.discrepancies.slice(0, 10).map((item) => (
                  <TouchableOpacity key={item.batchNo} onPress={() => router.push('/manufacturing')} accessibilityRole="button" accessibilityLabel={"Open batch " + item.batchNo + " to review " + item.issueCount + " material reconciliation issues"} style={styles.discrepancyRow}>
                    <Text style={styles.summaryRowTitle}>{item.batchNo}</Text>
                    <Text style={styles.summaryRowMeta}>{item.issueCodes.join(' · ')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={styles.panelNoteMuted}>No material genealogy discrepancies were detected in the checked batch cohort.</Text>
            )}
          </>
        )}
      </Panel>

      <Panel title="Quality control status" subtitle={`Current QC status of batches started in ${manufacturingPeriodLabel.toLowerCase()}.`}>
        <View style={styles.quietGrid}>
          <MetricTile quiet flat label="Pending" value={String(mfgAnalytics?.qcSummary?.pending || 0)} helper="Awaiting QC testing" icon="time-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="QA review" value={String(mfgAnalytics?.qcSummary?.pendingQaReview || 0)} helper="Awaiting QA review" icon="eye-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="Approved" value={String(mfgAnalytics?.qcSummary?.approved || 0)} helper="QC approved" icon="checkmark-circle-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile quiet flat label="Rejected" value={String(mfgAnalytics?.qcSummary?.rejected || 0)} helper="QC rejected" icon="close-circle-outline" tone="danger" onPress={() => router.push('/manufacturing')} />
        </View>
      </Panel>

      <View style={styles.splitRow}>
        <View style={styles.splitCol}>
          <Panel title="Product production summary" subtitle="Top products by batch count in the selected batch-start window.">
            {Array.isArray(mfgAnalytics?.productSummary) && mfgAnalytics.productSummary.length ? (
              <View style={styles.summaryList}>
                {mfgAnalytics.productSummary.map((item) => (
                  <TouchableOpacity
                    key={String(item.productId)}
                    onPress={() => router.push('/products')}
                    accessibilityRole="button"
                    accessibilityLabel={`Open products for ${item.productName}, ${item.batchCount} batches in selected period`}
                    style={styles.summaryRow}
                  >
                    <View style={styles.fill}>
                      <Text style={styles.summaryRowTitle}>{item.productName}</Text>
                      <Text style={styles.summaryRowMeta}>{item.sku || 'SKU unavailable'} · {item.completedCount} completed · Yield {item.totalYield}</Text>
                    </View>
                    <Text style={styles.summaryRowValue}>{item.batchCount} batches</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState icon="cube-outline" title="No product activity" message="No batches started in this period." />
            )}
          </Panel>
        </View>
        <View style={styles.splitCol}>
          <Panel title="Facility / team summary" subtitle="Batch workload by manufacturing unit for the selected batch-start window.">
            {Array.isArray(mfgAnalytics?.teamSummary) && mfgAnalytics.teamSummary.length ? (
              <View style={styles.summaryList}>
                {mfgAnalytics.teamSummary.map((item, index) => (
                  <TouchableOpacity
                    key={String(item.manufacturingUnitId || item.manufacturingUnitName || index)}
                    onPress={() => router.push('/manufacturing')}
                    accessibilityRole="button"
                    accessibilityLabel={`Open manufacturing for ${item.manufacturingUnitName}, ${item.batchCount} batches in selected period`}
                    style={styles.summaryRow}
                  >
                    <View style={styles.fill}>
                      <Text style={styles.summaryRowTitle}>{item.manufacturingUnitName}</Text>
                      <Text style={styles.summaryRowMeta}>{item.completedCount} completed · Yield {item.totalYield}</Text>
                    </View>
                    <Text style={styles.summaryRowValue}>{item.batchCount} batches</Text>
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
          <View style={styles.runList}>
            {mfgAnalytics.timeline.map((run) => (
              <TouchableOpacity
                key={String(run.id || run.batchNo)}
                onPress={() => router.push('/manufacturing')}
                accessibilityRole="button"
                accessibilityLabel={`Open manufacturing workspace for batch ${run.batchNo}, ${run.productName}, status ${run.status}`}
                style={styles.runRow}
              >
                <View style={styles.fill}>
                  <Text style={styles.summaryRowTitle}>{run.batchNo} · {run.productName}</Text>
                  <Text style={styles.summaryRowMeta}>{run.startDate ? formatDate(run.startDate) : 'Start date unavailable'} · {run.status}</Text>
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
      <View style={styles.yieldCard}>
        <Text style={styles.yieldHeading}>Yield Performance & Recipe Efficiency</Text>
        
        {mfgAnalytics?.yieldPerformance && mfgAnalytics.yieldPerformance.length > 0 ? (
          <View style={styles.yieldList}>
            {mfgAnalytics.yieldPerformance.map((item, idx) => {
              const isLow = item.efficiency < 95;
              const barColor = isLow ? colors.warning : colors.success;
              return (
                <View key={rowKey(item, idx)}>
                  <View style={styles.yieldLabels}>
                    <View style={styles.yieldLabelBody}>
                      <Text style={styles.yieldTitle}>Batch: {item.batchNo} · {item.productName}</Text>
                      <Text style={styles.yieldMeta}>Yielded {item.actualYieldQty} / {item.plannedQty} planned units</Text>
                    </View>
                    <Text style={[styles.yieldValue, { color: barColor }]}>{item.efficiency}%</Text>
                  </View>
                  {/* Progress bar */}
                  <View style={styles.yieldTrack}>
                    <View style={[styles.yieldFill, { width: `${Math.min(100, item.efficiency)}%`, backgroundColor: barColor }]} />
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.chartEmpty}>
            <Ionicons name="bar-chart-outline" size={32} color={colors.text.secondary} />
            <Text style={styles.chartEmptyText}>No completed yield batches to analyze.</Text>
          </View>
        )}
      </View>
    </View>
  );
}
