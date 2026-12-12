import { formatDate, formatMoney, formatMoneyAuto, formatNumber } from '../../utils/format';
import { DataTable } from '../../components/DataTable';
import { EmptyState, WorkspaceError, StatusPill } from '../../components/WorkspacePrimitives';
import { TableSkeleton } from '../../components/TableSkeleton';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography } from '../../constants/theme';
import { api, AgeingBucket, Customer } from '../../utils/api';
import { getDashboardDateBounds } from '../../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../../utils/dashboardDateRanges';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { AppModal } from '../../components/AppModal';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { InlineAlert } from '../../components/InlineAlert';
import CustomerLedgerModal from '../../features/parties/customers/modals/CustomerLedgerModal';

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
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dateRange, setDateRange] = useState<DashboardDateRange>('thisMonth');
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [bucket, setBucket] = useState<AgeingBucket | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);
  const [data, setData] = useState<{ summary: any; customers: any[] }>({
    summary: { notDue: 0, b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, totalOutstanding: 0 },
    customers: []
  });

  // Allocation modal state
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [allocationModalVisible, setAllocationModalVisible] = useState(false);
  const [availablePayments, setAvailablePayments] = useState<any[]>([]);
  const [selectedPayment, setSelectedPayment] = useState<any | null>(null);
  const [allocationAmounts, setAllocationAmounts] = useState<Record<string, string>>({}); // invoiceId -> amount string
  const [savingAllocation, setSavingAllocation] = useState(false);
  const loadRequestRef = useRef(0);
  const allocationRequestRef = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true); setLoadError(''); setLoadingMore(false); setHasMore(true); setPage(1);
    try {
      const { from, to } = getDashboardDateBounds(dateRange);
      const res = await api.getReceivableAgeing(1, 50, from, to, bucket || undefined);
      if (requestId === loadRequestRef.current) {
        setData({ summary: res.summary, customers: res.customers || [] });
        setTotalCustomers(res.total ?? (res.customers || []).length);
        setPage(res.page || 1);
        setHasMore((res.page || 1) < (res.totalPages || 1));
      }
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setLoadError(err?.message || 'Unable to load receivables ageing. Check your connection and retry.');
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [dateRange, bucket]);

  const loadMoreCustomers = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = loadRequestRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const { from, to } = getDashboardDateBounds(dateRange);
      const res = await api.getReceivableAgeing(nextPage, 50, from, to, bucket || undefined);
      if (requestId !== loadRequestRef.current) return;
      setData(previous => {
        const existing = new Set(previous.customers.map(customer => customer.customerName));
        return { ...previous, customers: [...previous.customers, ...(res.customers || []).filter((customer: any) => !existing.has(customer.customerName))] };
      });
      setPage(nextPage);
      setHasMore(nextPage < (res.totalPages || nextPage));
      setTotalCustomers(res.total ?? totalCustomers);
    } catch (err: any) {
      if (requestId === loadRequestRef.current) showToast(err?.message || 'Unable to load more customers. Please retry.', 'error');
    } finally {
      if (requestId === loadRequestRef.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page, totalCustomers, dateRange, bucket]);

  const handleLoadMore = useInfiniteScrollTrigger(loadMoreCustomers, loading || loadingMore, hasMore);
  useEffect(() => {
    loadData();
    return () => {
      loadRequestRef.current += 1;
      allocationRequestRef.current += 1;
    };
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  const openAllocationModal = async (cust: any) => {
    const requestId = ++allocationRequestRef.current;
    setSelectedCustomer(cust);
    setAllocationAmounts({});
    setSelectedPayment(null);
    try {
      // Fetch payments for this specific customer
      const allPayments = await api.getPayments();
      if (requestId !== allocationRequestRef.current) return;
      // Filter out payments that are customer receipts, match the customer's name, and have unallocated amounts
      const custPayments = allPayments.filter((p: any) => 
        p.partyType === 'Customer' && 
        p.type === 'receive' &&
        (p.partyName?.toLowerCase() === cust.customerName.toLowerCase())
      );
      setAvailablePayments(custPayments);
      setAllocationModalVisible(true);
    } catch (err: any) {
      if (requestId === allocationRequestRef.current) showToast(err?.message || 'Unable to fetch customer payments. Please retry.', 'error');
    }
  };

  const autoDistributePayment = () => {
    if (!selectedPayment || !selectedCustomer) return;
    const totalToAllocate = selectedPayment.amount;
    let remaining = totalToAllocate;
    const newAllocations: Record<string, string> = {};

    // Sort customer's invoices oldest first (highest daysOld first)
    const sortedInvoices = [...selectedCustomer.invoices].sort((a: any, b: any) => b.daysOld - a.daysOld);

    for (const inv of sortedInvoices) {
      if (remaining <= 0) break;
      const invOutstanding = Math.max(0, Number(inv.outstanding) || 0);
      const allocAmount = Math.min(remaining, invOutstanding);
      newAllocations[inv._id] = allocAmount.toFixed(2);
      remaining -= allocAmount;
    }

    setAllocationAmounts(newAllocations);
  };

  const handleSaveAllocation = async () => {
    if (!selectedPayment) {
      showToast('Please select a payment receipt first.', 'error');
      return;
    }

    if (savingAllocation) return;
    const invoiceById = new Map((selectedCustomer?.invoices || []).map((invoice: any) => [invoice._id, invoice]));
    const payloadAllocations: { invoiceId: string; amount: number }[] = [];
    for (const [invoiceId, amountText] of Object.entries(allocationAmounts)) {
      const rawAmount = amountText.trim();
      if (!rawAmount) continue;
      const amount = Number(rawAmount);
      if (!Number.isFinite(amount) || amount < 0) {
        showToast('Enter a valid, non-negative amount for each invoice.', 'error');
        return;
      }
      if (amount === 0) continue;
      const invoice: any = invoiceById.get(invoiceId);
      if (!invoice) {
        showToast('One of the selected invoices is no longer available. Please reopen bill matching.', 'error');
        return;
      }
      const outstanding = Number(invoice.outstanding) || 0;
      if (amount > outstanding + 0.005) {
        showToast(`Allocation for ${invoice.invoiceNo || 'an invoice'} exceeds its outstanding balance (${formatMoney(outstanding)}).`, 'error');
        return;
      }
      payloadAllocations.push({ invoiceId, amount: Math.round(amount * 100) / 100 });
    }

    if (payloadAllocations.length === 0) {
      showToast('Please allocate a non-zero amount to at least one invoice.', 'error');
      return;
    }

    const totalAllocated = payloadAllocations.reduce((sum, allocation) => sum + allocation.amount, 0);
    const paymentAmount = Number(selectedPayment.amount) || 0;
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0 || totalAllocated > paymentAmount + 0.005) {
      showToast(`Allocated total (${formatMoney(totalAllocated)}) exceeds payment receipt amount (${formatMoney(paymentAmount)}).`, 'error');
      return;
    }

    setSavingAllocation(true);
    try {
      await api.allocatePayment(selectedPayment._id, payloadAllocations);
      setAllocationModalVisible(false);
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Unable to allocate payment. Please retry.', 'error');
    } finally {
      setSavingAllocation(false);
    }
  };

  const formatCurrency = (val: number) => {
    return formatMoneyAuto(Math.round(val));
  };

  if (loading && data.customers.length === 0) {
    return (
      <View style={styles.loadingBox}>
        <TableSkeleton rows={6} columns={7} />
        <Text style={styles.calculatingNote}>Calculating Brackets...</Text>
      </View>
    );
  }

  if (loadError && data.customers.length === 0) return <WorkspaceError message={loadError} onRetry={loadData} />;

  const { summary } = data;
  const totalReceivables = summary.b0_30 + summary.b31_60 + summary.b61_90 + summary.b90_plus;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Spacing.lg }}
      scrollEventThrottle={300}
      onScroll={({ nativeEvent }) => { const { layoutMeasurement, contentOffset, contentSize } = nativeEvent; if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 220) handleLoadMore(); }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {loadError ? <InlineAlert message={loadError} /> : null}
      <View style={styles.periodHeader}>
        <Text style={styles.periodLabel}>Invoice date window (ageing is calculated as of today)</Text>
        <View style={styles.periodChips}>
          {([
            { id: 'thisMonth', label: 'This Month' },
            { id: 'lastMonth', label: 'Last Month' },
            { id: 'thisQuarter', label: 'This Quarter' },
          ] as { id: DashboardDateRange; label: string }[]).map((option) => (
            <TouchableOpacity
              key={option.id}
              onPress={() => {
                if (option.id === dateRange) return;
                setDateRange(option.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${option.label} receivable invoice date window`}
              accessibilityState={{ selected: dateRange === option.id }}
              style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: Spacing.compact, borderWidth: 1, borderColor: dateRange === option.id ? colors.primary : colors.border, backgroundColor: dateRange === option.id ? colors.primary : colors.bg.card, borderRadius: Radius.md }}
            >
              <Text style={{ ...Typography.caption, color: dateRange === option.id ? colors.onPrimary : colors.text.primary, fontWeight: '600' }}>{option.label}</Text>
            </TouchableOpacity>
          ))}
          <View style={styles.flexFill} />
          <TouchableOpacity
            onPress={loadData}
            style={styles.refreshButton}
            accessibilityRole="button"
            accessibilityLabel="Refresh receivable ageing"
          >
            <Ionicons name="refresh-outline" size={16} color={colors.text.secondary} />
            <Text style={styles.refreshLabel}>Refresh</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.periodNoteWrap}>
        <Text style={styles.mutedCaption}>The selected period filters finalized invoices by issue date; outstanding balances are aged against today's date.</Text>
      </View>

      {/* Summary Widget — each bracket is also the drill-down control for the list below. */}
      <View style={[styles.grid, { flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact, marginBottom: Spacing.comfortable }]}>
        {([
          { key: 'b0_30', label: '0 - 30 Days', color: colors.success },
          { key: 'b31_60', label: '31 - 60 Days', color: colors.info },
          { key: 'b61_90', label: '61 - 90 Days', color: colors.warning },
          { key: 'b90_plus', label: '90+ Days (Overdue)', color: colors.danger },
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
      
      {data.customers.map((cust, idx) => (
        <View key={idx} style={styles.customerBlock}>
          <View style={styles.customerHeader}>
            <View>
              <Text style={styles.customerName}>{cust.customerName}</Text>
              <Text style={styles.mutedCaption}>{cust.invoices.length} outstanding invoices</Text>
            </View>
            <View style={styles.customerActions}>
              <Text style={styles.customerOutstanding}>DR. {formatNumber(Math.round(cust.totalOutstanding))}</Text>
              {cust.partyId ? (
                <TouchableOpacity
                  style={styles.statementBtn}
                  onPress={() => setStatementCustomer({ _id: String(cust.partyId), name: cust.customerName, company: cust.customerName } as Customer)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open the statement for ${cust.customerName}`}
                >
                  <Ionicons name="document-text-outline" size={12} color={colors.text.primary} />
                  <Text style={styles.strongCaption}>Statement</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.allocateBtn} onPress={() => openAllocationModal(cust)}>
                <Ionicons name="link-outline" size={12} color={colors.onPrimary} />
                <Text style={styles.onPrimaryCaption}>Match Bill</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Invoices List */}
          <DataTable data={cust.invoices} embedded minWidth={640} containerStyle={{ height: Math.min(360, 58 + cust.invoices.length * 70), borderWidth: 0, borderRadius: 0 }} keyExtractor={(inv: any) => inv._id}
            columns={[
              { key: 'invoiceNo', title: 'Invoice', flex: 2, render: (inv: any) => <View><Text style={styles.invoiceNo}>{inv.invoiceNo || 'Draft Invoice'}</Text><Text style={styles.mutedCaption}>Date: {formatDate(inv.date)}</Text></View> },
              { key: 'age', title: 'Age', flex: 1.5, render: (inv: any) => <StatusPill label={`${inv.daysOld} days old`} color={inv.bracket.includes('90+') ? colors.danger : inv.bracket.includes('61-90') ? colors.warning : colors.success} /> },
              { key: 'outstanding', title: 'Outstanding', flex: 1.5, align: 'right', render: (inv: any) => <View><Text style={styles.invoiceOut}>₹{formatNumber(Math.round(inv.outstanding))}</Text><Text style={styles.mutedCaption}>of ₹{formatNumber(Math.round(inv.amount))}</Text></View> }
            ]} />
        </View>
      ))}

      {data.customers.length === 0 && (
        <EmptyState icon="checkmark-done-circle" title="All receivables settled" message="No outstanding invoices for this filter." />
      )}

      {loadingMore ? <View style={styles.loadMoreBox}><Text style={styles.mutedCaption}>Loading more customers…</Text></View> : null}

      <CustomerLedgerModal
        customer={statementCustomer}
        visible={statementCustomer !== null}
        onClose={() => { setStatementCustomer(null); void loadData(); }}
      />

      {/* Bill-Wise Allocation Modal */}
      <AppModal
        visible={allocationModalVisible}
        onClose={() => { allocationRequestRef.current += 1; setAllocationModalVisible(false); }}
        title="Bill-Wise Matching"
        size="md"
        loading={savingAllocation}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => { allocationRequestRef.current += 1; setAllocationModalVisible(false); } },
          { label: 'Save Allocation', variant: 'primary', onPress: handleSaveAllocation, loading: savingAllocation },
        ]}
      >
        <View style={styles.allocationBody}>
            <Text style={styles.fieldLabel}>Customer</Text>
            <Text style={styles.customerHeading}>{selectedCustomer?.customerName}</Text>

            <Text style={styles.stepHeading}>1. Select Customer Payment Receipt Record</Text>
            {availablePayments.length > 0 ? (
              <View style={styles.paymentList}>
                {availablePayments.map((p) => (
                  <TouchableOpacity 
                    key={p._id} 
                    style={[styles.paymentSelectCard, selectedPayment?._id === p._id && { borderColor: colors.primary, backgroundColor: colors.primary + '08' }]}
                    onPress={() => setSelectedPayment(p)}
                  >
                    <View style={styles.paymentRow}>
                      <Text style={styles.strongBodySm}>Receipt No: {p.referenceNo || p._id.slice(-6).toUpperCase()}</Text>
                      <Text style={styles.successAmount}>₹{formatNumber(p.amount)}</Text>
                    </View>
                    <Text style={styles.paymentMeta}>Received Date: {formatDate(p.date)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState compact icon="receipt-outline" title="No unallocated receipts" message="Record a payment receipt to match it against this customer's bills." />
            )}

            {selectedPayment && (
              <>
                <View style={styles.stepHeaderRow}>
                  <Text style={styles.strongBodySm}>2. Distribute Receipt Amount</Text>
                  <TouchableOpacity style={styles.autoBtn} onPress={autoDistributePayment}>
                    <Ionicons name="flash-outline" size={12} color={colors.primary} />
                    <Text style={styles.primaryEyebrow}>Auto-Distribute (FIFO)</Text>
                  </TouchableOpacity>
                </View>

                {selectedCustomer?.invoices.map((inv: any) => {
                  const allocatedVal = parseFloat(allocationAmounts[inv._id] || '0') || 0;
                  return (
                    <View key={inv._id} style={styles.allocRow}>
                      <View style={styles.flexTwo}>
                        <Text style={styles.strongBodySm}>{inv.invoiceNo}</Text>
                        <Text style={styles.mutedEyebrow}>Outstanding: ₹{formatNumber(Math.round(inv.outstanding))}</Text>
                      </View>
                      <View style={styles.flexFill}>
                        <TouchableOpacity 
                          style={styles.fullMatchBtn} 
                          onPress={() => setAllocationAmounts(prev => ({ ...prev, [inv._id]: inv.outstanding.toString() }))}
                        >
                          <Text style={styles.primaryEyebrowStrong}>Match Full</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={styles.flexOneHalfEnd}>
                        <Text style={styles.allocatedAmount}>{formatMoney(allocatedVal)}</Text>
                      </View>
                    </View>
                  );
                })}
              </>
            )}
        </View>
      </AppModal>
    </ScrollView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  cardSelected: { borderWidth: 2, borderColor: colors.primary },
  statementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.card,
  },
  filterChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.md,
    backgroundColor: colors.bg.secondary,
    marginBottom: Spacing.md,
  },
  filterChipText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  filterChipClear: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, minHeight: 44, paddingHorizontal: Spacing.sm },
  filterChipClearText: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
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
  title: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.tight,
    paddingHorizontal: Spacing.md,
    minHeight: 44,
    paddingVertical: Spacing.tight,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primary + '08'
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    padding: Spacing.airy,
    borderWidth: 1,
    borderColor: colors.border, },
  cardLabel: { ...Typography.caption, color: colors.text.muted },
  cardValue: { ...Typography.h2, fontWeight: '600', marginTop: Spacing.xs, marginBottom: Spacing.sm },
  progressBg: {
    height: 4,
    backgroundColor: colors.border,
    borderRadius: Radius.xs,
    overflow: 'hidden'
  },
  progressBar: {
    height: '100%',
    borderRadius: Radius.xs
  },
  sectionTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.snug },
  customerBlock: {
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: Spacing.compact,
    overflow: 'hidden'
  },
  customerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.compact,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customerName: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  customerOutstanding: { ...Typography.body, fontWeight: '600', color: colors.primary },
  allocateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.xs
  },
  invoiceTable: {
    backgroundColor: colors.bg.primary + '40'
  },
  invoiceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.snug,
    paddingHorizontal: Spacing.compact,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '40'
  },
  invoiceNo: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  invoiceOut: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  badge: {
    borderWidth: 1,
    borderRadius: Radius.xs,
    paddingHorizontal: Spacing.tight,
    paddingVertical: Spacing.xxs
  },
  paymentSelectCard: {
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.snug
  },
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primary + '10',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm
  },
  allocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.snug,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg.secondary,
    paddingHorizontal: Spacing.snug,
    borderRadius: Radius.sm,
    marginBottom: Spacing.tight
  },
  fullMatchBtn: {
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs
  }
,
  calculatingNote: { marginTop: Spacing.sm, color: colors.text.muted },
  periodHeader: { gap: Spacing.xs, marginBottom: Spacing.md },
  periodLabel: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
  periodChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  flexFill: { flex: 1 },
  refreshButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingHorizontal: Spacing.compact, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md },
  refreshLabel: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  periodNoteWrap: { marginBottom: Spacing.sm },
  mutedCaption: { ...Typography.caption, color: colors.text.muted },
  customerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug },
  strongCaption: { ...Typography.caption, color: colors.text.primary, fontWeight: '600' },
  onPrimaryCaption: { ...Typography.caption, color: colors.onPrimary, fontWeight: '600' },
  loadMoreBox: { padding: Spacing.airy, alignItems: 'center' },
  allocationBody: { padding: Spacing.lg },
  fieldLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  customerHeading: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.airy },
  stepHeading: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.tight },
  paymentList: { gap: Spacing.tight, marginBottom: Spacing.md },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  strongBodySm: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  successAmount: { ...Typography.bodySm, fontWeight: '600', color: colors.success },
  paymentMeta: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs },
  stepHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.snug },
  primaryEyebrow: { ...Typography.eyebrow, color: colors.primary },
  flexTwo: { flex: 2 },
  mutedEyebrow: { ...Typography.eyebrow, color: colors.text.muted },
  primaryEyebrowStrong: { ...Typography.eyebrow, color: colors.primary, fontWeight: '600' },
  flexOneHalfEnd: { flex: 1.5, alignItems: 'flex-end' },
  allocatedAmount: { ...Typography.bodySm, color: colors.success, fontWeight: '600' }
});
