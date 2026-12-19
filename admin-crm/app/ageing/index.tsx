import { formatDate, formatMoneyAuto, formatNumber } from '../../utils/format';
import { DataTable } from '../../components/DataTable';
import { EmptyState, WorkspaceError, StatusPill } from '../../components/WorkspacePrimitives';
import { TableSkeleton } from '../../components/TableSkeleton';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useState } from 'react';
import { FilterChip } from '../../components/FilterChip';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LightColors, NumericText, Radius, Semibold, Spacing, Typography, withAlpha } from '../../constants/theme';
import { api, AgeingBucket, Customer, ReceivableAgeingInvoice, ReceivableAgeingParty, ReceivableAgeingResponse } from '../../utils/api';
import { getDashboardDateBounds } from '../../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../../utils/dashboardDateRanges';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { InlineAlert } from '../../components/InlineAlert';
import CustomerLedgerModal from '../../features/parties/customers/modals/CustomerLedgerModal';
import { BillMatchingModal, AgeingCustomerRow } from '../../features/ageing/BillMatchingModal';
import { Money } from '../../components/Money';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { rowKey } from '../../utils/listKey';
import { Screen } from '../../components/Screen';

const BUCKET_LABEL: Record<AgeingBucket, string> = {
  notDue: 'not due',
  b0_30: '0-30 day',
  b31_60: '31-60 day',
  b61_90: '61-90 day',
  b90_plus: '90+ day',
};

const bucketLabel = (bucket: AgeingBucket) => BUCKET_LABEL[bucket] || 'selected';

export default function AgeingScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [dateRange, setDateRange] = useState<DashboardDateRange>('thisMonth');
  const [bucket, setBucket] = useState<AgeingBucket | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<AgeingCustomerRow | null>(null);
  const [allocationModalVisible, setAllocationModalVisible] = useState(false);

  const {
    rows: customers,
    extras,
    loading,
    loadingMore,
    error: loadError,
    refreshing,
    reload: loadData,
    refresh: onRefresh,
    loadMoreOnScroll: handleLoadMore,
  } = useRetainedList<ReceivableAgeingParty, { summary: ReceivableAgeingResponse['summary']; total: number }>(
    `ageing:${dateRange}:${bucket ?? 'all'}`,
    async page => {
      const { from, to } = getDashboardDateBounds(dateRange);
      const res = await api.getReceivableAgeing(page, 50, from, to, bucket || undefined);
      return {
        data: res.customers || [],
        page: res.page || page,
        totalPages: res.totalPages || 1,
        extras: { summary: res.summary, total: res.total ?? (res.customers || []).length },
      };
    },
    'Unable to load receivables ageing. Check your connection and retry.',
    row => row.customerName,
  );
  const summary = extras.summary ?? { notDue: 0, b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, totalOutstanding: 0 };
  const totalCustomers = extras.total ?? customers.length;

  const openAllocationModal = (cust: AgeingCustomerRow) => {
    setSelectedCustomer(cust);
    setAllocationModalVisible(true);
  };

  const formatCurrency = (val: number) => {
    return formatMoneyAuto(Math.round(val));
  };

  if (loading && customers.length === 0) {
    return (
      <View style={styles.loadingBox}>
        <TableSkeleton rows={6} columns={7} />
        <Text style={styles.calculatingNote}>Calculating brackets...</Text>
      </View>
    );
  }

  if (loadError && customers.length === 0) return <WorkspaceError message={loadError} onRetry={loadData} />;

  const totalReceivables = summary.b0_30 + summary.b31_60 + summary.b61_90 + summary.b90_plus;

  return (
    <Screen>
      <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Spacing.xxl }}
      scrollEventThrottle={300}
      onScroll={({ nativeEvent }) => { const { layoutMeasurement, contentOffset, contentSize } = nativeEvent; if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 220) handleLoadMore(); }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {loadError ? <InlineAlert message={loadError} /> : null}
      <View style={styles.periodHeader}>
        <Text style={styles.periodLabel}>Invoice date window (ageing is calculated as of today)</Text>
        <View style={styles.periodChips}>
          {([
            { id: 'thisMonth', label: 'This month' },
            { id: 'lastMonth', label: 'Last month' },
            { id: 'thisQuarter', label: 'This quarter' },
          ] as { id: DashboardDateRange; label: string }[]).map((option) => (
            <FilterChip
              key={option.id}
              label={option.label}
              selected={dateRange === option.id}
              onPress={() => {
                if (option.id === dateRange) return;
                setDateRange(option.id);
              }}
              accessibilityLabel={`${option.label} receivable invoice date window`}
            />
          ))}
          <View style={styles.flexFill} />
          <WorkspaceButton label="Refresh" onPress={loadData} variant="secondary" icon="refresh-outline" labelStyle={{ color: colors.text.primary }} />
        </View>
      </View>
      <View style={styles.periodNoteWrap}>
        <Text style={styles.mutedCaption}>The selected period filters finalized invoices by issue date; outstanding balances are aged against today's date.</Text>
      </View>

      {/* Summary Widget — each bracket is also the drill-down control for the list below. */}
      <View style={[styles.grid, { flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.md, marginBottom: Spacing.xl }]}>
        {([
          { key: 'b0_30', label: '0 - 30 days', color: colors.success },
          { key: 'b31_60', label: '31 - 60 days', color: colors.info },
          { key: 'b61_90', label: '61 - 90 days', color: colors.warning },
          { key: 'b90_plus', label: '90+ days (overdue)', color: colors.danger },
        ] as { key: AgeingBucket; label: string; color: string }[]).map(option => {
          const amount = Number(summary[option.key] || 0);
          const selected = bucket === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              style={[styles.card, { flex: 1 }, selected && styles.cardSelected]}
              onPress={() => setBucket(selected ? null : option.key)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${option.label}: ${formatCurrency(amount)}. ${selected ? 'Showing only these bills' : 'Show only these bills'}`}
            >
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardLabel}>{option.label}</Text>
                {selected ? <Ionicons name="funnel" size={14} color={option.color} /> : null}
              </View>
              <Text style={[styles.cardValue, { color: option.color }]}>{formatCurrency(amount)}</Text>
              <View style={styles.progressBg}>
                <View style={[styles.progressBar, { width: `${(amount / (totalReceivables || 1)) * 100}%`, backgroundColor: option.color }]} />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {bucket ? (
        <View style={styles.filterChipRow}>
          <Text style={styles.filterChipText}>
            Showing {bucketLabel(bucket)} bills only
          </Text>
          <TouchableOpacity
            onPress={() => setBucket(null)}
            style={styles.filterChipClear}
            accessibilityRole="button"
            accessibilityLabel="Clear the ageing bracket filter"
          >
            <Ionicons name="close" size={14} color={colors.text.secondary} />
            <Text style={styles.filterChipClearText}>Clear</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Customer Wise breakdown */}
      <Text style={styles.sectionTitle}>Breakdown By Customer ({totalCustomers})</Text>
      
      {customers.map((cust, idx) => (
        <View key={rowKey(cust, idx)} style={styles.customerBlock}>
          <View style={styles.customerHeader}>
            <View>
              <Text style={styles.customerName}>{cust.customerName}</Text>
              <Text style={styles.mutedCaption}>{cust.invoices.length} outstanding invoices</Text>
            </View>
            <View style={styles.customerActions}>
              <Text style={styles.customerOutstanding}>DR. {formatNumber(Math.round(cust.totalOutstanding))}</Text>
              {cust.partyId ? (
                <WorkspaceButton
                  label="Statement"
                  onPress={() => setStatementCustomer({ _id: String(cust.partyId), name: cust.customerName, company: cust.customerName } as Customer)}
                  variant="secondary"
                  size="sm"
                  icon="document-text-outline"
                  labelStyle={{ color: colors.text.primary }}
                />
              ) : null}
              <WorkspaceButton label="Match bill" onPress={() => openAllocationModal(cust)} variant="primary" icon="link-outline" />
            </View>
          </View>

          {/* Invoices List */}
          {cust.invoices.length > 0 ? <DataTable data={cust.invoices} embedded minWidth={640} containerStyle={{ borderWidth: 0, borderRadius: 0 }} keyExtractor={(inv: ReceivableAgeingInvoice) => inv._id}
            columns={[
              { key: 'invoiceNo', title: 'Invoice', flex: 2, render: (inv: ReceivableAgeingInvoice) => <View><Text style={styles.invoiceNo}>{inv.invoiceNo || 'Draft invoice'}</Text><Text style={styles.mutedCaption}>Date: {formatDate(inv.date)}</Text></View> },
              { key: 'age', title: 'Age', flex: 1.5, render: (inv: ReceivableAgeingInvoice) => <StatusPill label={`${inv.daysOld} days old`} color={inv.bracket.includes('90+') ? colors.danger : inv.bracket.includes('61-90') ? colors.warning : colors.success} /> },
              { key: 'outstanding', title: 'Outstanding', flex: 1.5, align: 'right', render: (inv: ReceivableAgeingInvoice) => <View><Money value={Math.round(inv.balanceDue)} compact style={styles.invoiceOut} /><Text style={styles.mutedCaption}>of <Money value={Math.round(inv.amount)} compact /></Text></View> }
            ]} /> : null}
        </View>
      ))}

      {customers.length === 0 && (
        <EmptyState icon="checkmark-done-circle" title="All receivables settled" message="No outstanding invoices for this filter." />
      )}

      {loadingMore ? <View style={styles.loadMoreBox}><Text style={styles.mutedCaption}>Loading more customers…</Text></View> : null}

      <CustomerLedgerModal
        customer={statementCustomer}
        visible={statementCustomer !== null}
        onClose={() => { setStatementCustomer(null); void loadData(); }}
      />

      <BillMatchingModal
        customer={selectedCustomer}
        visible={allocationModalVisible}
        onClose={() => setAllocationModalVisible(false)}
        onSaved={() => { setAllocationModalVisible(false); void loadData(); }}
      />
    </ScrollView>
  </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  cardSelected: { borderWidth: 2, borderColor: colors.primary },
  filterChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.md,
    backgroundColor: colors.bg.secondary,
    marginBottom: Spacing.lg,
  },
  filterChipText: { ...Typography.bodySm, color: colors.text.primary, ...Semibold },
  filterChipClear: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, minHeight: 44, paddingHorizontal: Spacing.sm },
 filterChipClearText: { ...Typography.caption, color: colors.text.secondary },
  container: {
    flex: 1,
    backgroundColor: colors.bg.primary
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.primary
  },
  title: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    minHeight: 44,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.primary
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: colors.border, },
  cardLabel: { ...Typography.caption, color: colors.text.muted },
  cardValue: { ...Typography.h2, ...Semibold, marginTop: Spacing.xs, marginBottom: Spacing.sm },
  progressBg: {
    height: 4,
    backgroundColor: colors.border,
    borderRadius: Radius.sm,
    overflow: 'hidden'
  },
  progressBar: {
    height: '100%',
    borderRadius: Radius.sm
  },
  customerBlock: {
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: Spacing.md,
    overflow: 'hidden'
  },
  customerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customerName: { ...Typography.body, ...Semibold, color: colors.text.primary },
  customerOutstanding: { ...NumericText, ...Typography.body, ...Semibold, color: colors.primary },
  invoiceTable: {
    backgroundColor: colors.bg.primary
  },
  invoiceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(colors.border, 0.251)
  },
  invoiceNo: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  invoiceOut: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  badge: {
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs
  },
  paymentSelectCard: {
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.md
  },
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm
  },
  allocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg.secondary,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    marginBottom: Spacing.sm
  },
  calculatingNote: { marginTop: Spacing.sm, color: colors.text.muted },
  periodHeader: { gap: Spacing.xs, marginBottom: Spacing.lg },
 periodLabel: { ...Typography.caption, color: colors.text.secondary },
  periodChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  periodNoteWrap: { marginBottom: Spacing.sm },
  mutedCaption: { ...NumericText, ...Typography.caption, color: colors.text.muted },
  customerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
     fieldLabel: { ...Typography.caption, color: colors.text.muted },
                      mutedEyebrow: { ...NumericText, ...Typography.eyebrow, color: colors.text.muted },
    });
