import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { DataTable, Column } from '../../components/DataTable';
import { FilterDropdown } from '../../components/FilterDropdown';
import { InlineAlert } from '../../components/InlineAlert';
import { ListToolbar } from '../../components/ListToolbar';
import { Money } from '../../components/Money';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { EmptyState, MetricTile, StatusPill } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { AppText as Text } from '../../components/AppText';
import { api } from '../../utils/api';
import type { PaymentRun, PaymentRunSummaryRow } from '../../utils/api/types/finance';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useListState } from '../../utils/useListState';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { usePermission } from '../../utils/permissions';
import { useStyles } from '../../utils/themeContext';
import { BuildPaymentRunModal } from '../../features/payments/runs/BuildPaymentRunModal';
import { VendorTdsModal } from '../../features/payments/runs/VendorTdsModal';
import { PaymentRunDetailModal } from '../../features/payments/runs/PaymentRunDetailModal';
import { roundMoney } from '../../features/payments/runs/paymentRunView';
import { createStyles } from '../../features/payments/runs/paymentRunStyles';

const STATUS_FILTERS = [
  { id: 'all', label: 'All runs' },
  { id: 'draft', label: 'Drafts' },
  { id: 'approved', label: 'Approved' },
  { id: 'posted', label: 'Paid' },
  { id: 'cancelled', label: 'Cancelled' },
];

export default function PaymentRunsScreen() {
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const canCreate = perm.can('payment:create');
  const canViewReports = perm.can('report:view');

  const [search, setSearch] = useListState('payment_runs_search', '');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [buildVisible, setBuildVisible] = useState(false);
  const [tdsVisible, setTdsVisible] = useState(false);
  const [openRunId, setOpenRunId] = useState<string | null>(null);

  const { data, error, loading, reload } = useRetainedQuery(
    `payment-runs:${statusFilter}`,
    useCallback(() => api.getPaymentRuns(statusFilter === 'all' ? undefined : statusFilter), [statusFilter]),
    'Unable to load payment runs. Please retry.',
  );
  const runs = data ?? [];

  // The build moved the run set, so the list has to follow it rather than wait for a pull.
  const onBuilt = useCallback((run: PaymentRun) => {
    void reload();
    setOpenRunId(run._id);
  }, [reload]);

  const visible = debouncedSearch
    ? runs.filter(run => `${run.runNo} ${run.createdByName || ''} ${run.notes || ''}`.toLowerCase().includes(debouncedSearch.toLowerCase()))
    : runs;

  const queued = visible.filter(run => run.status === 'draft' || run.status === 'approved');
  const queuedAmount = queued.reduce((total, run) => total + roundMoney(run.totals?.amount), 0);
  const awaitingApproval = visible.filter(run => run.status === 'draft').length;

  const columns: Column<PaymentRunSummaryRow>[] = [
    {
      key: 'runNo',
      title: 'Run',
      flex: 2,
      width: 200,
      render: (run) => (
        <View>
          <Text style={styles.bodyStrong} numberOfLines={1}>{run.runNo}</Text>
          <Text style={styles.mutedCaption}>{run.createdByName ? `Built by ${run.createdByName}` : 'Draft'}</Text>
        </View>
      ),
    },
    {
      key: 'status',
      title: 'Status',
      width: 120,
      render: (run) => <StatusPill status={run.status} label={run.status.toUpperCase()} />,
    },
    {
      key: 'dueOnOrBefore',
      title: 'Due on or before',
      width: 160,
      hideOnMobile: true,
      render: (run) => <Text style={styles.secondaryText}>{formatDate(run.dueOnOrBefore)}</Text>,
    },
    {
      key: 'vendors',
      title: 'Vendors',
      width: 100,
      align: 'right',
      hideOnMobile: true,
      render: (run) => <Text style={styles.secondaryText}>{run.totals?.vendors ?? 0}</Text>,
    },
    {
      key: 'invoices',
      title: 'Invoices',
      width: 100,
      align: 'right',
      hideOnMobile: true,
      render: (run) => <Text style={styles.secondaryText}>{run.totals?.invoices ?? 0}</Text>,
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 150,
      align: 'right',
      render: (run) => <Text style={styles.rowAmount}><Money value={run.totals?.amount ?? 0} /></Text>,
    },
    {
      key: 'action',
      title: '',
      width: 90,
      align: 'center',
      render: (run) => (
        <TouchableOpacity style={styles.actionPillBtn} onPress={() => setOpenRunId(run._id)}>
          <Text style={styles.actionPillText}>Open</Text>
        </TouchableOpacity>
      ),
    },
  ];

  return (
    <Screen>
      <View style={styles.toolbarWrap}>
        <ListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          itemCount={visible.length}
          searchPlaceholder="Search by run number, note or maker..."
          renderFilters={() => (
            <FilterDropdown
              label={STATUS_FILTERS.find(option => option.id === statusFilter)?.label || 'All runs'}
              accessibilityLabel="Filter payment runs by status"
              open={filterOpen}
              onToggle={() => setFilterOpen(!filterOpen)}
              selectedId={statusFilter}
              onSelect={(id) => { setStatusFilter(id); setFilterOpen(false); }}
              options={STATUS_FILTERS}
            />
          )}
          renderActions={() => (
            <View style={styles.headerActions}>
              {canViewReports ? (
                <WorkspaceButton label="TDS" icon="document-text-outline" variant="ghost" onPress={() => setTdsVisible(true)} />
              ) : null}
              {canCreate ? (
                <WorkspaceButton label="Build run" icon="add" onPress={() => setBuildVisible(true)} />
              ) : null}
            </View>
          )}
        />
      </View>

      <View style={styles.statsRow}>
        <MetricTile label="Runs in view" value={String(visible.length)} icon="albums-outline" tone="primary" />
        <MetricTile label="Awaiting approval" value={String(awaitingApproval)} icon="time-outline" tone="warning" />
        <MetricTile label="Queued to pay" value={formatMoneyAuto(queuedAmount)} icon="cash-outline" tone="danger" />
      </View>

      <View style={styles.tableSection}>
        {error ? <InlineAlert message={error} onRetry={() => void reload()} /> : null}
        <DataTable
          data={visible}
          columns={columns}
          keyExtractor={run => run._id}
          isLoading={loading}
          onRefresh={() => void reload()}
          onRowPress={run => setOpenRunId(run._id)}
          ListEmptyComponent={
            <EmptyState
              title={search || statusFilter !== 'all' ? <>No runs match this filter</> : <>No payment runs yet</>}
              message={<>A run freezes the unpaid purchase invoices due by a date, so one approver signs one list instead of each payment.</>}
              actionLabel={canCreate ? 'Build run' : undefined}
              onAction={canCreate ? () => setBuildVisible(true) : undefined}
            />
          }
        />
      </View>

      <BuildPaymentRunModal visible={buildVisible} onClose={() => setBuildVisible(false)} onBuilt={onBuilt} />
      <PaymentRunDetailModal runId={openRunId} onClose={() => setOpenRunId(null)} onChanged={() => void reload()} />
      <VendorTdsModal visible={tdsVisible} onClose={() => setTdsVisible(false)} />
    </Screen>
  );
}
