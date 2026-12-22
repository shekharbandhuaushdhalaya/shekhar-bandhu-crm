import { AppText as Text } from '../../components/AppText';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { FilterDropdown } from '../../components/FilterDropdown';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { StatusPill, EmptyState, MetricTile } from '../../components/WorkspacePrimitives';
import { View, ScrollView, DeviceEventEmitter } from 'react-native';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { api, BankStatementReviewRow, Payment } from '../../utils/api';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { useConfirm } from '../../utils/ConfirmContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useEffect, useState, useCallback } from 'react';
import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from '../../features/payments/paymentStyles';
import { InlineAlert } from '../../components/InlineAlert';
import { AddPaymentModal, PaymentDetailModal, SettleGatewayModal } from '../../features/payments/PaymentModals';
import { messageOf } from '../../utils/errorMessage';
import { Screen } from '../../components/Screen';
import { Money } from '../../components/Money';
import { usePermission } from '../../utils/permissions';

export default function PaymentsScreen() {
  const router = useRouter();
  const perm = usePermission();
  const canRecordPayment = perm.can('payment:create');
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  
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
  }, [params.search, search, setSearch]);

  useEffect(() => {
    const paymentId = typeof params.paymentId === 'string' ? params.paymentId : '';
    if (!paymentId) return;
    let active = true;
    api.requestJson<Payment>(`/payments/${encodeURIComponent(paymentId)}`)
      .then((payment: Payment) => {
        if (!active) return;
        setSelectedPayment(payment);
        setDetailVisible(true);
      })
      .catch((error) => {
        if (active) showToast(messageOf(error, 'Unable to open the selected ledger payment.'), 'error');
      });
    return () => { active = false; };
  }, [params.paymentId, showToast]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  
  const [filterType, setFilterType] = useState<'all' | 'receive' | 'make'>('all');
  const [bankReviewVisibleCount, setBankReviewVisibleCount] = useState(30);

  const { data: bankReviewData, error: bankReviewError, loading: bankReviewLoading, reload: reloadBankReview } = useRetainedQuery(
    'bank-reconciliation-review',
    useCallback(async () => {
      const result = await api.getBankReconciliationReview();
      return {
        entries: result.reviewQueue || [],
        matches: result.matches || [],
        stats: {
          pending: Number(result.pendingReviewCount || 0),
          exceptions: Number(result.exceptionCount || 0),
          verified: Number(result.verifiedPostedCount || 0),
          complete: result.complete !== false,
        },
      };
    }, []),
    'Unable to load bank statement review queue.',
  );
  const bankReviewEntries = bankReviewData?.entries ?? [];
  const bankReviewMatches = bankReviewData?.matches ?? [];
  const bankReviewStats = bankReviewData?.stats ?? { pending: 0, exceptions: 0, verified: 0, complete: true };
  const loadBankReview = useCallback(async () => {
    setBankReviewVisibleCount(30);
    await reloadBankReview();
  }, [reloadBankReview]);

  const reviewBankLine = (entry: BankStatementReviewRow) => {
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
          } catch (error) {
            showToast(messageOf(error, 'Unable to verify statement entry.'), 'error');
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
        } catch (error) {
          showToast(messageOf(error, 'Unable to record statement exception.'), 'error');
        }
      }
    });
  };

  const list = useRetainedList<Payment, { summary: { receive: number; make: number } }>(
    `payments:${filterType}:${debouncedSearch}`,
    async (page) => {
      const result = await api.getPayments(undefined, undefined, undefined, filterType, debouncedSearch, page, 50);
      return {
        data: result.items || [],
        page: result.page || page,
        totalPages: Math.max(1, result.totalPages || 1),
        extras: { summary: result.summary || { receive: 0, make: 0 } },
      };
    },
    'Unable to load payments. Please retry.',
  );
  const payments = list.rows;
  const paymentSummary = list.extras.summary ?? { receive: 0, make: 0 };
  const { reload } = list;

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('payment_updated_event', () => { void reload(); });
    return () => sub.remove();
  }, [reload]);

  const sortedPayments = [...payments].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const columns: Column<Payment>[] = [
    {
      key: 'date',
      title: 'Date',
      width: 130,
      hideOnMobile: true,
      render: (p) => <Text style={styles.bodyPrimary}>{formatDate(p.date)}</Text>
    },
    {
      key: 'partyName',
      title: 'Party name',
      flex: 2,
      width: 200,
      render: (p) => (
        <View>
          <Text style={styles.bodyStrong} numberOfLines={1}>{p.partyName}</Text>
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
      width: 140,
      align: 'right',
      render: (p) => (
        <Text style={[styles.rowAmount, p.type === 'receive' ? styles.rowAmountIn : styles.rowAmountOut]}>
          {p.type === 'receive' ? '+' : '-'} <Money value={p.amount} />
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
    <Screen>
        {/* Header Actions & Filters */}
        <View style={styles.toolbarWrap}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={sortedPayments ? sortedPayments.length : 0}
            searchPlaceholder="Search by party or reference..."
            renderFilters={() => (
              <FilterDropdown
                label={filterType === 'all' ? 'All types' : filterType === 'receive' ? 'Received' : 'Made'}
                accessibilityLabel="Filter payments by type"
                open={showFilterDropdown}
                onToggle={() => setShowFilterDropdown(!showFilterDropdown)}
                selectedId={filterType}
                onSelect={id => {
                  setFilterType(id);
                  setShowFilterDropdown(false);
                }}
                options={[
                  { id: 'all', label: 'All types' },
                  { id: 'receive', label: 'Received' },
                  { id: 'make', label: 'Made' },
                ]}
              />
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
                  label="Payment runs"
                  icon="albums-outline"
                  variant="ghost"
                  onPress={() => router.push('/payments/runs')}
                />
                {canRecordPayment && (
                  <>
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
                  </>
                )}
              </View>
            )}
          />
        </View>

        {/* Mandatory bank statement authority verification */}
        <View style={styles.bankReviewCard}>
          <View style={styles.bankReviewHeader}>
            <View style={styles.flexFill}>
              <Text style={styles.bodyStrong}>Bank statement verification</Text>
              <Text style={styles.mutedCaption}>Every statement line requires finance-authority review before it is considered reconciled.</Text>
            </View>
            <TouchableOpacity onPress={() => void loadBankReview()} disabled={bankReviewLoading}>
              <Text style={styles.primaryStrong}>{bankReviewLoading ? 'Refreshing…' : 'Refresh'}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.reviewStatsRow}>
            <Text style={styles.captionSecondary}>Pending: {bankReviewStats.pending}</Text>
            <Text style={styles.warningCaption}>Exceptions: {bankReviewStats.exceptions}</Text>
            <Text style={styles.successCaption}>Verified posted: {bankReviewStats.verified}</Text>
            {!bankReviewStats.complete && <Text style={styles.dangerCaption}>Partial scan — more entries remain</Text>}
          </View>
          {bankReviewError ? <InlineAlert message={bankReviewError} onRetry={() => void loadBankReview()} /> : null}
          {bankReviewLoading && bankReviewEntries.length === 0 ? (
            <Text style={styles.mutedText}>Loading statement review queue…</Text>
          ) : bankReviewEntries.length === 0 ? (
            <Text style={styles.successText}>No statement entries are awaiting verification.</Text>
          ) : (
            <ScrollView style={styles.reviewScroll} nestedScrollEnabled>
              {bankReviewEntries.slice(0, bankReviewVisibleCount).map(entry => {
                const suggestion = bankReviewMatches.find(match => String(match.bankStatementId) === String(entry.bankStatementId));
                const amount = Number(entry.credit || 0) > 0 ? Number(entry.credit) : Number(entry.debit || 0);
                return (
                  <View key={String(entry.bankStatementId)} style={styles.reviewRow}>
                    <View style={styles.flexFill}>
                      <Text style={styles.reviewDescription} numberOfLines={1}>{entry.description || entry.reference || 'Bank statement entry'}</Text>
                      <Text style={styles.mutedCaption}>
                        {entry.transactionDate ? formatDate(entry.transactionDate) : 'Date unavailable'} · <Money value={amount} /> · {entry.credit > 0 ? 'Credit' : 'Debit'}
                      </Text>
                      <Text style={[styles.reviewCaption, entry.reviewStatus === 'exception' && styles.reviewCaptionException]}>
                        {entry.reviewStatus === 'exception' ? 'Exception — not posted' : suggestion ? 'Ledger payment suggestion available' : 'Awaiting ledger verification'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => reviewBankLine(entry)}
                      style={styles.reviewAction}
                    >
                      <Text style={styles.captionPrimary}>{suggestion || entry.matchedPaymentId ? 'Verify' : 'Mark exception'}</Text>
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
              <MetricTile label="Total received" value={formatMoneyAuto(totalReceived)} icon="arrow-down-circle-outline" tone="success" />
              <MetricTile label="Total paid out" value={formatMoneyAuto(totalPaid)} icon="arrow-up-circle-outline" tone="danger" />
              <MetricTile label="Net inflow" value={formatMoneyAuto(netFlow)} icon="swap-horizontal-outline" tone="primary" />
            </View>
          );
        })()}

        {/* DataTable */}
        <View style={styles.tableSection}>
          {list.error ? <InlineAlert message={list.error} onRetry={list.refresh} /> : null}
          <DataTable
            data={sortedPayments}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={list.loading}
            isRefreshing={list.refreshing}
            onRefresh={list.refresh}
            onLoadMore={list.loadMoreOnScroll}
            hasMore={list.hasMore}
            isLoadingMore={list.loadingMore}
            onRowPress={(p) => { setSelectedPayment(p); setDetailVisible(true); }}
            ListEmptyComponent={
              <EmptyState 
                title={search ? <>No payments found for "{search}"</> : <>No payments recorded</>} 
                message={!search ? <>Record your first payment to track cash flow.</> : undefined}
                actionLabel={!search ? 'Record payment' : 'Clear search'}
                onAction={!search ? () => setAddVisible(true) : () => setSearch('')}
              />
            }
          />
        </View>
      <AddPaymentModal visible={addVisible} onClose={() => setAddVisible(false)} onSaved={() => { void list.refresh(); }} initialType={addType} />
      <SettleGatewayModal visible={settleVisible} onClose={() => setSettleVisible(false)} onSaved={() => { void list.refresh(); }} />
      <PaymentDetailModal visible={detailVisible} payment={selectedPayment} onClose={() => setDetailVisible(false)} />
    </Screen>
  );
}

