import { formatDate } from '../../utils/format';
import { StatusPill, EmptyState } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { unwrapList, unwrapPage } from '../../utils/api/core';
import { api, Invoice, RawMaterial, Vendor } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { useLocalSearchParams } from 'expo-router';
import { createStyles } from '../../features/invoices/purchase/purchaseStyles';
import InvoiceDetailModal from '../../features/invoices/purchase/modals/InvoiceDetailModal';
import AddInvoiceModal from '../../features/invoices/purchase/modals/AddInvoiceModal';
import { Money } from '../../components/Money';
import { DetailText, useDetailTableStyles } from '../../components/DetailTable';
import { LightColors, Semibold } from '../../constants/theme';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import * as appEvents from '../../utils/appEvents';
import { Screen } from '../../components/Screen';

const MODE_FILTERS: ReadonlyArray<{ id: 'all' | 'regular' | 'cash'; label: string }> = [
  { id: 'all', label: ' All Bills' },
  { id: 'regular', label: ' GST Invoices' },
  { id: 'cash', label: ' Non-GST / Cash' },
];

const getOverdueText = (item: Invoice, vendors: Vendor[], colors: typeof LightColors) => {
  if (item.status === 'Cancelled') return { text: '-', color: colors.text.muted };
  if (!item.isFinalized) return { text: 'Draft', color: colors.text.muted };
  if (item.status?.toLowerCase() === 'paid') return { text: 'Paid', color: colors.success };

  let dueDate: Date;
  
  if (item.dueDate) {
    dueDate = new Date(item.dueDate);
  } else {
    const vendor = vendors.find(v => (v.company || v.name) === item.supplierName);
    const termsStr = vendor?.paymentTerms || 'Net 30';
    const match = termsStr.match(/\d+/);
    const termDays = match ? parseInt(match[0], 10) : 30;

    const invoiceDate = new Date(item.date);
    dueDate = new Date(invoiceDate.getTime() + termDays * 24 * 60 * 60 * 1000);
  }
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  dueDate.setHours(0, 0, 0, 0);

  const diffTime = today.getTime() - dueDate.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays > 0) {
    return { text: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`, color: colors.danger };
  } else if (diffDays === 0) {
    return { text: 'Due Today', color: colors.warning };
  } else {
    const remainingDays = Math.abs(diffDays);
    return { text: `Due in ${remainingDays} day${remainingDays > 1 ? 's' : ''}`, color: colors.text.secondary };
  }
};

export default function PurchaseInvoicesScreen() {
  const [search, setSearch] = useListState('purchases_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search, search, setSearch]);

  const debouncedSearch = useDebouncedValue(search, 300);

  
  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null);
  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);

  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();
  const canAccessCash = user?.canAccessCash ?? false;

  const [modeFilter, setModeFilter] = useState<'regular' | 'cash' | 'all'>('all');
  const limit = 50;

  const list = useRetainedList<Invoice, { vendors: Vendor[]; rawMaterials: RawMaterial[] }>(
    `purchase-invoices:${modeFilter}:${debouncedSearch}`,
    async (page) => {
      const [res, vends, rms] = await Promise.all([
        api.getPurchaseInvoices(debouncedSearch, modeFilter, page, limit),
        page === 1 ? api.getVendors() : Promise.resolve(null),
        page === 1 ? api.getRawMaterials().catch(() => []) : Promise.resolve(null),
      ]);
      const invoicePage = unwrapPage(res, page, limit);
      return {
        data: invoicePage.data,
        page: invoicePage.page ?? page,
        totalPages: invoicePage.totalPages || 1,
        extras: page === 1 && vends && rms
          ? { vendors: unwrapList(vends), rawMaterials: unwrapList(rms) }
          : undefined,
      };
    },
    'Failed to load purchase invoices. Please retry.',
  );
  const invoices = list.rows;
  const vendors = list.extras.vendors ?? [];
  const rawMaterials = list.extras.rawMaterials ?? [];

  useEffect(() => {
    if (list.error) showToast(list.error, 'error');
  }, [list.error, showToast]);

  const refreshList = list.refresh;
  useEffect(() => {
    const sub = appEvents.on('invoice_updated_event', () => { void refreshList(); });
    return () => sub.remove();
  }, [refreshList]);

  if (perm.permissions && !perm.can('invoice:view')) {
    return (
      <View style={styles.stateScreen}>
        <Ionicons name="lock-closed" size={48} color={colors.danger} />
        <Text style={styles.headingSpaced}>Access denied</Text>
        <Text style={styles.mutedHintCentered}>You do not have permission to access purchase invoices.</Text>
      </View>
    );
  }

  const columns: Column<Invoice>[] = [
    {
      key: 'invoiceNo',
      title: 'Invoice no',
      width: 160,
      render: (item) => (
        <Text style={[detail.cellText, { ...Semibold }]} numberOfLines={1}>{item.invoiceNo}</Text>
      )
    },
    {
      key: 'supplierName',
      title: 'Supplier name',
      flex: 2,
      width: 200,
      render: (item) => (
        <DetailText numberOfLines={1}>{item.supplierName || 'N/A'}</DetailText>
      )
    },
    {
      key: 'date',
      title: 'Date',
      width: 120,
      hideOnMobile: true,
      render: (item) => (
        <DetailText>{formatDate(item.date)}</DetailText>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 120,
      render: (item) => (
        <Money value={item.amount} style={[detail.cellText, { ...Semibold }]} />
      )
    },
    {
      key: 'status',
      title: 'Doc status',
      width: 120,
      hideOnMobile: true,
      render: (item) => (
        <StatusPill 
          label={<>{item.status === 'Cancelled' ? 'CANCELLED' : (item.isFinalized ? 'FINALIZED' : 'DRAFT')}</>} 
          tone={item.status === 'Cancelled' ? 'danger' : (item.isFinalized ? 'success' : 'warning')} 
        />
      )
    },
    {
      key: 'overdue',
      priority: 'secondary',
      title: 'Overdue status',
      width: 130,
      hideOnMobile: true,
      render: (item) => {
        const overdueInfo = getOverdueText(item, vendors, colors);
        return (
          <Text style={[styles.overdueLabel, { color: overdueInfo.color }]}>
            {overdueInfo.text}
          </Text>
        );
      }
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (item) => (
        <WorkspaceButton label="View" onPress={() => { setSelectedInv(item); setDetailVisible(true); }} variant="primary" size="sm" />
      )
    }
  ];

  return (
    <Screen>
        <View style={styles.aboveOverlay}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={invoices ? invoices.length : 0}
            searchPlaceholder="Search purchase bills..."
            primaryAction={perm.can('invoice:create') ? {
              label: 'New bill',
              icon: 'add',
              onPress: () => { setInvoiceToEdit(null); setAddVisible(true); }
            } : undefined}
            renderFilters={() => canAccessCash ? (
              <View style={styles.positionRelativeZIndex2000}>
                <TouchableOpacity
                  style={styles.chipSurface}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Ionicons 
                    name={modeFilter === 'all' ? 'globe-outline' : modeFilter === 'regular' ? 'document-text-outline' : 'cash-outline'} 
                    size={16} 
                    color={modeFilter === 'cash' ? colors.warning : colors.primary} 
                  />
                  <Text style={styles.bodySmStrong}>
                    {modeFilter === 'all' ? 'All Bills' : modeFilter === 'regular' ? 'GST Invoices' : 'Cash / Non-GST'}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={styles.dropdownPanel}>
                    {MODE_FILTERS.map(f => (
                      <TouchableOpacity
                        key={f.id}
                        style={[styles.modeFilterRow, f.id === 'cash' && styles.modeFilterRowLast, modeFilter === f.id && styles.modeFilterRowActive]}
                        onPress={() => {
                          setModeFilter(f.id);
                          setShowFilterDropdown(false);
                        }}
                      >
                        <Text style={[styles.modeFilterLabel, modeFilter === f.id && styles.modeFilterLabelActive]}>
                          {f.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            ) : null}
          />
        </View>

        <View style={styles.flexFillGutter}>
          <DataTable
            data={invoices}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={list.loading}
            isRefreshing={list.refreshing}
            onRefresh={list.refresh}
            onLoadMore={list.loadMore}
            hasMore={list.hasMore}
            isLoadingMore={list.loadingMore}
            onRowPress={(item) => { setSelectedInv(item); setDetailVisible(true); }}
            ListEmptyComponent={
              <EmptyState 
                title={search ? <>No invoices found for "{search}"</> : <>No purchase invoices found</>} 
                message={!search ? <>Record your first purchase invoice to manage vendor bills.</> : undefined}
                actionLabel={!search ? 'New purchase invoice' : 'Clear search'}
                onAction={!search ? () => setAddVisible(true) : () => setSearch('')}
              />
            }
          />
        </View>

      <InvoiceDetailModal
        invoice={selectedInv}
        visible={detailVisible}
        rawMaterials={rawMaterials}
        onClose={() => { setDetailVisible(false); void list.refresh(); }}
        onDeleted={() => { void list.refresh(); }}
        onEdit={(inv) => {
          setInvoiceToEdit(inv);
          setAddVisible(true);
        }}
      />
      <AddInvoiceModal
        visible={addVisible}
        onClose={() => {
          setAddVisible(false);
          setInvoiceToEdit(null);
        }}
        onSaved={() => {
          setAddVisible(false);
          setInvoiceToEdit(null);
          setDetailVisible(false);
          void list.refresh();
        }}
        invoiceToEdit={invoiceToEdit}
      />
    </Screen>
  );
}
