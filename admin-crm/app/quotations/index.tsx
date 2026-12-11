import { formatDate, formatNumber } from '../../utils/format';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { AppModal } from '../../components/AppModal';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import * as Print from 'expo-print';
import { View, ScrollView, StyleSheet, Platform, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Shadows} from '../../constants/theme';
import { api, Quotation, Product, Customer, Warehouse, InventoryEntry, QuotationItem } from '../../utils/api';
import { getStateStrWithCode } from '../../utils/gst';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import * as Sharing from 'expo-sharing';
import { LOGO_BASE64 } from '../../utils/logo';
import { FIRM_DETAILS } from '../../constants/firm';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { ListToolbar } from '../../components/ListToolbar';
import { DataTable, Column } from '../../components/DataTable';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { useToast } from '../../utils/ToastContext';
import { InlineAlert } from '../../components/InlineAlert'
import { createStyles } from '../../features/quotations/quotationStyles';
import { printQuotation } from '../../features/quotations/printQuotation';
import QuotationDetailModal from '../../features/quotations/modals/QuotationDetailModal';
import AddQuotationModal from '../../features/quotations/modals/AddQuotationModal';

// ── End Print ──

// ── End Print ──

const toTitleCase = (str?: string) => {
  if (!str) return '';
  return str
    .split(' ')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
};

const formatSize = (size?: string) => {
  if (!size) return '';
  const cleaned = size.replace(/[\s.]+/g, '').toUpperCase();
  return cleaned ? `${cleaned}.` : '';
};

const formatWeight = (weight?: string) => {
  if (!weight) return '';
  let w = weight.replace(/\s+/g, '').toLowerCase();
  if (w.endsWith('gms')) {
    w = w.slice(0, -3) + 'g';
  } else if (!w.endsWith('g')) {
    w += 'g';
  }
  return w;
};

export default function QuotationsScreen() {
  const perm = usePermission();
  const [invoices, setQuotations] = useState<Quotation[]>([]);
  const [search, setSearch] = useListState('quotations_search', '');
  
  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [refreshing, setRefreshing] = useState(false);
  // Initial-load flag so DataTable shows its skeleton instead of an empty table.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const loadRequestRef = useRef(0);
  const [selectedInv, setSelectedInv] = useState<Quotation | null>(null);
  const [invoiceToEdit, setQuotationToEdit] = useState<Quotation | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const modeFilter = 'pakka';

  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const pageLockRef = useRef(false);
  const pageSize = 25;

  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    pageLockRef.current = false;
    setPage(1);
    setHasMore(true);
    setLoading(true);
    try {
      const res = await api.getQuotations(debouncedSearch, modeFilter, 1, pageSize) as {
        items: Quotation[]; total: number; page: number; limit: number; totalPages: number;
      };
      if (requestId === loadRequestRef.current) {
        setQuotations(res.items || []);
        setHasMore((res.page || 1) < (res.totalPages || 1));
        setLoadError('');
      }
    } catch (err: any) {
      if (requestId === loadRequestRef.current) {
        setLoadError(err.message || 'Unable to load quotations. Please retry.');
        console.error('Failed to load quotations:', err);
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [debouncedSearch, modeFilter]);

  const loadMore = useCallback(async () => {
    if (pageLockRef.current || loading || loadingMore || !hasMore) return;
    pageLockRef.current = true;
    const requestId = loadRequestRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await api.getQuotations(debouncedSearch, modeFilter, nextPage, pageSize) as {
        items: Quotation[]; total: number; page: number; limit: number; totalPages: number;
      };
      if (requestId !== loadRequestRef.current) return;
      setQuotations(prev => {
        const ids = new Set(prev.map(item => item._id));
        return [...prev, ...(res.items || []).filter(item => !ids.has(item._id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < (res.totalPages || nextPage));
    } catch (err: any) {
      setLoadError(err.message || 'Unable to load more quotations.');
    } finally {
      if (requestId === loadRequestRef.current) {
        pageLockRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [debouncedSearch, modeFilter, page, hasMore, loading, loadingMore]);

  useEffect(() => {
    load();
    return () => { loadRequestRef.current += 1; };
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  const columns: Column<Quotation>[] = [
    {
      key: 'quotationNo',
      title: 'Quotation No',
      width: 140,
      render: (item) => (
        <Text style={[styles.tableCell, { fontWeight: '600' }]}>{item.quotationNo}</Text>
      )
    },
    {
      key: 'customerName',
      title: 'Customer Name',
      flex: 2,
      width: 200,
      render: (item) => (
        <Text style={styles.tableCell} numberOfLines={1}>{item.customerName || 'N/A'}</Text>
      )
    },
    {
      key: 'date',
      title: 'Date',
      width: 120,
      hideOnMobile: true,
      priority: 'secondary',
      render: (item) => (
        <Text style={styles.tableCell}>{formatDate(item.date)}</Text>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 120,
      render: (item) => (
        <Text style={[styles.tableCell, { fontWeight: '600' }]}>₹{formatNumber(item.amount)}</Text>
      )
    },
    {
      key: 'docStatus',
      title: 'Doc Status',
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
        <TouchableOpacity style={styles.actionIconButton} onPress={() => { setSelectedInv(item); setDetailVisible(true); }}>
          <Ionicons name="eye" size={16} color={colors.primary} />
        </TouchableOpacity>
      )
    }
  ];

  return (
    <View style={styles.screen}>

      <View style={styles.innerContainer}>
        <ListToolbar
          searchPlaceholder="Search quotations by number, customer..."
          searchValue={search}
          itemCount={invoices ? invoices.length : 0}
          onSearchChange={setSearch}
          primaryAction={perm.can('quotation:create') ? {
            label: 'New Quotation',
            icon: 'add',
            onPress: () => { setQuotationToEdit(null); setAddVisible(true); }
          } : undefined}
        />

        <View style={{ flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md }}>
          {loadError ? <InlineAlert message={loadError} onRetry={load} /> : null}
          <DataTable
            data={invoices}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={loading}
            isRefreshing={refreshing}
            onRefresh={onRefresh}
            onLoadMore={loadMore}
            hasMore={hasMore}
            isLoadingMore={loadingMore}
            onRowPress={(item) => { setSelectedInv(item); setDetailVisible(true); }}
            ListEmptyComponent={
              <EmptyState
                 icon="document-text-outline"
                 title={debouncedSearch ? 'No quotations match your search' : 'No quotations found'}
                 message={debouncedSearch ? 'Try another quotation number or customer name.' : 'Create a quotation to get started.'}
                 actionLabel={debouncedSearch ? 'Clear Search' : perm.can('quotation:create') ? 'New Quotation' : undefined}
                 onAction={debouncedSearch ? () => setSearch('') : perm.can('quotation:create') ? () => { setQuotationToEdit(null); setAddVisible(true); } : undefined}
               />
            }
          />
        </View>
      </View>

      <QuotationDetailModal
        invoice={selectedInv}
        visible={detailVisible}
        onClose={() => { setDetailVisible(false); load(); }}
        onDeleted={load}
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
          load();
          setDetailVisible(false);
        }}
        invoiceToEdit={invoiceToEdit}
      />
    </View>
  );
}
