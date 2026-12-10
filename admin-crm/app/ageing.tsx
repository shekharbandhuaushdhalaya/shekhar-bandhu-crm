import { DataTable } from '../components/DataTable';
import { WorkspaceLoading, WorkspaceError, StatusPill } from './../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Modal, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Shadows, Typography } from '../constants/theme';
import { api } from '../utils/api';
import { getDashboardDateBounds } from '../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../utils/dashboardDateRanges';
import { useTheme, useStyles } from '../utils/themeContext';
import { useToast } from '../utils/ToastContext';
import { AppModal } from '../components/AppModal';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';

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
      const res = await api.getReceivableAgeing(1, 50, from, to);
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
  }, [dateRange]);

  const loadMoreCustomers = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = loadRequestRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const { from, to } = getDashboardDateBounds(dateRange);
      const res = await api.getReceivableAgeing(nextPage, 50, from, to);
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
  }, [hasMore, loadingMore, loading, page, totalCustomers, dateRange]);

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
        showToast(`Allocation for ${invoice.invoiceNo || 'an invoice'} exceeds its outstanding balance (₹${outstanding.toFixed(2)}).`, 'error');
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
      showToast(`Allocated total (₹${totalAllocated.toFixed(2)}) exceeds payment receipt amount (₹${paymentAmount.toFixed(2)}).`, 'error');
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
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
  };

  if (loading && data.customers.length === 0) {
    return (
      <View style={styles.loadingBox}>
        <WorkspaceLoading />
        <Text style={{ marginTop: Spacing.sm, color: colors.text.muted }}>Calculating Brackets...</Text>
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
      {loadError ? <View accessibilityRole="alert" style={{ padding: Spacing.md, borderRadius: Radius.md, backgroundColor: colors.danger + '10' }}><Text style={{ ...Typography.bodySm, color: colors.danger }}>{loadError}</Text></View> : null}
      <View style={{ gap: Spacing.xs, marginBottom: Spacing.md }}>
        <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '600' }}>Invoice date window (ageing is calculated as of today)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm }}>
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
              style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: dateRange === option.id ? colors.primary : colors.border, backgroundColor: dateRange === option.id ? colors.primary : colors.bg.card, borderRadius: Radius.md }}
            >
              <Text style={{ ...Typography.caption, color: dateRange === option.id ? '#fff' : colors.text.primary, fontWeight: '600' }}>{option.label}</Text>
            </TouchableOpacity>
          ))}
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={loadData}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md }}
            accessibilityRole="button"
            accessibilityLabel="Refresh receivable ageing"
          >
            <Ionicons name="refresh-outline" size={16} color={colors.text.secondary} />
            <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>Refresh</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={{ marginBottom: Spacing.sm }}>
        <Text style={{ ...Typography.caption, color: colors.text.muted }}>The selected period filters finalized invoices by issue date; outstanding balances are aged against today's date.</Text>
      </View>

      {/* Summary Widget */}
      <View style={[styles.grid, { flexDirection: isDesktop ? 'row' : 'column', gap: 12, marginBottom: 20 }]}>
        <View style={[styles.card, { flex: 1, borderLeftWidth: 5, borderLeftColor: colors.success }]}>
          <Text style={styles.cardLabel}>0 - 30 Days</Text>
          <Text style={[styles.cardValue, { color: colors.success }]}>{formatCurrency(summary.b0_30)}</Text>
          <View style={styles.progressBg}>
            <View style={[styles.progressBar, { width: `${(summary.b0_30 / (totalReceivables || 1)) * 100}%`, backgroundColor: colors.success }]} />
          </View>
        </View>

        <View style={[styles.card, { flex: 1, borderLeftWidth: 5, borderLeftColor: colors.info }]}>
          <Text style={styles.cardLabel}>31 - 60 Days</Text>
          <Text style={[styles.cardValue, { color: colors.info }]}>{formatCurrency(summary.b31_60)}</Text>
          <View style={styles.progressBg}>
            <View style={[styles.progressBar, { width: `${(summary.b31_60 / (totalReceivables || 1)) * 100}%`, backgroundColor: colors.info }]} />
          </View>
        </View>

        <View style={[styles.card, { flex: 1, borderLeftWidth: 5, borderLeftColor: colors.warning }]}>
          <Text style={styles.cardLabel}>61 - 90 Days</Text>
          <Text style={[styles.cardValue, { color: colors.warning }]}>{formatCurrency(summary.b61_90)}</Text>
          <View style={styles.progressBg}>
            <View style={[styles.progressBar, { width: `${(summary.b61_90 / (totalReceivables || 1)) * 100}%`, backgroundColor: colors.warning }]} />
          </View>
        </View>

        <View style={[styles.card, { flex: 1, borderLeftWidth: 5, borderLeftColor: colors.danger }]}>
          <Text style={styles.cardLabel}>90+ Days (Overdue)</Text>
          <Text style={[styles.cardValue, { color: colors.danger }]}>{formatCurrency(summary.b90_plus)}</Text>
          <View style={styles.progressBg}>
            <View style={[styles.progressBar, { width: `${(summary.b90_plus / (totalReceivables || 1)) * 100}%`, backgroundColor: colors.danger }]} />
          </View>
        </View>
      </View>

      {/* Customer Wise breakdown */}
      <Text style={styles.sectionTitle}>Breakdown By Customer ({totalCustomers})</Text>
      
      {data.customers.map((cust, idx) => (
        <View key={idx} style={styles.customerBlock}>
          <View style={styles.customerHeader}>
            <View>
              <Text style={styles.customerName}>{cust.customerName}</Text>
              <Text style={{ ...Typography.caption, color: colors.text.muted }}>{cust.invoices.length} outstanding invoices</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={styles.customerOutstanding}>DR. {Math.round(cust.totalOutstanding).toLocaleString('en-IN')}</Text>
              <TouchableOpacity style={styles.allocateBtn} onPress={() => openAllocationModal(cust)}>
                <Ionicons name="link-outline" size={12} color="#fff" />
                <Text style={{ ...Typography.caption, color: '#fff', fontWeight: '600' }}>Match Bill</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Invoices List */}
          <DataTable data={cust.invoices} embedded minWidth={640} containerStyle={{ height: Math.min(360, 58 + cust.invoices.length * 70), borderWidth: 0, borderRadius: 0 }} keyExtractor={(inv: any) => inv._id}
            columns={[
              { key: 'invoiceNo', title: 'Invoice', flex: 2, render: (inv: any) => <View><Text style={styles.invoiceNo}>{inv.invoiceNo || 'Draft Invoice'}</Text><Text style={{ ...Typography.caption, color: colors.text.muted }}>Date: {new Date(inv.date).toLocaleDateString('en-IN')}</Text></View> },
              { key: 'age', title: 'Age', flex: 1.5, render: (inv: any) => <StatusPill label={`${inv.daysOld} days old`} color={inv.bracket.includes('90+') ? colors.danger : inv.bracket.includes('61-90') ? colors.warning : colors.success} /> },
              { key: 'outstanding', title: 'Outstanding', flex: 1.5, align: 'right', render: (inv: any) => <View><Text style={styles.invoiceOut}>₹{Math.round(inv.outstanding).toLocaleString('en-IN')}</Text><Text style={{ ...Typography.caption, color: colors.text.muted }}>of ₹{Math.round(inv.amount).toLocaleString('en-IN')}</Text></View> }
            ]} />
        </View>
      ))}

      {data.customers.length === 0 && (
        <View style={{ padding: 30, alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: 12 }}>
          <Ionicons name="checkmark-done-circle" size={42} color={colors.success} />
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.sm }}>All Receivables Settled!</Text>
          <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>No outstanding invoices found.</Text>
        </View>
      )}

      {loadingMore ? <View style={{ padding: 14, alignItems: 'center' }}><Text style={{ ...Typography.caption, color: colors.text.muted }}>Loading more customers…</Text></View> : null}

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
        <View style={{ padding: Spacing.lg }}>
            <Text style={{ ...Typography.caption, color: colors.text.muted, fontWeight: '600' }}>Customer</Text>
            <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: 14 }}>{selectedCustomer?.customerName}</Text>

            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: 6 }}>1. Select Customer Payment Receipt Record</Text>
            {availablePayments.length > 0 ? (
              <View style={{ gap: 6, marginBottom: Spacing.md }}>
                {availablePayments.map((p) => (
                  <TouchableOpacity 
                    key={p._id} 
                    style={[styles.paymentSelectCard, selectedPayment?._id === p._id && { borderColor: colors.primary, backgroundColor: colors.primary + '08' }]}
                    onPress={() => setSelectedPayment(p)}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Receipt No: {p.referenceNo || p._id.slice(-6).toUpperCase()}</Text>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>₹{p.amount.toLocaleString('en-IN')}</Text>
                    </View>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 2 }}>Received Date: {new Date(p.date).toLocaleDateString('en-IN')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={{ ...Typography.caption, color: colors.text.muted, fontStyle: 'italic', marginBottom: Spacing.md }}>No unallocated payment receipt logs available for this customer.</Text>
            )}

            {selectedPayment && (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>2. Distribute Receipt Amount</Text>
                  <TouchableOpacity style={styles.autoBtn} onPress={autoDistributePayment}>
                    <Ionicons name="flash-outline" size={12} color={colors.primary} />
                    <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.primary }}>Auto-Distribute (FIFO)</Text>
                  </TouchableOpacity>
                </View>

                {selectedCustomer?.invoices.map((inv: any) => {
                  const allocatedVal = parseFloat(allocationAmounts[inv._id] || '0') || 0;
                  return (
                    <View key={inv._id} style={styles.allocRow}>
                      <View style={{ flex: 2 }}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{inv.invoiceNo}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Outstanding: ₹{Math.round(inv.outstanding).toLocaleString('en-IN')}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <TouchableOpacity 
                          style={styles.fullMatchBtn} 
                          onPress={() => setAllocationAmounts(prev => ({ ...prev, [inv._id]: inv.outstanding.toString() }))}
                        >
                          <Text style={{ ...Typography.eyebrow, color: colors.primary, fontWeight: '600' }}>Match Full</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={{ flex: 1.5, alignItems: 'flex-end' }}>
                        <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}>₹{allocatedVal.toFixed(2)}</Text>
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
    gap: 6,
    paddingHorizontal: Spacing.md,
    minHeight: 44,
    paddingVertical: 6,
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
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border, },
  cardLabel: { ...Typography.caption, fontWeight: '600', color: colors.text.muted },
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
  sectionTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary, marginBottom: 10 },
  customerBlock: {
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
    overflow: 'hidden'
  },
  customerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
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
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '40'
  },
  invoiceNo: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  invoiceOut: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  badge: {
    borderWidth: 1,
    borderRadius: Radius.xs,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  paymentSelectCard: {
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.sm,
    padding: 10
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
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg.secondary,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    marginBottom: 6
  },
  fullMatchBtn: {
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs
  }
});
