import { webFixedOverlay } from '../../utils/webOverlay';
import { formatDate, formatMoney } from '../../utils/format';
import { StatusPill, EmptyState } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Platform, Linking, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { unwrapList, unwrapPage } from '../../utils/api/core';
import { api, Invoice, Customer } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { FIRM_DETAILS } from '../../constants/firm';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { FilterDropdown } from '../../components/FilterDropdown';
import { createStyles } from '../../features/invoices/sale/saleStyles';
import InvoiceDetailModal from '../../features/invoices/sale/modals/InvoiceDetailModal';
import AddInvoiceModal from '../../features/invoices/sale/modals/AddInvoiceModal';

import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { useLocalSearchParams } from 'expo-router';
import { Money } from '../../components/Money';
import { DetailText, useDetailTableStyles } from '../../components/DetailTable';
import { LightColors, Typography } from '../../constants/theme';
import * as appEvents from '../../utils/appEvents';
import { Screen } from '../../components/Screen';

const INVOICE_TYPES = [
  { id: 'all', label: 'All types' },
  { id: 'regular', label: 'Regular' },
  { id: 'pakka', label: 'Pakka' },
  { id: 'cash', label: 'Cash' },
  { id: 'non_gst', label: 'Non-GST' },
];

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
  const message = `Dear ${invoice.customerName},\n\nPlease find attached your ${docType}.\n\n Invoice No: ${invoice.invoiceNo}\n Date: ${dateStr}\n Amount: ${formatMoney(amount)}\n\nThank you for your business!\n\n— ${FIRM_DETAILS.name}`;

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




const getOverdueText = (item: Invoice, customers: Customer[], colors: typeof LightColors) => {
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

export default function SaleInvoicesScreen() {
  const [search, setSearch] = useListState('sales_search', '');
  
  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search, search, setSearch]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [fyFilter, setFyFilter] = useListState('sales_fyFilter', 'All');
  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null);
  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [showModeDropdown, setShowModeDropdown] = useState(false);

  const limit = 50;

  const { colors } = useTheme();
  const { showToast } = useToast();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();

  const [modeFilter, setModeFilter] = useListState('sales_invoice_type', 'all');
  const modeLabel = INVOICE_TYPES.find(type => type.id === modeFilter)?.label ?? 'All types';

  const list = useRetainedList<Invoice, { customers: Customer[]; total: number }>(
    `sale-invoices:${modeFilter}:${debouncedSearch}`,
    async (page) => {
      const [resInvoices, resCustomers] = await Promise.all([
        api.getSaleInvoices(debouncedSearch, modeFilter, page, limit),
        page === 1 ? api.getCustomers() : Promise.resolve(null),
      ]);
      const invoicePage = unwrapPage(resInvoices, page, limit);
      const customerRows = resCustomers ? unwrapList(resCustomers) : undefined;
      return {
        data: invoicePage.data,
        page: invoicePage.page ?? page,
        totalPages: invoicePage.totalPages || 1,
        extras: { total: invoicePage.total, ...(customerRows ? { customers: customerRows } : {}) },
      };
    },
    'Failed to load sale invoices. Please retry.',
  );
  const invoices = list.rows;
  const customers = list.extras.customers ?? [];

  useEffect(() => {
    if (list.error) showToast(list.error, 'error');
  }, [list.error, showToast]);

  const refreshList = list.refresh;
  useEffect(() => {
    const sub = appEvents.on('invoice_updated_event', () => { void refreshList(); });
    return () => sub.remove();
  }, [refreshList]);

  const availableFYs = ['All', ...Array.from(new Set(invoices.map(inv => getFinancialYearString(new Date(inv.date))))).sort().reverse()];

  const filteredInvoices = invoices.filter(inv => {
    if (fyFilter !== 'All') {
      const invFy = getFinancialYearString(new Date(inv.date));
      if (invFy !== fyFilter) return false;
    }
    return true;
  });

  // The server total counts the search, not the local FY filter, so the two only pair up
  // while that filter is off and pages remain.
  const listTotal = list.hasMore && filteredInvoices.length === invoices.length ? list.extras.total : undefined;

  const columns: Column<Invoice>[] = [
    {
      key: 'invoiceNo',
      title: 'Invoice no',
      width: 160,
      render: (item) => (
        <Text style={[detail.cellText, { ...Typography.bodyStrong }]} numberOfLines={1}>{item.invoiceNo}</Text>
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
      render: (item) => (
        <DetailText>{formatDate(item.date)}</DetailText>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 140,
      render: (item) => (
        <Money value={item.amount} style={[detail.cellText, { ...Typography.bodyStrong }]} />
      )
    },
    {
      key: 'status',
      title: 'Doc status',
      width: 120,
      hideOnMobile: true,
      render: (item) => (
        <StatusPill  label={<>{item.status === 'Cancelled' ? 'CANCELLED' : (item.isFinalized ? 'FINALIZED' : 'DRAFT')}</>} tone={item.status === 'Cancelled' ? 'danger' : (item.isFinalized ? 'success' : 'warning')} />
      )
    },
    {
      key: 'overdue',
      priority: 'secondary',
      title: 'Overdue status',
      width: 130,
      hideOnMobile: true,
      render: (item) => {
        const overdueInfo = getOverdueText(item, customers, colors);
        return (
          <Text style={[styles.bodySemibold, { color: overdueInfo.color }]}>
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
        <View style={styles.centeredRow}>
          <TouchableOpacity
            style={styles.primaryPill}
            onPressIn={() => { void loadInvoicePrintModule().catch(() => undefined); }}
            onPress={(e) => { e.stopPropagation?.(); printInvoiceOnDemand(item, message => showToast(message, 'error')); }}
            accessibilityRole="button"
            accessibilityLabel="Print invoice"
          >
            <Ionicons name="print-outline" size={13} color={colors.onPrimary} />
            <Text style={styles.onPrimaryBold}>Print</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.primaryPill}
            onPress={(e) => { e.stopPropagation?.(); shareInvoiceOnWhatsApp(item, customers, message => showToast(message, 'error')); }}
            accessibilityRole="button"
            accessibilityLabel="Share invoice"
          >
            <Ionicons name="logo-whatsapp" size={13} color={colors.onPrimary} />
            <Text style={styles.onPrimaryBold}>Share</Text>
          </TouchableOpacity>
        </View>
      )
    }
  ];

  return (
    <Screen>
        <View style={styles.aboveOverlay}>
          {(showFilterDropdown || showModeDropdown) && (
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                webFixedOverlay(900)
              ]}
              onPress={() => { setShowFilterDropdown(false); setShowModeDropdown(false); }}
            />
          )}
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={filteredInvoices ? filteredInvoices.length : 0}
            totalCount={listTotal}
            searchPlaceholder="Search sale invoices..."
            primaryAction={perm.can('invoice:create') ? {
              label: 'From challan',
              icon: 'document-text-outline',
              onPress: () => router.push('/sales-workspace?tab=challans')
            } : undefined}
            renderFilters={() => (
              <>
              <FilterDropdown
                variant="bordered"
                label={modeLabel}
                accessibilityLabel="Filter invoices by type"
                open={showModeDropdown}
                onToggle={() => setShowModeDropdown(!showModeDropdown)}
                selectedId={modeFilter}
                onSelect={id => {
                  setModeFilter(id);
                  setShowModeDropdown(false);
                }}
                width={200}
                maxHeight={220}
                options={INVOICE_TYPES}
              />
              <FilterDropdown
                variant="bordered"
                label={fyFilter === 'All' ? 'All FYs' : `FY ${fyFilter}`}
                accessibilityLabel="Filter invoices by financial year"
                open={showFilterDropdown}
                onToggle={() => setShowFilterDropdown(!showFilterDropdown)}
                selectedId={fyFilter}
                onSelect={id => {
                  setFyFilter(id);
                  setShowFilterDropdown(false);
                }}
                width={240}
                maxHeight={200}
                options={availableFYs.map(fy => ({
                  id: fy,
                  label: fy === 'All' ? 'All financial years' : `FY ${fy}`,
                }))}
              />
              </>
            )}
          />
        </View>

        <View style={styles.flexFillGutter}>
          <DataTable
            data={filteredInvoices}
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
                title={search ? <>No invoices found for "{search}"</> : <>No sales invoices found</>} 
                message={!search ? <>A sale invoice is made from a posted challan.</> : undefined}
                actionLabel={!search ? 'From challan' : 'Clear search'}
                onAction={!search ? () => router.push('/sales-workspace?tab=challans') : () => setSearch('')}
              />
            }
          />
        </View>

      <InvoiceDetailModal
        invoice={selectedInv}
        visible={detailVisible}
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
          void list.refresh();
          setDetailVisible(false);
        }}
        invoiceToEdit={invoiceToEdit}
      />
    </Screen>
  );
}
