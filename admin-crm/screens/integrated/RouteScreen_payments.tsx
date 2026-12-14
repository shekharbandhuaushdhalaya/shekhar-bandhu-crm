import { AppText as Text } from '../../components/AppText';
import { DataTable, Column } from '../../components/DataTable';
import { Ionicons } from '@expo/vector-icons';
import { ListToolbar } from '../../components/ListToolbar';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, withAlpha, Semibold } from '../../constants/theme';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { View, ScrollView, DeviceEventEmitter } from 'react-native';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { api, BankMatchSuggestion, BankStatementReviewRow, Payment } from '../../utils/api';
import { formatDate, formatMoney } from '../../utils/format';
import { useAuth } from '../../utils/auth';
import { useConfirm } from '../../utils/ConfirmContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from '../../features/payments/paymentStyles';
import { InlineAlert } from '../../components/InlineAlert';
import { AddPaymentModal, PaymentDetailModal, SettleGatewayModal } from '../../features/payments/PaymentModals';
import { Money } from '../../components/Money';

export default function PaymentsScreen() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  const canAccessCash = user?.canAccessCash ?? false;
  
  const [payments, setPayments] = useState<Payment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  // Initial-load flag so DataTable can show its skeleton instead of an empty table.
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [paymentSummary, setPaymentSummary] = useState({ receive: 0, make: 0 });
  const [loadError, setLoadError] = useState('');
  const loadRequestRef = useRef(0);
  const [addVisible, setAddVisible] = useState(false);
  const [addType, setAddType] = useState<'receive' | 'make'>('receive');
  const [settleVisible, setSettleVisible] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  
  const [search, setSearch] = useListState('payments_search', '');
  
  const params = useLocalSearchParams<{ search?: string; paymentId?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  useEffect(() => {
    const paymentId = typeof params.paymentId === 'string' ? params.paymentId : '';
    if (!paymentId) return;
    let active = true;
    api.requestJson(`/payments/${encodeURIComponent(paymentId)}`)
      .then((payment: Payment) => {
        if (!active) return;
        setSelectedPayment(payment);
        setDetailVisible(true);
      })
      .catch((error: any) => {
        if (active) showToast(error?.message || 'Unable to open the selected ledger payment.', 'error');
      });
    return () => { active = false; };
  }, [params.paymentId, showToast]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  
  const [filterType, setFilterType] = useState<'all' | 'receive' | 'make'>('all');
  const [bankReviewEntries, setBankReviewEntries] = useState<BankStatementReviewRow[]>([]);
  const [bankReviewMatches, setBankReviewMatches] = useState<BankMatchSuggestion[]>([]);
  const [bankReviewStats, setBankReviewStats] = useState({ pending: 0, exceptions: 0, verified: 0, complete: true });
  const [bankReviewLoading, setBankReviewLoading] = useState(false);
  const [bankReviewVisibleCount, setBankReviewVisibleCount] = useState(30);

  const loadBankReview = useCallback(async () => {
    setBankReviewLoading(true);
    try {
      const result = await api.getBankReconciliationReview();
      setBankReviewEntries(result.reviewQueue || []);
      setBankReviewVisibleCount(30);
      setBankReviewMatches(result.matches || []);
      setBankReviewStats({
        pending: Number(result.pendingReviewCount || 0),
        exceptions: Number(result.exceptionCount || 0),
        verified: Number(result.verifiedPostedCount || 0),
        complete: result.complete !== false,
      });
    } catch (error: any) {
      showToast(error?.message || 'Unable to load bank statement review queue.', 'error');
    } finally {
      setBankReviewLoading(false);
    }
  }, [showToast]);

  const reviewBankLine = (entry: any) => {
    const suggestion = bankReviewMatches.find(match => String(match.bankStatementId) === String(entry.bankStatementId));
    const paymentId = entry.matchedPaymentId || suggestion?.paymentId;
    if (paymentId) {
      confirm({
        title: 'Verify statement entry',
        description: 'Confirm that this bank statement entry is already represented by the selected ledger payment. This action does not create a new payment.',
        iconName: 'shield-checkmark',
        onConfirm: async () => {
          try {
            await api.verifyBankStatementLine(
              String(entry.bankStatementId),
              String(paymentId),
              'Authority verified bank amount, direction and reference against the existing ledger payment.'
            );
            showToast('Statement entry verified against the ledger.', 'success');
            await loadBankReview();
          } catch (error: any) {
            showToast(error?.message || 'Unable to verify statement entry.', 'error');
          }
        }
      });
      return;
    }
    confirm({
      title: 'Mark as not posted',
      description: 'This records an exception for finance follow-up. It will not create or post a ledger payment.',
      iconName: 'alert-circle',
      onConfirm: async () => {
        try {
          await api.markBankStatementException(
            String(entry.bankStatementId),
            'Authority reviewed this bank statement line; no matching ledger payment was found. Finance follow-up is required.'
          );
          showToast('Statement entry recorded as a finance exception.', 'success');
          await loadBankReview();
        } catch (error: any) {
          showToast(error?.message || 'Unable to record statement exception.', 'error');
        }
      }
    });
  };


  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true); setLoadingMore(false); setHasMore(true); setPage(1);
    try {
      const result = await api.getPayments(undefined, undefined, undefined, filterType, debouncedSearch, 1, 50);
      if (requestId !== loadRequestRef.current) return;
      setPayments(result.items || []);
      setPaymentSummary(result.summary || { receive: 0, make: 0 });
      setPage(result.page || 1);
      setHasMore((result.page || 1) < (result.totalPages || 1));
      setLoadError('');
    } catch (err: any) {
      if (requestId === loadRequestRef.current) {
        setLoadError(err.message || 'Unable to load payments. Please retry.');
        console.error(err);
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [debouncedSearch, filterType]);

  const loadMorePayments = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = loadRequestRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const result = await api.getPayments(undefined, undefined, undefined, filterType, debouncedSearch, nextPage, 50);
      if (requestId !== loadRequestRef.current) return;
      setPayments(previous => {
        const ids = new Set(previous.map(payment => payment._id));
        return [...previous, ...(result.items || []).filter((payment: Payment) => !ids.has(payment._id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < (result.totalPages || nextPage));
      if (result.summary) setPaymentSummary(result.summary);
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setLoadError(err.message || 'Unable to load more payments.');
    } finally {
      if (requestId === loadRequestRef.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page, filterType, debouncedSearch]);

  const handleLoadMorePayments = useInfiniteScrollTrigger(loadMorePayments, loading || loadingMore, hasMore);
  useEffect(() => { loadBankReview(); }, [loadBankReview]);
  useEffect(() => {
    load();
    const sub = DeviceEventEmitter.addListener('payment_updated_event', () => load());
    return () => {
      loadRequestRef.current += 1;
      sub.remove();
    };
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    api.clearCache();
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = (id: string) => {
    confirm({
      title: 'Delete Payment',
      description: 'Are you sure you want to delete this payment? The balance will be reverted.',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deletePayment(id);
          load();
        } catch (err: any) {
          showToast(err?.message || 'Unable to complete payment action.', 'error');
        }
      }
    });
  };

  const sortedPayments = [...payments].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const columns: Column<Payment>[] = [
    {
      key: 'date',
      title: 'Date',
      width: 120,
      hideOnMobile: true,
      render: (p) => <Text style={styles.bodyText}>{formatDate(p.date)}</Text>
    },
    {
      key: 'partyName',
      title: 'Party Name',
      flex: 2,
      width: 200,
      render: (p) => (
        <View>
          <Text style={styles.bodyStrongText} numberOfLines={1}>{p.partyName}</Text>
          <Text style={styles.mutedEyebrow}>{p.partyType}</Text>
        </View>
      )
    },
    {
      key: 'type',
      title: 'Type',
      width: 100,
      render: (p) => (
        <StatusPill  label={<>
            {p.type === 'receive' ? 'RECEIVED' : 'PAID'}
          </>} tone={p.type === 'receive' ? 'success' : 'danger'} />
      )
    },
    {
      key: 'mode',
      priority: 'secondary',
      title: 'Mode',
      width: 100,
      hideOnMobile: true,
      render: (p) => (
        <Text style={styles.secondaryText}>{p.mode === 'regular' ? 'GST' : 'Cash'} ({p.paymentMethod})</Text>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 120,
      align: 'right',
      render: (p) => (
        <Text style={[styles.rowAmount, p.type === 'receive' ? styles.rowAmountIn : styles.rowAmountOut]}>
          {p.type === 'receive' ? '+' : '-'} {formatMoney(p.amount)}
        </Text>
      )
    },
    {
      key: 'action',
      title: 'Action',
      width: 90,
      align: 'center',
      render: (p) => (
        <TouchableOpacity style={styles.actionPillBtn} onPress={() => { setSelectedPayment(p); setDetailVisible(true); }}>
          <Text style={[styles.actionPillText, { color: colors.primary }]}>View</Text>
        </TouchableOpacity>
      )
    }
  ];

  return (
    <View style={styles.screen}>

      <View style={styles.innerContainer}>
        {/* Header Actions & Filters */}
        <View style={styles.toolbarWrap}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={sortedPayments ? sortedPayments.length : 0}
            searchPlaceholder="Search by party or reference..."
            renderFilters={() => (
              <View style={[styles.dropdownAnchor, showFilterDropdown && styles.dropdownAnchorRaised]}>
                <TouchableOpacity
                  style={[styles.filterDropdownButton, { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.xs }]}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Text style={styles.filterDropdownButtonText}>
                    {filterType === 'all' ? 'All Types' : filterType === 'receive' ? 'Received' : 'Made'}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={[styles.filterDropdownPanel, { top: 40, right: 0 }]}>
                    <ScrollView nestedScrollEnabled style={styles.filterScroll}>
                      {[
                        { id: 'all', label: 'All Types' },
                        { id: 'receive', label: 'Received' },
                        { id: 'make', label: 'Made' }
                      ].map(t => (
                        <TouchableOpacity
                          key={t.id}
                          style={[styles.filterDropdownItem, filterType === t.id && styles.filterDropdownItemActive]}
                          onPress={() => {
                            setFilterType(t.id as any);
                            setShowFilterDropdown(false);
                          }}
                        >
                          <Text style={[styles.filterDropdownItemText, filterType === t.id && { ...Semibold, color: colors.primary }]}>
                            {t.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}
            renderActions={() => (
              <View style={styles.headerActions}>
                <WorkspaceButton
                  label="Settle gateway payout"
                  icon="card-outline"
                  variant="ghost"
                  onPress={() => setSettleVisible(true)}
                />
                <WorkspaceButton
                  label="Make payment"
                  icon="remove"
                  variant="secondary"
                  color={colors.danger}
                  onPress={() => { setAddType('make'); setAddVisible(true); }}
                />
                <WorkspaceButton
                  label="Receive payment"
                  icon="add"
                  onPress={() => { setAddType('receive'); setAddVisible(true); }}
                />
              </View>
            )}
          />
        </View>

        {/* Mandatory bank statement authority verification */}
        <View style={styles.bankReviewCard}>
          <View style={styles.bankReviewHeader}>
            <View style={styles.flexFill}>
              <Text style={styles.cardTitle}>Bank Statement Verification</Text>
              <Text style={styles.mutedCaption}>Every statement line requires finance-authority review before it is considered reconciled.</Text>
            </View>
            <TouchableOpacity onPress={loadBankReview} disabled={bankReviewLoading}>
              <Text style={styles.primaryStrong}>{bankReviewLoading ? 'Refreshing…' : 'Refresh'}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.reviewStatsRow}>
            <Text style={styles.secondaryCaption}>Pending: {bankReviewStats.pending}</Text>
            <Text style={styles.warningCaption}>Exceptions: {bankReviewStats.exceptions}</Text>
            <Text style={styles.successCaption}>Verified posted: {bankReviewStats.verified}</Text>
            {!bankReviewStats.complete && <Text style={styles.dangerCaption}>Partial scan — more entries remain</Text>}
          </View>
          {bankReviewLoading && bankReviewEntries.length === 0 ? (
            <Text style={styles.mutedText}>Loading statement review queue…</Text>
          ) : bankReviewEntries.length === 0 ? (
            <Text style={styles.successText}>No statement entries are awaiting verification.</Text>
          ) : (
            <ScrollView style={styles.reviewScroll} nestedScrollEnabled>
              {bankReviewEntries.slice(0, bankReviewVisibleCount).map((entry: any) => {
                const suggestion = bankReviewMatches.find(match => String(match.bankStatementId) === String(entry.bankStatementId));
                const amount = Number(entry.credit || 0) > 0 ? Number(entry.credit) : Number(entry.debit || 0);
                return (
                  <View key={String(entry.bankStatementId)} style={styles.reviewRow}>
                    <View style={styles.flexFill}>
                      <Text style={styles.reviewDescription} numberOfLines={1}>{entry.description || entry.reference || 'Bank statement entry'}</Text>
                      <Text style={styles.mutedCaption}>
                        {entry.transactionDate ? formatDate(entry.transactionDate) : 'Date unavailable'} · {formatMoney(amount)} · {entry.credit > 0 ? 'Credit' : 'Debit'}
                      </Text>
                      <Text style={[styles.reviewCaption, entry.reviewStatus === 'exception' && styles.reviewCaptionException]}>
                        {entry.reviewStatus === 'exception' ? 'Exception — not posted' : suggestion ? 'Ledger payment suggestion available' : 'Awaiting ledger verification'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => reviewBankLine(entry)}
                      style={styles.reviewAction}
                    >
                      <Text style={styles.primaryCaptionStrong}>{suggestion || entry.matchedPaymentId ? 'Verify' : 'Mark exception'}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {bankReviewEntries.length > bankReviewVisibleCount && <TouchableOpacity onPress={() => setBankReviewVisibleCount(count => Math.min(count + 30, bankReviewEntries.length))} style={styles.showMoreButton}><Text style={styles.primaryStrong}>Show next entries ({bankReviewVisibleCount} of {bankReviewEntries.length})</Text></TouchableOpacity>}
            </ScrollView>
          )}
        </View>

        {/* Financial Summary Cards */}
        {(() => {
          const totalReceived = paymentSummary.receive;
          const totalPaid = paymentSummary.make;
          const netFlow = totalReceived - totalPaid;
          return (
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { backgroundColor: withAlpha(colors.success, 0.063), borderColor: withAlpha(colors.success, 0.188) }]}>
                <Text style={[styles.statLabel, { color: colors.success }]}>Total received</Text>
                <Money value={totalReceived} compact style={[styles.statValue, { color: colors.success }]} />
              </View>
              <View style={[styles.statCard, { backgroundColor: withAlpha(colors.danger, 0.063), borderColor: withAlpha(colors.danger, 0.188) }]}>
                <Text style={[styles.statLabel, { color: colors.danger }]}>Total paid out</Text>
                <Money value={totalPaid} compact style={[styles.statValue, { color: colors.danger }]} />
              </View>
              <View style={[styles.statCard, { backgroundColor: withAlpha(colors.primary, 0.063), borderColor: withAlpha(colors.primary, 0.188) }]}>
                <Text style={[styles.statLabel, { color: colors.primary }]}>Net inflow</Text>
                <Money value={netFlow} compact style={[styles.statValue, { color: colors.primary }]} />
              </View>
            </View>
          );
        })()}

        {/* DataTable */}
        <View style={styles.tableSection}>
          {loadError ? <InlineAlert message={loadError} onRetry={load} /> : null}
          <DataTable
            data={sortedPayments}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={loading}
            isRefreshing={refreshing}
            onRefresh={onRefresh}
            onLoadMore={handleLoadMorePayments}
            hasMore={hasMore}
            isLoadingMore={loadingMore}
            onRowPress={(p) => { setSelectedPayment(p); setDetailVisible(true); }}
            ListEmptyComponent={
              <EmptyState 
                title={search ? <>No payments found for "{search}"</> : <>No payments recorded</>} 
                message={!search ? <>Record your first payment to track cash flow.</> : undefined}
                actionLabel={!search ? 'Record Payment' : 'Clear Search'}
                onAction={!search ? () => setAddVisible(true) : () => setSearch('')}
              />
            }
          />
        </View>
      </View>
      <AddPaymentModal visible={addVisible} onClose={() => setAddVisible(false)} onSaved={load} initialType={addType} />
      <SettleGatewayModal visible={settleVisible} onClose={() => setSettleVisible(false)} onSaved={load} />
      <PaymentDetailModal visible={detailVisible} payment={selectedPayment} onClose={() => setDetailVisible(false)} />
    </View>
  );
}

