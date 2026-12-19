import React, { useState, useEffect, useRef } from 'react';
import { View, Modal, SectionList, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppText as Text } from './AppText';
import { AppTextInput as TextInput } from './AppTextInput';
import { useTheme, useStyles } from '../utils/themeContext';
import { usePermission } from '../utils/permissions';
import { Typography, Spacing, Radius, Shadows, LightColors, Semibold } from '../constants/theme';
import { APP_ROUTES } from '../constants/routes';
import { api } from '../utils/api';
import { useLatestRef } from '../utils/useLatestRef';
import { SEARCH_SOURCE_PERMISSIONS, searchTarget, type SearchItem } from '../utils/globalSearch';

function useDebounceValue<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);
    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);
  return debouncedValue;
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

interface SearchSection {
  title: string;
  data: SearchItem[];
}

type SearchResponse = { data?: unknown; items?: unknown; logs?: unknown };

/** A source may answer with a bare array or one of three envelope shapes. */
function extractItems(response: unknown, limit: number): SearchItem[] {
  const rows = Array.isArray(response) ? response : (response as SearchResponse)?.data || (response as SearchResponse)?.items || (response as SearchResponse)?.logs || [];
  return (Array.isArray(rows) ? rows : []).slice(0, limit) as SearchItem[];
}

export function GlobalSearchModal({ visible, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const perm = usePermission();
  // `usePermission()` returns a fresh object each render; only `can` matters here.
  const permRef = useLatestRef(perm);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounceValue(query, 500);
  const [sections, setSections] = useState<SearchSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const MAX_SEARCH_LENGTH = 100;
  const MAX_RESULTS_PER_CATEGORY = 20;
  const requestSequence = useRef(0);
  const canViewCustomers = perm.can(SEARCH_SOURCE_PERMISSIONS.customers);
  const canViewProducts = perm.can(SEARCH_SOURCE_PERMISSIONS.products);
  const canViewSalesInvoices = perm.can(SEARCH_SOURCE_PERMISSIONS.salesInvoices);
  const canViewPurchaseInvoices = perm.can(SEARCH_SOURCE_PERMISSIONS.salesInvoices);
  const canViewPayments = perm.can(SEARCH_SOURCE_PERMISSIONS.payments);
  const canViewVendors = perm.can(SEARCH_SOURCE_PERMISSIONS.vendors);
  const canViewMedicalReps = perm.can(SEARCH_SOURCE_PERMISSIONS.medicalReps);
  const canViewManufacturing = perm.can(SEARCH_SOURCE_PERMISSIONS.batches);
  const canViewProcurement = perm.can(SEARCH_SOURCE_PERMISSIONS.vendors);
  const canViewDispatches = perm.can(SEARCH_SOURCE_PERMISSIONS.dispatches);
  const canViewSalesReturns = perm.can(SEARCH_SOURCE_PERMISSIONS.salesReturns);
  const canViewAudit = perm.can(SEARCH_SOURCE_PERMISSIONS.auditLogs);

  // Opening the sheet clears the last search. Adjusting during render rather than in an
  // effect paints the empty sheet straight away instead of the previous query first.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setQuery('');
      setSections([]);
      setSearchError('');
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (Platform.OS === 'web' && visible) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [visible, onClose]);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    let active = true;

    const searchAll = async () => {
      if (!visible || !debouncedQuery.trim()) {
        setSections([]);
        setSearchError('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setSearchError('');
      let failedRequests = 0;
      const safe = (request: Promise<unknown>, fallback: unknown) => request.catch(() => {
        failedRequests += 1;
        return fallback;
      });

      try {
        const [customers, products, salesInvoices, purchaseInvoices, payments, vendors, mrs, batches, grns, dispatches, salesReturns, auditLogs, purchaseOrders] = await Promise.all([
          canViewCustomers ? safe(api.getCustomers(debouncedQuery, 'all', 1, MAX_RESULTS_PER_CATEGORY), { data: [] }) : Promise.resolve({ data: [] }),
          canViewProducts ? safe(api.getProducts(debouncedQuery, 1, MAX_RESULTS_PER_CATEGORY), { data: [] }) : Promise.resolve({ data: [] }),
          canViewSalesInvoices ? safe(api.getSaleInvoices(debouncedQuery, 'all', 1, MAX_RESULTS_PER_CATEGORY), { data: [] }) : Promise.resolve({ data: [] }),
          canViewPurchaseInvoices ? safe(api.getPurchaseInvoices(debouncedQuery, 'all', 1, MAX_RESULTS_PER_CATEGORY), { data: [] }) : Promise.resolve({ data: [] }),
          canViewPayments ? safe(api.getPayments(undefined, undefined, undefined, undefined, debouncedQuery, 1, MAX_RESULTS_PER_CATEGORY), []) : Promise.resolve([]),
          canViewVendors ? safe(api.getVendors(debouncedQuery, 1, MAX_RESULTS_PER_CATEGORY), { data: [] }) : Promise.resolve({ data: [] }),
          canViewMedicalReps ? safe(api.getMRs(debouncedQuery, undefined, 1, MAX_RESULTS_PER_CATEGORY), []) : Promise.resolve([]),
          canViewManufacturing ? safe(api.getBatchProductions(1, 20, debouncedQuery), { data: [] }) : Promise.resolve({ data: [] }),
          canViewProcurement ? safe(api.getGoodsReceivedNotes({ search: debouncedQuery, status: 'all', page: 1, limit: 20 }), { items: [] }) : Promise.resolve({ items: [] }),
          canViewDispatches ? safe(api.getDispatches('all', debouncedQuery, 1, 20), { items: [] }) : Promise.resolve({ items: [] }),
          canViewSalesReturns ? safe(api.getSalesReturns('all', 1, 20, debouncedQuery), { items: [] }) : Promise.resolve({ items: [] }),
          canViewAudit ? safe(api.getAuditLogs(debouncedQuery, 1, 10), { logs: [] }) : Promise.resolve({ logs: [] }),
          canViewProcurement ? safe(api.getPurchaseOrders(debouncedQuery, 20), []) : Promise.resolve([])
        ]);

        if (!active || requestId !== requestSequence.current) return;

        // Keep the rendered result set bounded even when a legacy endpoint returns
        // more rows than the newer paginated search endpoints.
        const extract = (res: unknown) => extractItems(res, MAX_RESULTS_PER_CATEGORY);
        const routes = APP_ROUTES.filter(r =>
          r.title.toLowerCase().includes(debouncedQuery.toLowerCase()) &&
          (!r.permission || permRef.current.can(r.permission))
        ).map(r => ({ ...r, _type: 'route' as const, name: r.title }));

        const newSections: SearchSection[] = [];
        if (routes.length > 0) newSections.push({ title: 'NAVIGATION', data: routes });

        const cList = extract(customers).map((c) => ({ ...c, _type: 'customer' as const }));
        if (cList.length > 0) newSections.push({ title: 'CUSTOMERS', data: cList });

        const vList = extract(vendors).map((v) => ({ ...v, _type: 'vendor' as const }));
        if (vList.length > 0) newSections.push({ title: 'VENDORS', data: vList });

        const pList = extract(products).map((p) => ({ ...p, _type: 'product' as const }));
        if (pList.length > 0) newSections.push({ title: 'PRODUCTS', data: pList });

        const siList = extract(salesInvoices).map((si) => ({ ...si, _type: 'sale_invoice' as const }));
        if (siList.length > 0) newSections.push({ title: 'SALES INVOICES', data: siList });

        const piList = extract(purchaseInvoices).map((pi) => ({ ...pi, _type: 'purchase_invoice' as const }));
        if (piList.length > 0) newSections.push({ title: 'PURCHASE INVOICES', data: piList });

        const payList = extract(payments).map((pay) => ({ ...pay, _type: 'payment' as const }));
        if (payList.length > 0) newSections.push({ title: 'PAYMENTS', data: payList });

        const mrList = extract(mrs).map((mr) => ({ ...mr, _type: 'mr' as const }));
        if (mrList.length > 0) newSections.push({ title: 'MEDICAL REPRESENTATIVES', data: mrList });

        const batchList = extract(batches).map((batch) => ({ ...batch, _type: 'batch' as const }));
        if (batchList.length > 0) newSections.push({ title: 'MANUFACTURING BATCHES', data: batchList });

        const grnList = extract(grns).map((grn) => ({ ...grn, _type: 'grn' as const }));
        if (grnList.length > 0) newSections.push({ title: 'GOODS RECEIVED NOTES', data: grnList });

        const dispatchList = extract(dispatches).map((dispatch) => ({ ...dispatch, _type: 'dispatch' as const }));
        if (dispatchList.length > 0) newSections.push({ title: 'DISPATCHES', data: dispatchList });

        const salesReturnList = extract(salesReturns).map((salesReturn) => ({ ...salesReturn, _type: 'salesReturn' as const }));
        if (salesReturnList.length > 0) newSections.push({ title: 'SALES RETURNS', data: salesReturnList });

        const auditList = extract(auditLogs).map((log) => ({ ...log, _type: 'audit' as const }));
        if (auditList.length > 0) newSections.push({ title: 'AUDIT RECORDS', data: auditList });

        const purchaseOrderList = extract(purchaseOrders).map((purchaseOrder) => ({ ...purchaseOrder, _type: 'purchaseOrder' as const }));
        if (purchaseOrderList.length > 0) newSections.push({ title: 'PURCHASE ORDERS', data: purchaseOrderList });

        setSections(newSections);
        if (failedRequests > 0) {
          setSearchError('Some search categories could not be loaded. Showing the results that are available.');
        }
      } catch (err) {
        if (active && requestId === requestSequence.current) {
          console.error('Global search error:', err);
          setSearchError('Search could not be completed. Please try again.');
          setSections([]);
        }
      } finally {
        if (active && requestId === requestSequence.current) setLoading(false);
      }
    };

    searchAll();
    return () => {
      active = false;
      if (requestSequence.current === requestId) requestSequence.current += 1;
    };
  }, [debouncedQuery, visible, canViewCustomers, canViewProducts, canViewSalesInvoices, canViewPurchaseInvoices, canViewPayments, canViewVendors, canViewMedicalReps, canViewManufacturing, canViewProcurement, canViewDispatches, canViewSalesReturns, canViewAudit, permRef, perm.permissions]);

  const handleSelect = (item: SearchItem) => {
    onClose();
    const target = searchTarget(item);
    if (target) router.push(target as Parameters<typeof router.push>[0]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.backdrop}>
        <View style={styles.panel} accessibilityViewIsModal={true}>
          
          <View style={styles.searchRow}>
            <Ionicons name="search" size={20} color={colors.text.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search customers, products, invoices, batches, GRNs, dispatches, returns, purchase orders, audit..."
              accessibilityLabel="Search workspace"
              placeholderTextColor={colors.text.muted}
              value={query}
              onChangeText={(value: string) => {
                if (value.length <= MAX_SEARCH_LENGTH) setQuery(value);
                else setSearchError(`Search is limited to ${MAX_SEARCH_LENGTH} characters.`);
              }}
              maxLength={MAX_SEARCH_LENGTH}
              autoFocus
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search query">
                <Ionicons name="close-circle" size={20} color={colors.text.muted} />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={onClose} style={styles.escButton} accessibilityRole="button" accessibilityLabel="Close search">
              <Text style={styles.escText}>ESC</Text>
            </TouchableOpacity>
          </View>

          {searchError ? (
            <View style={styles.errorRow}>
              <Text accessibilityRole="alert" style={styles.errorText}>{searchError}</Text>
            </View>
          ) : null}
          {loading ? (
            <View style={styles.stateBlock}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.stateHint}>Searching across your workspace…</Text>
            </View>
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(item, index) => item._id || String(index)}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                query.trim() ? (
                  <View style={styles.stateBlock}>
                    <Text style={styles.emptyTitle}>No results found for "{query}"</Text>
                    <Text style={styles.stateHintTight}>Try a customer, product, invoice, payment, batch, GRN, dispatch, sales return, purchase order, audit event, or page name.</Text>
                  </View>
                ) : null
              }
              renderSectionHeader={({ section: { title } }) => (
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{title.toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase())}</Text>
                </View>
              )}
              renderItem={({ item }: { item: SearchItem }) => {
                let icon: string = 'cube';
                let label = 'Result';
                let title: string = item.name || item.companyName || item.invoiceNumber || item.invoiceNo || item.receiptNo || item.action || item.poNo || '';
                
                if (item._type === 'route') { icon = item.icon ?? 'cube'; label = 'Navigation'; title = item.name ?? ''; }
                else if (item._type === 'customer') { icon = 'people'; label = 'Customer'; }
                else if (item._type === 'vendor') { icon = 'business'; label = 'Vendor'; }
                else if (item._type === 'product') { icon = 'cube'; label = 'Product'; }
                else if (item._type === 'sale_invoice') { icon = 'document-text'; label = 'Sales invoice'; }
                else if (item._type === 'purchase_invoice') { icon = 'document-text'; label = 'Purchase invoice'; }
                else if (item._type === 'payment') { icon = 'cash'; label = 'Payment'; }
                else if (item._type === 'mr') { icon = 'people-circle'; label = 'Medical rep'; }
                else if (item._type === 'batch') { icon = 'hammer'; label = 'Manufacturing batch'; title = item.batchNo ?? ''; }
                else if (item._type === 'grn') { icon = 'receipt'; label = 'Goods received note'; title = item.grnNo ?? ''; }
                else if (item._type === 'dispatch') { icon = 'cube'; label = 'Dispatch'; title = item.dispatchNo ?? ''; }
                else if (item._type === 'salesReturn') { icon = 'return-up-back'; label = 'Sales return'; title = item.returnNo ?? ''; }
                else if (item._type === 'audit') { icon = 'shield-checkmark'; label = 'Audit record'; title = item.action ?? ''; }
                else if (item._type === 'purchaseOrder') { icon = 'cart'; label = 'Purchase order'; title = item.poNo ?? ''; }
                
                return (
                  <TouchableOpacity
                    style={styles.resultRow}
                    onPress={() => handleSelect(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}: ${title}`}
                  >
                    <View style={styles.resultIcon}>
                      <Ionicons name={icon as React.ComponentProps<typeof Ionicons>['name']} size={16} color={colors.primary} />
                    </View>
                    <View style={styles.resultText}>
                      <Text style={styles.resultTitle}>{title}</Text>
                      <Text style={styles.resultLabel}>{label}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.border} />
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: 60,
  },
  panel: {
    width: '90%',
    maxWidth: 600,
    maxHeight: '80%',
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    ...Shadows.modal,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchInput: {
    flex: 1,
    height: 40,
    marginLeft: Spacing.md,
    borderWidth: 0,
    backgroundColor: 'transparent',
    ...Typography.body,
    color: colors.text.primary,
  },
  escButton: { marginLeft: Spacing.lg, padding: Spacing.xs },
  escText: { ...Typography.caption, color: colors.text.secondary },
  errorRow: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  errorText: { ...Typography.caption, color: colors.warning },
  stateBlock: { padding: Spacing.xxxl, alignItems: 'center' },
  stateHint: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm },
  stateHintTight: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  emptyTitle: { ...Typography.body, color: colors.text.primary, ...Semibold },
  listContent: { padding: Spacing.lg },
  sectionHeader: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xs,
    marginTop: Spacing.xs,
  },
  sectionTitle: { ...Typography.caption, color: colors.text.muted },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.bg.secondary,
  },
  resultIcon: {
    width: 28,
    height: 28,
    borderRadius: Radius.sm,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  resultText: { flex: 1 },
  resultTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  resultLabel: { ...Typography.caption, color: colors.text.muted },
});
