import { formatDate, formatNumber } from '../../utils/format';
import { AppModal } from './../../components/AppModal';
import { StatusPill, EmptyState } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../components/AppTextInput';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, Platform, Linking, Pressable, DeviceEventEmitter, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { Spacing, Radius, Shadows, LightColors, Typography } from '../../constants/theme';
import { api, Invoice, Product, Customer, Warehouse, InventoryEntry, InvoiceItem } from '../../utils/api';
import { shortenPartyName } from '../../utils/string';
import { getStateStrWithCode } from '../../utils/gst';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { FIRM_DETAILS } from '../../constants/firm';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { createStyles } from './sale/saleStyles';
import InvoiceDetailModal from './sale/modals/InvoiceDetailModal';
import AddInvoiceModal from './sale/modals/AddInvoiceModal';

import { useConfirm } from '../../utils/ConfirmContext';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { WorkspaceButton } from '../../components/WorkspaceButton';

let invoicePrintModule: Promise<typeof import('../../utils/printInvoiceTemplate')> | null = null;

const loadInvoicePrintModule = () => {
  if (!invoicePrintModule) invoicePrintModule = import('../../utils/printInvoiceTemplate');
  return invoicePrintModule;
};

const printInvoiceOnDemand = (invoice: Invoice, notify?: (message: string) => void) => {
  void loadInvoicePrintModule()
    .then(({ printInvoice }) => printInvoice(invoice))
    .catch(() => notify?.('Unable to load the invoice print service. Please try again.'));
};

const getFinancialYearString = (date: Date): string => {
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
};

// ── Share on WhatsApp ──────────────────────────────────────────────────────────
const shareInvoiceOnWhatsApp = (invoice: Invoice, customers: Customer[], notify?: (message: string) => void) => {
  // Find the customer phone number by matching customer name
  const customer = customers.find(c =>
    (c.company || c.name || '').trim().toLowerCase() === (invoice.customerName || '').trim().toLowerCase()
  );
  const rawPhone = customer?.phone || '';
  // Sanitize phone: strip spaces, dashes, parentheses, leading zeros, add country code
  const phone = rawPhone.replace(/[\s\-().+]/g, '').replace(/^0+/, '');
  const phoneWithCode = phone ? (phone.startsWith('91') ? phone : `91${phone}`) : '';

  const amount = invoice.amount || invoice.baseAmount || 0;
  const dateStr = formatDate(invoice.date, 'day');
  const docType = 'Tax Invoice';
  const message = `Dear ${invoice.customerName},\n\nPlease find attached your ${docType}.\n\n Invoice No: ${invoice.invoiceNo}\n Date: ${dateStr}\n Amount: ₹${formatNumber(amount, { minDecimals: 2, maxDecimals: 2 })}\n\nThank you for your business!\n\n— ${FIRM_DETAILS.name}`;

  // First open the PDF in a new window
  if (Platform.OS === 'web') {
    printInvoiceOnDemand(invoice, notify);
  }

  // Then open WhatsApp
  if (!phoneWithCode) {
    notify?.(`No phone number found for customer "${invoice.customerName}". Please update the customer record with a phone number.`);
    return;
  }
  const waUrl = `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(message)}`;
  if (Platform.OS === 'web') {
    setTimeout(() => window.open(waUrl, '_blank'), 800);
  } else {
    Linking.openURL(waUrl).catch(() => {
      Linking.openURL(`whatsapp://send?phone=${phoneWithCode}&text=${encodeURIComponent(message)}`);
    });
  }
};
// ── End Share ──────────────────────────────────────────────────────────────────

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

const getOverdueText = (item: Invoice, customers: Customer[], colors: any) => {
  if (item.status === 'Cancelled') return { text: '-', color: colors.text.muted };
  if (!item.isFinalized) return { text: 'Draft', color: colors.text.muted };
  if (item.status?.toLowerCase() === 'paid') return { text: 'Paid', color: colors.success };

  let dueDate: Date;

  if (item.dueDate) {
    dueDate = new Date(item.dueDate);
  } else {
    const customer = customers.find(c => (c.company || c.name) === item.customerName);
    const termsStr = customer?.paymentTerms || 'Net 30';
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

export default function SaleInvoicesScreen() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useListState('sales_search', '');
  
  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [fyFilter, setFyFilter] = useListState('sales_fyFilter', 'All');
  const [refreshing, setRefreshing] = useState(false);
  // Initial-load flag so DataTable shows its skeleton instead of an empty table.
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null);
  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);

  // Pagination states
  const [page, setPage] = useListState('sales_page', 1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 50;

  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const modeFilter = 'regular';

  const load = useCallback(async () => {
    if (page === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const [resInvoices, resCustomers] = await Promise.all([
        api.getSaleInvoices(debouncedSearch, modeFilter, page, limit),
        api.getCustomers()
      ]);
      if (resInvoices && resInvoices.data) {
        if (page === 1) setInvoices(resInvoices.data);
        else setInvoices(prev => {
          const existingIds = new Set(prev.map(inv => inv._id));
          return [...prev, ...resInvoices.data.filter((inv: any) => !existingIds.has(inv._id))];
        });
        setTotalPages(resInvoices.totalPages || 1);
      } else {
        setInvoices(Array.isArray(resInvoices) ? resInvoices : []);
        setTotalPages(1);
      }
      if (page === 1) setCustomers(resCustomers);
    } catch (err: any) {
      showToast(err.message || 'Failed to load sale invoices. Please retry.', 'error');
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, modeFilter, page]);

  useEffect(() => { setPage(1); }, [debouncedSearch]);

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

  const availableFYs = ['All', ...Array.from(new Set(invoices.map(inv => getFinancialYearString(new Date(inv.date))))).sort().reverse()];

  const filteredInvoices = invoices.filter(inv => {
    if (fyFilter !== 'All') {
      const invFy = getFinancialYearString(new Date(inv.date));
      if (invFy !== fyFilter) return false;
    }
    return true;
  });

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
        <StatusPill  label={<>{item.status === 'Cancelled' ? 'CANCELLED' : (item.isFinalized ? 'FINALIZED' : 'DRAFT')}</>} tone={item.status === 'Cancelled' ? 'danger' : (item.isFinalized ? 'success' : 'warning')} />
      )
    },
    {
      key: 'overdue',
      title: 'Overdue Status',
      width: 130,
      hideOnMobile: true,
      render: (item) => {
        const overdueInfo = getOverdueText(item, customers, colors);
        return (
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: overdueInfo.color }}>
            {overdueInfo.text}
          </Text>
        );
      }
    },
    {
      key: 'actions',
      title: 'Actions',
      width: 160,
      align: 'center',
      render: (item) => (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
          <TouchableOpacity
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs,
              backgroundColor: colors.primary,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: Radius.xs
            }}
            onPressIn={() => { void loadInvoicePrintModule().catch(() => undefined); }}
            onPress={(e) => { e.stopPropagation?.(); printInvoiceOnDemand(item, message => showToast(message, 'error')); }}
          >
            <Ionicons name="print-outline" size={13} color={colors.onPrimary} />
            <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: 'bold' }}>Print</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs,
              backgroundColor: '#25D366',
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: Radius.xs
            }}
            onPress={(e) => { e.stopPropagation?.(); shareInvoiceOnWhatsApp(item, customers, message => showToast(message, 'error')); }}
          >
            <Ionicons name="logo-whatsapp" size={13} color={colors.onPrimary} />
            <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: 'bold' }}>Share</Text>
          </TouchableOpacity>
        </View>
      )
    }
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>
        <View style={{ zIndex: 1100, position: 'relative' }}>
          {showFilterDropdown && (
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                {
                  zIndex: 900,
                  ...(Platform.OS === 'web' ? { position: 'fixed' as any } : {})
                }
              ]}
              onPress={() => setShowFilterDropdown(false)}
            />
          )}
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={filteredInvoices ? filteredInvoices.length : 0}
            totalCount={invoices ? invoices.length : 0}
            searchPlaceholder="Search sale invoices..."
            primaryAction={perm.can('invoice:create') ? {
              label: 'From Challan',
              icon: 'document-text-outline',
              onPress: () => router.push('/sales-workspace?tab=challans')
            } : undefined}
            renderFilters={() => (
              <View style={{ position: 'relative', zIndex: showFilterDropdown ? 1000 : 1 }}>
                <TouchableOpacity
                  style={styles.filterDropdownButton}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Text style={styles.filterDropdownButtonText}>
                    {fyFilter === 'All' ? 'All FYs' : `FY ${fyFilter}`}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={[styles.filterDropdownPanel, { top: 40, right: 0 }]}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                      {availableFYs.map(fy => (
                        <TouchableOpacity
                          key={fy}
                          style={[styles.filterDropdownItem, fyFilter === fy && styles.filterDropdownItemActive]}
                          onPress={() => {
                            setFyFilter(fy);
                            setShowFilterDropdown(false);
                          }}
                        >
                          <Text style={[styles.filterDropdownItemText, fyFilter === fy && { fontWeight: '600', color: colors.primary }]}>
                            {fy === 'All' ? 'All Financial Years' : `FY ${fy}`}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}
          />
        </View>

        <View style={{ flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md }}>
          <DataTable
            data={filteredInvoices}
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
                title={search ? <>No invoices found for "{search}"</> : <>No sales invoices found</>} 
                message={!search ? <>Record your first sale invoice to start tracking revenue.</> : undefined}
                actionLabel={!search ? 'New Sale Invoice' : 'Clear Search'}
                onAction={!search ? () => setAddVisible(true) : () => setSearch('')}
              />
            }
          />
        </View>
      </View>

      <InvoiceDetailModal
        invoice={selectedInv}
        visible={detailVisible}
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
          load();
          setDetailVisible(false);
        }}
        invoiceToEdit={invoiceToEdit}
      />
    </View>
  );
}
