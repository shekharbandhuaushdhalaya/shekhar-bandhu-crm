import React, { useState, useEffect, useRef } from 'react';
import { View, Modal, StyleSheet, SectionList, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppText as Text } from './AppText';
import { AppTextInput as TextInput } from './AppTextInput';
import { useTheme } from '../utils/themeContext';
import { usePermission } from '../utils/permissions';
import { LightColors, Typography, Spacing, Radius, Shadows } from '../constants/theme';
import { APP_ROUTES } from '../constants/routes';
import { api } from '../utils/api';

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



export function GlobalSearchModal({ visible, onClose }: Props) {
  const { colors } = useTheme();
  const router = useRouter();
  const perm = usePermission();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounceValue(query, 500);
  const [sections, setSections] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const MAX_SEARCH_LENGTH = 100;
  const MAX_RESULTS_PER_CATEGORY = 20;
  const requestSequence = useRef(0);
  const canViewCustomers = perm.can('customer:view');
  const canViewProducts = perm.can('product:view');
  const canViewSalesInvoices = perm.can('invoice:view');
  const canViewPurchaseInvoices = perm.can('invoice:view');
  const canViewPayments = perm.can('payment:view');
  const canViewVendors = perm.can('vendor:view');
  const canViewMedicalReps = perm.can('mr:view');
  const canViewManufacturing = perm.can('manufacturing:view');
  const canViewProcurement = perm.can('vendor:view');
  const canViewDispatches = perm.can('dispatch:view');
  const canViewSalesReturns = perm.can('salesreturn:view');
  const canViewAudit = perm.can('audit:view');

  useEffect(() => {
    if (visible) {
      setQuery('');
      setSections([]);
      setSearchError('');
    }
    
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
      const safe = (request: Promise<any>, fallback: any) => request.catch(() => {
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
        const extract = (res: any) => (Array.isArray(res) ? res : res?.data || res?.items || res?.logs || []).slice(0, MAX_RESULTS_PER_CATEGORY);
        const routes = APP_ROUTES.filter(r =>
          r.title.toLowerCase().includes(debouncedQuery.toLowerCase()) &&
          (!r.permission || perm.can(r.permission))
        ).map(r => ({ ...r, _type: 'route', name: r.title }));

        const newSections = [];
        if (routes.length > 0) newSections.push({ title: 'NAVIGATION', data: routes });

        const cList = extract(customers).map((c: any) => ({ ...c, _type: 'customer' }));
        if (cList.length > 0) newSections.push({ title: 'CUSTOMERS', data: cList });

        const vList = extract(vendors).map((v: any) => ({ ...v, _type: 'vendor' }));
        if (vList.length > 0) newSections.push({ title: 'VENDORS', data: vList });

        const pList = extract(products).map((p: any) => ({ ...p, _type: 'product' }));
        if (pList.length > 0) newSections.push({ title: 'PRODUCTS', data: pList });

        const siList = extract(salesInvoices).map((si: any) => ({ ...si, _type: 'sale_invoice' }));
        if (siList.length > 0) newSections.push({ title: 'SALES INVOICES', data: siList });

        const piList = extract(purchaseInvoices).map((pi: any) => ({ ...pi, _type: 'purchase_invoice' }));
        if (piList.length > 0) newSections.push({ title: 'PURCHASE INVOICES', data: piList });

        const payList = extract(payments).map((pay: any) => ({ ...pay, _type: 'payment' }));
        if (payList.length > 0) newSections.push({ title: 'PAYMENTS', data: payList });

        const mrList = extract(mrs).map((mr: any) => ({ ...mr, _type: 'mr' }));
        if (mrList.length > 0) newSections.push({ title: 'MEDICAL REPRESENTATIVES', data: mrList });

        const batchList = extract(batches).map((batch: any) => ({ ...batch, _type: 'batch' }));
        if (batchList.length > 0) newSections.push({ title: 'MANUFACTURING BATCHES', data: batchList });

        const grnList = extract(grns).map((grn: any) => ({ ...grn, _type: 'grn' }));
        if (grnList.length > 0) newSections.push({ title: 'GOODS RECEIVED NOTES', data: grnList });

        const dispatchList = extract(dispatches).map((dispatch: any) => ({ ...dispatch, _type: 'dispatch' }));
        if (dispatchList.length > 0) newSections.push({ title: 'DISPATCHES', data: dispatchList });

        const salesReturnList = extract(salesReturns).map((salesReturn: any) => ({ ...salesReturn, _type: 'salesReturn' }));
        if (salesReturnList.length > 0) newSections.push({ title: 'SALES RETURNS', data: salesReturnList });

        const auditList = extract(auditLogs).map((log: any) => ({ ...log, _type: 'audit' }));
        if (auditList.length > 0) newSections.push({ title: 'AUDIT RECORDS', data: auditList });

        const purchaseOrderList = extract(purchaseOrders).map((purchaseOrder: any) => ({ ...purchaseOrder, _type: 'purchaseOrder' }));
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
  }, [debouncedQuery, visible, canViewCustomers, canViewProducts, canViewSalesInvoices, canViewPurchaseInvoices, canViewPayments, canViewVendors, canViewMedicalReps, canViewManufacturing, canViewProcurement, canViewDispatches, canViewSalesReturns, canViewAudit, perm.permissions]);

  const handleSelect = (item: any) => {
    onClose();
    if (item._type === 'route') router.push((item.params ? { pathname: item.path, params: item.params } : item.path) as any);
    else if (item._type === 'customer') router.push({ pathname: '/parties/customers', params: { search: item.name || item.companyName } });
    else if (item._type === 'vendor') router.push({ pathname: '/parties/vendors', params: { search: item.name || item.companyName } });
    else if (item._type === 'product') router.push({ pathname: '/products', params: { search: item.name } });
    else if (item._type === 'sale_invoice') router.push({ pathname: '/invoices/sale', params: { search: item.invoiceNumber || item.invoiceNo } });
    else if (item._type === 'purchase_invoice') router.push({ pathname: '/invoices/purchase', params: { search: item.invoiceNumber || item.invoiceNo } });
    else if (item._type === 'payment') router.push({ pathname: '/payments', params: { search: item.receiptNo || item.receiptNumber } });
    else if (item._type === 'mr') router.push({ pathname: '/medicalreps', params: { search: item.name } });
    else if (item._type === 'batch') router.push({ pathname: '/manufacturing', params: { tab: 'batches', search: item.batchNo } });
    else if (item._type === 'grn') router.push({ pathname: '/grn', params: { search: item.grnNo, status: 'all' } });
    else if (item._type === 'dispatch') router.push({ pathname: '/inventorydispatch', params: { search: item.dispatchNo, allDates: '1' } });
    else if (item._type === 'salesReturn') router.push({ pathname: '/sales-returns', params: { returnId: item._id } });
    else if (item._type === 'audit') router.push({ pathname: '/audit', params: { search: item.description || item.action } });
    else if (item._type === 'purchaseOrder') router.push({ pathname: '/purchase-orders', params: { search: item.poNo, poId: item._id } });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-start', alignItems: 'center', paddingTop: 60 }}>
        <View 
          style={{ width: '90%', maxWidth: 600, backgroundColor: colors.bg.card, borderRadius: Radius.lg, maxHeight: '80%', ...Shadows.modal }}
          accessibilityViewIsModal={true}
        >
          
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Ionicons name="search" size={20} color={colors.text.muted} />
            <TextInput
              style={{ flex: 1, marginLeft: 10, ...Typography.body, color: colors.text.primary, height: 40, borderWidth: 0, backgroundColor: 'transparent' }}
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
            <TouchableOpacity onPress={onClose} style={{ marginLeft: Spacing.md, padding: Spacing.xs }} accessibilityRole="button" accessibilityLabel="Close search">
              <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.secondary }}>ESC</Text>
            </TouchableOpacity>
          </View>

          {searchError ? (
            <View style={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.sm }}>
              <Text accessibilityRole="alert" style={{ ...Typography.caption, color: colors.warning }}>{searchError}</Text>
            </View>
          ) : null}
          {loading ? (
            <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm }}>Searching across your workspace…</Text>
            </View>
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(item, index) => item._id || String(index)}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: Spacing.md }}
              ListEmptyComponent={
                query.trim() ? (
                  <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
                    <Text style={{ ...Typography.body, color: colors.text.primary, fontWeight: '600' }}>No results found for "{query}"</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs }}>Try a customer, product, invoice, payment, batch, GRN, dispatch, sales return, purchase order, audit event, or page name.</Text>
                  </View>
                ) : null
              }
              renderSectionHeader={({ section: { title } }) => (
                <View style={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.xs, marginTop: Spacing.xs }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.muted }}>{title.toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase())}</Text>
                </View>
              )}
              renderItem={({ item }) => {
                let icon = 'cube';
                let label = 'Result';
                let title = item.name || item.companyName || item.invoiceNumber || item.invoiceNo || item.receiptNo || item.action || item.poNo;
                
                if (item._type === 'route') { icon = item.icon; label = 'Navigation'; title = item.name; }
                else if (item._type === 'customer') { icon = 'people'; label = 'Customer'; }
                else if (item._type === 'vendor') { icon = 'business'; label = 'Vendor'; }
                else if (item._type === 'product') { icon = 'cube'; label = 'Product'; }
                else if (item._type === 'sale_invoice') { icon = 'document-text'; label = 'Sales Invoice'; }
                else if (item._type === 'purchase_invoice') { icon = 'document-text'; label = 'Purchase Invoice'; }
                else if (item._type === 'payment') { icon = 'cash'; label = 'Payment'; }
                else if (item._type === 'mr') { icon = 'people-circle'; label = 'Medical Rep'; }
                else if (item._type === 'batch') { icon = 'hammer'; label = 'Manufacturing Batch'; title = item.batchNo; }
                else if (item._type === 'grn') { icon = 'receipt'; label = 'Goods Received Note'; title = item.grnNo; }
                else if (item._type === 'dispatch') { icon = 'cube'; label = 'Dispatch'; title = item.dispatchNo; }
                else if (item._type === 'salesReturn') { icon = 'return-up-back'; label = 'Sales Return'; title = item.returnNo; }
                else if (item._type === 'audit') { icon = 'shield-checkmark'; label = 'Audit Record'; title = item.action; }
                else if (item._type === 'purchaseOrder') { icon = 'cart'; label = 'Purchase Order'; title = item.poNo; }
                
                return (
                  <TouchableOpacity
                    style={{ flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.bg.secondary }}
                    onPress={() => handleSelect(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}: ${title}`}
                  >
                    <View style={{ width: 28, height: 28, borderRadius: Radius.sm, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', marginRight: Spacing.sm }}>
                      <Ionicons name={icon as any} size={16} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{title}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{label}</Text>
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
