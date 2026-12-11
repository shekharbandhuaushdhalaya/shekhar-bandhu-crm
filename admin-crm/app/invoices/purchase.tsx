import { formatDate, formatNumber } from '../../utils/format';
import { StatusPill, EmptyState } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../components/AppTextInput';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, Platform, Pressable, Linking, DeviceEventEmitter, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { Spacing, Radius, LightColors, Typography , Shadows} from '../../constants/theme';
import { api, Invoice, Product, RawMaterial, Vendor, Warehouse, ManufacturingUnit } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { AppModal } from '../../components/AppModal';
import { useConfirm } from '../../utils/ConfirmContext';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { createStyles } from '../../features/invoices/purchase/purchaseStyles';
import InvoiceDetailModal from '../../features/invoices/purchase/modals/InvoiceDetailModal';
import AddInvoiceModal from '../../features/invoices/purchase/modals/AddInvoiceModal';
import { getProductSelectorDisplayName, toTitleCase, formatSize, formatWeight } from '../../features/invoices/purchase/invoiceFormat';

const getOverdueText = (item: Invoice, vendors: Vendor[], colors: any) => {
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
    const termDays = match ? parseInt(match[0]) : 30;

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
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [search, setSearch] = useListState('purchases_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [fyFilter, setFyFilter] = useListState('purchases_fyFilter', 'All');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  
  const [refreshing, setRefreshing] = useState(false);
  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null);
  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  
  const [page, setPage] = useListState('purchases_page', 1);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);

  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [modeFilter, setModeFilter] = useState<'regular' | 'cash' | 'all'>('all');
  const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 50;

  const load = useCallback(async () => {
    if (page === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const [res, vends, rms] = await Promise.all([
        api.getPurchaseInvoices(debouncedSearch, modeFilter, page, limit),
        api.getVendors(),
        api.getRawMaterials().catch(() => [])
      ]);
      if (res && res.data) {
        if (page === 1) setInvoices(res.data);
        else setInvoices(prev => {
          const existingIds = new Set(prev.map(inv => inv._id));
          return [...prev, ...res.data.filter((inv: any) => !existingIds.has(inv._id))];
        });
        setTotalPages(res.totalPages || 1);
      } else {
        setInvoices(Array.isArray(res) ? res : []);
        setTotalPages(1);
      }
      if (page === 1) {
        setVendors(vends);
        setRawMaterials(rms);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to load purchase invoices. Please retry.', 'error');
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, modeFilter, page]);

  useEffect(() => { setPage(1); }, [debouncedSearch, modeFilter]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('invoice_updated_event', () => { load(); });
    return () => sub.remove();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    await load();
  }, [load]);

  if (perm.permissions && !perm.can('invoice:view')) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.comfortable }}>
        <Ionicons name="lock-closed" size={48} color={colors.danger} />
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.compact }}>Access Denied</Text>
        <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' }}>You do not have permission to access purchase invoices.</Text>
      </View>
    );
  }

  const columns: Column<Invoice>[] = [
    {
      key: 'invoiceNo',
      title: 'Invoice No',
      width: 160,
      render: (item) => (
        <Text style={[styles.tableCell, { fontWeight: '600' }]} numberOfLines={1}>{item.invoiceNo}</Text>
      )
    },
    {
      key: 'supplierName',
      title: 'Supplier Name',
      flex: 2,
      width: 200,
      render: (item) => (
        <Text style={styles.tableCell} numberOfLines={1}>{item.supplierName || 'N/A'}</Text>
      )
    },
    {
      key: 'date',
      title: 'Date',
      width: 120,
      hideOnMobile: true,
      render: (item) => (
        <Text style={styles.tableCell}>{formatDate(item.date)}</Text>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 120,
      render: (item) => (
        <Text style={[styles.tableCell, { fontWeight: '600' }]}>₹{formatNumber(item.amount, { minDecimals: 2, maxDecimals: 2 })}</Text>
      )
    },
    {
      key: 'status',
      title: 'Doc Status',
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
      title: 'Overdue Status',
      width: 130,
      hideOnMobile: true,
      render: (item) => {
        const overdueInfo = getOverdueText(item, vendors, colors);
        return (
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: overdueInfo.color }}>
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
        <TouchableOpacity 
          style={{ backgroundColor: colors.primary, paddingHorizontal: Spacing.md, paddingVertical: Spacing.tight, borderRadius: Radius.xs }} 
          onPress={() => { setSelectedInv(item); setDetailVisible(true); }}
        >
          <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: 'bold' }}>View</Text>
        </TouchableOpacity>
      )
    }
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>
        <View style={{ zIndex: 1100, position: 'relative' }}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={invoices ? invoices.length : 0}
            searchPlaceholder="Search purchase bills..."
            primaryAction={perm.can('invoice:create') ? {
              label: 'New Bill',
              icon: 'add',
              onPress: () => { setInvoiceToEdit(null); setAddVisible(true); }
            } : undefined}
            renderFilters={() => canAccessCash ? (
              <View style={{ position: 'relative', zIndex: 2000 }}>
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: Spacing.tight,
                    paddingHorizontal: Spacing.compact,
                    paddingVertical: Spacing.sm,
                    borderRadius: Radius.sm,
                    backgroundColor: colors.bg.secondary,
                    borderWidth: 1,
                    borderColor: colors.border
                  }}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Ionicons 
                    name={modeFilter === 'all' ? 'globe-outline' : modeFilter === 'regular' ? 'document-text-outline' : 'cash-outline'} 
                    size={16} 
                    color={modeFilter === 'cash' ? colors.warning : colors.primary} 
                  />
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                    {modeFilter === 'all' ? 'All Bills' : modeFilter === 'regular' ? 'GST Invoices' : 'Cash / Non-GST'}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={{
                    position: 'absolute',
                    top: 40,
                    right: 0,
                    minWidth: 170,
                    backgroundColor: colors.bg.card,
                    borderRadius: Radius.sm,
                    borderWidth: 1,
                    borderColor: colors.border,
                    zIndex: 3000,
                    ...Shadows.modal
                  }}>
                    {[
                      { id: 'all', label: ' All Bills' },
                      { id: 'regular', label: ' GST Invoices' },
                      { id: 'cash', label: ' Non-GST / Cash' },
                    ].map(f => (
                      <TouchableOpacity
                        key={f.id}
                        style={{
                          paddingVertical: Spacing.snug,
                          paddingHorizontal: Spacing.compact,
                          borderBottomWidth: f.id === 'cash' ? 0 : 1,
                          borderBottomColor: colors.border + '60',
                          backgroundColor: modeFilter === f.id ? colors.primary + '15' : 'transparent'
                        }}
                        onPress={() => {
                          setModeFilter(f.id as any);
                          setShowFilterDropdown(false);
                        }}
                      >
                        <Text style={{ ...Typography.bodySm, fontWeight: modeFilter === f.id ? '700' : '500', color: modeFilter === f.id ? colors.primary : colors.text.primary }}>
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

        <View style={{ flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md }}>
          <DataTable
            data={invoices}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={loading}
            isRefreshing={refreshing}
            onRefresh={onRefresh}
            onLoadMore={() => {
              if (page < totalPages && !loadingMore) setPage(p => p + 1);
            }}
            hasMore={page < totalPages}
            isLoadingMore={loadingMore}
            onRowPress={(item) => { setSelectedInv(item); setDetailVisible(true); }}
            ListEmptyComponent={
              <EmptyState 
                title={search ? <>No invoices found for "{search}"</> : <>No purchase invoices found</>} 
                message={!search ? <>Record your first purchase invoice to manage vendor bills.</> : undefined}
                actionLabel={!search ? 'New Purchase Invoice' : 'Clear Search'}
                onAction={!search ? () => setAddVisible(true) : () => setSearch('')}
              />
            }
          />
        </View>
      </View>

      <InvoiceDetailModal
        invoice={selectedInv}
        visible={detailVisible}
        rawMaterials={rawMaterials}
        onClose={() => { setDetailVisible(false); load(); }}
        onDeleted={load}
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
          load();
        }}
        invoiceToEdit={invoiceToEdit}
      />
    </View>
  );
}
