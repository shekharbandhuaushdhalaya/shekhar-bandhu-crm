import { formatDate } from '../../utils/format';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Ionicons } from '@expo/vector-icons';
import { api, Quotation } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { ListToolbar } from '../../components/ListToolbar';
import { DataTable, Column } from '../../components/DataTable';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { InlineAlert } from '../../components/InlineAlert'
import { createStyles } from '../../features/quotations/quotationStyles';
import QuotationDetailModal from '../../features/quotations/modals/QuotationDetailModal';
import AddQuotationModal from '../../features/quotations/modals/AddQuotationModal';
import { Money } from '../../components/Money';
import { DetailText, useDetailTableStyles } from '../../components/DetailTable';
import { Typography } from '../../constants/theme';

// ── End Print ──

// ── End Print ──




export default function QuotationsScreen() {
  const perm = usePermission();
  const [search, setSearch] = useListState('quotations_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search, search, setSearch]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [selectedInv, setSelectedInv] = useState<Quotation | null>(null);
  const [invoiceToEdit, setQuotationToEdit] = useState<Quotation | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const modeFilter = 'pakka';

  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();

  const pageSize = 25;

  const {
    rows: invoices,
    error: loadError,
    loading,
    refreshing,
    hasMore,
    loadingMore,
    loadMore,
    reload,
    refresh,
  } = useRetainedList<Quotation>(
    `quotations:${debouncedSearch}:${modeFilter}`,
    async (page) => {
      const res = await api.getQuotations(debouncedSearch, modeFilter, page, pageSize) as {
        items: Quotation[]; total: number; page: number; limit: number; totalPages: number;
      };
      return { data: res.items || [], page: res.page || page, totalPages: res.totalPages || page };
    },
    'Unable to load quotations. Please retry.',
  );

  const columns: Column<Quotation>[] = [
    {
      key: 'quotationNo',
      title: 'Quotation no',
      width: 140,
      render: (item) => (
        <Text style={[detail.cellText, { ...Typography.bodyStrong }]}>{item.quotationNo}</Text>
      )
    },
    {
      key: 'customerName',
      title: 'Customer name',
      flex: 2,
      width: 200,
      render: (item) => (
        <DetailText numberOfLines={1}>{item.customerName || 'N/A'}</DetailText>
      )
    },
    {
      key: 'date',
      title: 'Date',
      width: 130,
      hideOnMobile: true,
      priority: 'secondary',
      render: (item) => (
        <DetailText>{formatDate(item.date)}</DetailText>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 120,
      render: (item) => (
        <Money value={item.amount} compact style={[detail.cellText, { ...Typography.bodyStrong }]} />
      )
    },
    {
      key: 'docStatus',
      title: 'Doc status',
      width: 130,
      hideOnMobile: true,
      render: (item) => (
        <StatusPill  label={<>{item.isFinalized ? 'FINALIZED' : 'DRAFT'}</>} tone={item.isFinalized ? 'success' : 'warning'} />
      )
    },
    {
      key: 'status',
      title: 'Status',
      width: 130,
      render: (item) => (
        <StatusPill label={<>{item.status.charAt(0).toUpperCase() + item.status.slice(1)}</>} status={item.status} />
      )
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (item) => (
        <TouchableOpacity style={styles.actionIconButton} onPress={() => { setSelectedInv(item); setDetailVisible(true); }} accessibilityRole="button" accessibilityLabel="Open quotation details">
          <Ionicons name="eye" size={16} color={colors.primary} />
        </TouchableOpacity>
      )
    }
  ];

  return (
    <Screen>
        <ListToolbar
          searchPlaceholder="Search quotations by number, customer..."
          searchValue={search}
          itemCount={invoices ? invoices.length : 0}
          onSearchChange={setSearch}
          primaryAction={perm.can('quotation:create') ? {
            label: 'New quotation',
            icon: 'add',
            onPress: () => { setQuotationToEdit(null); setAddVisible(true); }
          } : undefined}
        />

        <View style={styles.flexFillGutter}>
          {loadError ? <InlineAlert message={loadError} onRetry={() => { void reload(); }} /> : null}
          <DataTable
            data={invoices}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={loading}
            isRefreshing={refreshing}
            onRefresh={() => { void refresh(); }}
            onLoadMore={loadMore}
            hasMore={hasMore}
            isLoadingMore={loadingMore}
            onRowPress={(item) => { setSelectedInv(item); setDetailVisible(true); }}
            ListEmptyComponent={
              <EmptyState
                 icon="document-text-outline"
                 title={debouncedSearch ? 'No quotations match your search' : 'No quotations found'}
                 message={debouncedSearch ? 'Try another quotation number or customer name.' : 'Create a quotation to get started.'}
                 actionLabel={debouncedSearch ? 'Clear search' : perm.can('quotation:create') ? 'New quotation' : undefined}
                 onAction={debouncedSearch ? () => setSearch('') : perm.can('quotation:create') ? () => { setQuotationToEdit(null); setAddVisible(true); } : undefined}
               />
            }
          />
        </View>

      <QuotationDetailModal
        invoice={selectedInv}
        visible={detailVisible}
        onClose={() => { setDetailVisible(false); void reload(); }}
        onDeleted={() => { void reload(); }}
        onEdit={(inv) => {
          setQuotationToEdit(inv);
          setAddVisible(true);
        }}
      />
      <AddQuotationModal
        visible={addVisible}
        onClose={() => {
          setAddVisible(false);
          setQuotationToEdit(null);
        }}
        onSaved={() => {
          void reload();
          setDetailVisible(false);
        }}
        invoiceToEdit={invoiceToEdit}
      />
    </Screen>
  );
}
