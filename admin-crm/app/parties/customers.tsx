import { formatDate, formatMoneyAuto, formatNumber } from '../../utils/format';
import { StatusPill, EmptyState, WorkspaceError, WorkspaceButton } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../components/AppTextInput';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Pressable, StyleSheet, RefreshControl, Modal, KeyboardAvoidingView, Platform, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Shadows, LightColors, Typography } from '../../constants/theme';
import { api, Customer, Invoice } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getAvatarColor } from '../../utils/avatar';

import { FIRM_DETAILS } from '../../constants/firm';
import { AddPaymentModal } from '../payments';
import { validateGstinWithState, formatPhoneWithCountryCode, toTitleCase } from '../../utils/gst';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useListState } from '../../utils/useListState';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { useLocalSearchParams, useRouter } from 'expo-router';


const GST_STATE_CODES: { [key: string]: string } = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory'
};

function CustomerDetailModal({
  customer, visible, onClose, onDeleted, onEdit
}: { customer: Customer | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const { user } = useAuth();
  const perm = usePermission();
  const canAccessCash = user?.canAccessCash ?? false;
  const canViewCustomerLedger = perm.can('payment:view');
  const canViewCustomerReturns = perm.can('salesreturn:view');

  const [customerOrders, setCustomerOrders] = React.useState<any[]>([]);
  const [customerLedger, setCustomerLedger] = React.useState<any>(null);
  const [customerReturns, setCustomerReturns] = React.useState<any[]>([]);
  const [loadingCustomer360, setLoadingCustomer360] = React.useState(false);
  const [customer360Error, setCustomer360Error] = React.useState('');
  const [customer360RefreshKey, setCustomer360RefreshKey] = React.useState(0);
  const customer360Request = React.useRef(0);

  React.useEffect(() => {
    const requestId = ++customer360Request.current;
    let active = true;
    if (!visible || !customer) {
      setCustomerOrders([]);
      setCustomerLedger(null);
      setCustomerReturns([]);
      setCustomer360Error('');
      setLoadingCustomer360(false);
      return () => { active = false; };
    }

    const fetchCustomer360 = async () => {
      setLoadingCustomer360(true);
      setCustomer360Error('');
      const jobs: Promise<any>[] = [
        api.getOrders(1, 25, customer._id),
        canViewCustomerLedger
          ? api.requestJson(`/payments/ledger/Customer/${encodeURIComponent(customer._id)}?page=1&limit=25`)
          : Promise.resolve(null),
        canViewCustomerReturns
          ? api.requestJson(`/sales-returns?customerId=${encodeURIComponent(customer._id)}&page=1&limit=25`)
          : Promise.resolve(null),
      ];
      const results = await Promise.allSettled(jobs);
      if (!active || requestId !== customer360Request.current) return;

      const failures: string[] = [];
      if (results[0].status === 'fulfilled') {
        const result = results[0].value;
        setCustomerOrders(Array.isArray(result) ? result : (result?.data || []));
      } else {
        failures.push('orders');
      }
      if (results[1].status === 'fulfilled') {
        setCustomerLedger(results[1].value);
      } else {
        setCustomerLedger(null);
        failures.push('financial ledger');
      }
      if (results[2].status === 'fulfilled') {
        const result = results[2].value;
        setCustomerReturns(Array.isArray(result) ? result : (result?.items || []));
      } else {
        setCustomerReturns([]);
        failures.push('sales returns');
      }
      setCustomer360Error(failures.length ? `Some customer records could not be loaded: ${failures.join(', ')}. Refresh the customer record and try again.` : '');
      setLoadingCustomer360(false);
    };

    void fetchCustomer360().catch(() => {
      if (active && requestId === customer360Request.current) {
        setCustomer360Error('Customer activity could not be loaded. Please retry.');
        setLoadingCustomer360(false);
      }
    });
    return () => {
      active = false;
      customer360Request.current += 1;
    };
  }, [visible, customer?._id, canViewCustomerLedger, canViewCustomerReturns, customer360RefreshKey]);

  const getOrderStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return colors.danger;
      case 'processing': return colors.warning;
      case 'shipped': return colors.primary;
      case 'delivered': return colors.success;
      default: return colors.primary;
    }
  };

  if (!customer) return null;

  const handleDelete = async () => {
    try {
      const success = await api.deleteCustomer(customer._id);
      if (success) {
        onDeleted();
        onClose();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to delete customer', 'error');
    }
  };

  const isCash = !customer.gstin || !customer.gstin.trim();
  const billing = customer.billingAddress || { street: '', city: '', pin: '', state: '' };
  const shipping = customer.shippingAddress || { street: '', city: '', pin: '', state: '' };
  const customerTimeline = [
    ...customerOrders.flatMap((row: any) => [
      { id: `order-${row._id}`, date: row.createdAt, title: 'Sales order', reference: row.orderNo || String(row._id || '').slice(-8).toUpperCase(), detail: row.status || 'Status unavailable', amount: Number(row.totalAmount || 0), route: row._id ? `/sales-workspace?tab=orders&viewOrderId=${encodeURIComponent(row._id)}` : null },
      ...(row.challans || []).map((challan: any) => ({ id: `challan-${challan._id}`, date: challan.date || challan.createdAt, title: 'Sale challan', reference: challan.challanNo || String(challan._id || '').slice(-8).toUpperCase(), detail: challan.inventoryPostingStatus || challan.status || 'Status unavailable', amount: Number(challan.totalAmount || 0), route: challan._id ? `/sales-workspace?tab=challans&viewChallanId=${encodeURIComponent(challan._id)}` : '/sales-workspace?tab=challans' })),
      ...(row.invoices || []).map((invoice: any) => ({ id: `invoice-${invoice._id}`, date: invoice.date || invoice.createdAt, title: 'Sales invoice', reference: invoice.invoiceNo || String(invoice._id || '').slice(-8).toUpperCase(), detail: invoice.isFinalized ? (invoice.status || 'Finalized') : 'Draft', amount: Number(invoice.nettTotal || invoice.amount || 0), route: invoice.invoiceNo ? `/invoices/sale?search=${encodeURIComponent(invoice.invoiceNo)}` : '/invoices/sale' })),
      ...(row.dispatches || []).map((dispatch: any) => ({ id: `dispatch-${dispatch._id}`, date: dispatch.deliveredAt || dispatch.createdAt, title: 'Dispatch', reference: dispatch.dispatchNo || String(dispatch._id || '').slice(-8).toUpperCase(), detail: dispatch.status || 'Status unavailable', amount: 0, route: dispatch._id ? `/inventorydispatch?search=${encodeURIComponent(dispatch.dispatchNo || '')}&viewDispatchId=${encodeURIComponent(dispatch._id)}` : '/inventorydispatch' })),
    ]),
    ...(customerLedger?.entries || []).map((row: any) => ({ id: `ledger-${row.id}`, date: row.date, title: row.documentType || 'Ledger entry', reference: row.documentNo || '', detail: row.debit > 0 ? 'Debit' : 'Credit', amount: Number(row.debit || row.credit || 0), route: row.sourceType === 'payment' ? `/payments?paymentId=${encodeURIComponent(row.id)}` : row.sourceType === 'credit-note' || row.sourceType === 'debit-note' ? `/credit-notes?noteId=${encodeURIComponent(row.id)}` : row.sourceType === 'invoice' && row.documentNo ? `/invoices/sale?search=${encodeURIComponent(row.documentNo)}` : '/payments' })),
    ...customerReturns.map((row: any) => ({ id: `return-${row._id}`, date: row.createdAt, title: 'Sales return', reference: row.returnNo || String(row._id || '').slice(-8).toUpperCase(), detail: row.status || 'Status unavailable', amount: Number(row.totalAmount || 0), route: row._id ? `/sales-returns?returnId=${encodeURIComponent(row._id)}` : '/sales-returns' })),
  ].filter((event: any) => event.date && Number.isFinite(new Date(event.date).getTime()))
    .filter((event: any, index: number, events: any[]) => events.findIndex(candidate => candidate.id === event.id) === index)
    .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 20);

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={visible} onRequestClose={onClose}>
      <View style={styles.modalContainer}>
        <PageHeader 
          title="Customer Details" 
          breadcrumbs={[{ label: 'Customers', onPress: onClose }, { label: customer.company || customer.name || 'Details' }]}
          backButton={onClose}
          style={{ paddingHorizontal: Spacing.lg, paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary }}
        />

        <ScrollView contentContainerStyle={{ padding: Spacing.lg }}>
          <View style={styles.profileHeader}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>{(customer.company || customer.name || 'C').charAt(0)}</Text>
            </View>
            <Text style={styles.profileName}>{customer.company || customer.name || 'N/A'}</Text>
            {customer.company && customer.name ? (
              <Text style={styles.profileCompany}>{`Contact: ${customer.name}`}</Text>
            ) : null}

            {customer.customerSegment === 'doctor' ? (
              <View style={[styles.gstinBadge, { backgroundColor: colors.primary + '18', borderColor: colors.primary + '30', borderWidth: 1, marginTop: Spacing.sm, alignSelf: 'center' }]}>
                <Ionicons name="medical" size={11} color={colors.primary} />
                <Text style={[styles.gstinText, { ...Typography.caption, color: colors.primary }]}>Doctor / Healthcare Professional</Text>
              </View>
            ) : isCash ? (
              <View style={[styles.gstinBadge, { backgroundColor: colors.warning + '18', borderColor: colors.warning + '30', borderWidth: 1, marginTop: Spacing.sm, alignSelf: 'center' }]}>
                <Ionicons name="cash" size={11} color={colors.warning} />
                <Text style={[styles.gstinText, { ...Typography.caption, color: colors.warning }]}>Cash Customer</Text>
              </View>
            ) : (
              <View style={[styles.gstinBadge, { backgroundColor: colors.primary + '18', borderColor: colors.primary + '30', borderWidth: 1, marginTop: Spacing.sm, alignSelf: 'center' }]}>
                <Ionicons name="business" size={11} color={colors.primary} />
                <Text style={[styles.gstinText, { ...Typography.caption, color: colors.primary }]}>GST Customer</Text>
              </View>
            )}
          </View>

          <View style={styles.infoGrid}>
            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>General Profile</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="person" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Contact Person</Text>
                <Text style={styles.infoValue}>{customer.contactPerson || customer.name || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="call" size={16} color={colors.success} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Phone Number</Text>
                <Text style={styles.infoValue}>{customer.phone || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="mail" size={16} color={colors.info} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Email</Text>
                <Text style={styles.infoValue}>{customer.email || 'N/A'}</Text>
              </View>
            </View>

            {!isCash && (
              <>
                <View style={styles.infoSectionHeader}>
                  <Text style={styles.infoSectionTitle}>Tax & Statutory Information</Text>
                </View>
                <View style={styles.infoItem}>
                  <Ionicons name="finger-print" size={16} color={colors.primary} style={styles.infoIcon} />
                  <View>
                    <Text style={styles.infoLabel}>GSTIN</Text>
                    <Text style={styles.infoValue}>{customer.gstin || 'Not Provided'}</Text>
                  </View>
                </View>
                <View style={styles.infoItem}>
                  <Ionicons name="card" size={16} color={colors.warning} style={styles.infoIcon} />
                  <View>
                    <Text style={styles.infoLabel}>PAN (Extracted)</Text>
                    <Text style={styles.infoValue}>{customer.pan || 'N/A'}</Text>
                  </View>
                </View>
                <View style={styles.infoItem}>
                  <Ionicons name="map" size={16} color={colors.info} style={styles.infoIcon} />
                  <View>
                    <Text style={styles.infoLabel}>Place of Supply (GST)</Text>
                    <Text style={styles.infoValue}>{customer.placeOfSupply || customer.state || 'N/A'}</Text>
                  </View>
                </View>
              </>
            )}

            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Billing Address</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="location" size={16} color={colors.text.muted} style={styles.infoIcon} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Address</Text>
                <Text style={styles.infoValue} numberOfLines={3}>
                  {billing.street || '—'}{'\n'}
                  {billing.city ? `${billing.city} ` : ''}
                  {billing.pin ? `- ${billing.pin}` : ''}
                  {billing.state ? `, ${billing.state}` : ''}
                </Text>
              </View>
            </View>

            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Shipping Address</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="location-outline" size={16} color={colors.text.muted} style={styles.infoIcon} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Address</Text>
                {customer.shippingSameAsBilling ? (
                  <Text style={[styles.infoValue, { fontStyle: 'italic', color: colors.text.muted }]}>
                    Same as Billing Address
                  </Text>
                ) : (
                  <Text style={styles.infoValue} numberOfLines={3}>
                    {shipping.street || '—'}{'\n'}
                    {shipping.city ? `${shipping.city} ` : ''}
                    {shipping.pin ? `- ${shipping.pin}` : ''}
                    {shipping.state ? `, ${shipping.state}` : ''}
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Outstanding Balances & Terms</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="cash" size={16} color={colors.success} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Invoice Balance (GST) {customer.recordTracking !== 'cash_ledger' ? '⭐ (Active Ledger)' : ''}</Text>
                <Text style={[styles.infoValue, { color: customer.regularBalance > 0 ? colors.success : colors.text.muted }]}>
                  ₹{formatNumber(customer.regularBalance, { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            </View>

            <View style={styles.infoItem}>
              <Ionicons name="wallet-outline" size={16} color={colors.warning} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Challan Balance (Cash/No GST) {customer.recordTracking === 'cash_ledger' ? '⭐ (Active Ledger)' : ''}</Text>
                <Text style={[styles.infoValue, { color: (customer.cashBalance || 0) > 0 ? colors.warning : colors.text.muted }]}>
                  ₹{formatNumber((customer.cashBalance || 0), { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            </View>

            <View style={styles.infoItem}>
              <Ionicons name="ribbon" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Sales Volume & Payment Terms</Text>
                <Text style={styles.infoValue}>₹{formatNumber(customer.salesVolume)} | {customer.paymentTerms || 'Net 30'}</Text>
              </View>
            </View>

          </View>

          {/* Storefront E-Commerce Order History */}
          <View style={{ marginTop: 20 }}>
            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Sales Order History</Text>
            </View>

            {loadingCustomer360 ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
            ) : customerOrders.length === 0 ? (
              <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginVertical: Spacing.sm, fontStyle: 'italic' }}>
                No Sales Orders found for this customer.
              </Text>
            ) : (
              <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
                {customerOrders.map((o) => (
                  <View key={o._id} style={{
                    backgroundColor: colors.bg.secondary,
                    borderRadius: Radius.sm,
                    padding: 12,
                    borderLeftWidth: 3,
                    borderLeftColor: getOrderStatusColor(o.status),
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                        #{o._id.substring(o._id.length - 8).toUpperCase()}
                      </Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>
                        Date: {formatDate(o.createdAt)}  |  Amt: ₹{o.totalAmount}
                      </Text>
                    </View>
                    <View style={{
                      backgroundColor: getOrderStatusColor(o.status) + '15',
                      paddingHorizontal: Spacing.sm,
                      paddingVertical: Spacing.xs,
                      borderRadius: Radius.xs,
                      borderWidth: 1,
                      borderColor: getOrderStatusColor(o.status)
                    }}>
                      <Text style={{ ...Typography.eyebrow, color: getOrderStatusColor(o.status) }}>
                        {o.status}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          {customer360Error ? (
            <View style={{ marginTop: 12, gap: Spacing.sm }}>
              <Text accessibilityRole="alert" style={{ ...Typography.bodySm, color: colors.danger }}>{customer360Error}</Text>
              <TouchableOpacity
                onPress={() => setCustomer360RefreshKey(value => value + 1)}
                accessibilityRole="button"
                accessibilityLabel="Retry loading customer activity"
                style={{ alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: 12, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}
              >
                <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry customer activity</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {canViewCustomerLedger ? (
            <View style={{ marginTop: 20 }}>
              <View style={styles.infoSectionHeader}>
                <Text style={styles.infoSectionTitle}>Financial Position</Text>
              </View>
              {loadingCustomer360 ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
              ) : customerLedger ? (
                <View style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: 14, marginTop: Spacing.sm, gap: Spacing.sm }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Opening balance</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>₹{formatNumber(Number(customerLedger.openingBalance || 0))}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Finalized invoices (debit)</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>₹{formatNumber(Number(customerLedger.periodDebit || 0))}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Receipts / credits</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}>₹{formatNumber(Number(customerLedger.periodCredit || 0))}</Text>
                  </View>
                  <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>Closing balance</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>₹{formatNumber(Number(customerLedger.closingBalance || 0))}</Text>
                  </View>
                  <Text style={{ ...Typography.caption, color: colors.text.muted }}>Read-only posted ledger. Cash entries follow the user's existing cash-access permission.</Text>
                  {(customerLedger.entries || []).slice(-8).reverse().map((entry: any) => (
                    <View key={entry.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 7, flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{entry.documentType} · {entry.documentNo || '—'}</Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted }}>{entry.date ? formatDate(entry.date) : 'Date unavailable'}</Text>
                      </View>
                      <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>₹{formatNumber(Number(entry.debit || entry.credit || 0))}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginVertical: Spacing.sm }}>Financial ledger is unavailable or has no posted activity.</Text>
              )}
            </View>
          ) : null}

          <View style={{ marginTop: 20 }}>
            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Recent Activity Timeline</Text>
            </View>
            {loadingCustomer360 ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
            ) : customerTimeline.length === 0 ? (
              <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginVertical: Spacing.sm }}>No dated customer activity is available in the records you can access.</Text>
            ) : (
              <View style={{ marginTop: Spacing.sm, gap: 10 }}>
                {customerTimeline.map((event: any) => (
                  <TouchableOpacity
                    key={event.id}
                    disabled={!event.route}
                    onPress={() => event.route && router.push(event.route as any)}
                    accessibilityRole={event.route ? 'button' : undefined}
                    accessibilityLabel={event.route ? `Open ${event.title} workspace for ${event.reference}` : undefined}
                    style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', opacity: event.route ? 1 : 0.82 }}
                  >
                    <View style={{ width: 8, height: 8, borderRadius: Radius.xs, marginTop: 6, backgroundColor: colors.primary }} />
                    <View style={{ flex: 1, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{event.title} · {event.reference}</Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted }}>{formatDate(event.date)}</Text>
                      </View>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 2 }}>{event.detail}{event.amount > 0 ? ` · ₹${formatNumber(event.amount)}` : ''}</Text>
                      {event.route ? <Text style={{ ...Typography.caption, color: colors.primary, marginTop: 3 }}>Open source workspace →</Text> : null}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          {canViewCustomerReturns ? (
            <View style={{ marginTop: 20 }}>
              <View style={styles.infoSectionHeader}>
                <Text style={styles.infoSectionTitle}>Sales Return History</Text>
              </View>
              {loadingCustomer360 ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
              ) : customerReturns.length === 0 ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginVertical: Spacing.sm, fontStyle: 'italic' }}>No sales returns found for this customer.</Text>
              ) : (
                <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
                  {customerReturns.map((row: any) => (
                    <View key={row._id} style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: 12, flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{row.returnNo || `Return ${String(row._id || '').slice(-8).toUpperCase()}`}</Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted }}>{row.createdAt ? formatDate(row.createdAt) : 'Date unavailable'}</Text>
                      </View>
                      <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>{String(row.status || 'unknown').toUpperCase()}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 12, marginTop: 24, marginBottom: Spacing.md }}>
            <TouchableOpacity style={styles.editBtn} onPress={onEdit}>
              <Ionicons name="create-outline" size={16} color={colors.onPrimary} />
              <Text style={styles.editBtnText}>Edit Details</Text>
            </TouchableOpacity>
            {perm.can('customer:delete') && (
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function AddEditCustomerModal({
  visible, onClose, onSaved, customer
}: { visible: boolean; onClose: () => void; onSaved: () => void; customer?: Customer | null }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [customerType, setCustomerType] = useState<'gst' | 'cash'>('gst');
  const [customerSegment, setCustomerSegment] = useState<'b2c' | 'b2b' | 'doctor'>('b2b');
  const [partySubType, setPartySubType] = useState<'individual' | 'retailer' | 'pharmacy' | 'distributor' | 'super_stockist' | 'wholesaler' | 'stockist' | 'hospital' | 'clinic' | 'institution' | 'doctor' | 'other'>('distributor');
  const [recordTracking, setRecordTracking] = useState<'invoice_ledger' | 'cash_ledger'>('invoice_ledger');
  const [company, setCompany] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [selectedDropdownTerm, setSelectedDropdownTerm] = useState('Net 30');
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);

  const standardTerms = ['Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90'];

  const handleDropdownTermChange = (value: string) => {
    setSelectedDropdownTerm(value);
    if (value !== 'Custom') {
      setPaymentTerms(value);
    } else {
      if (standardTerms.includes(paymentTerms)) {
        setPaymentTerms('');
      }
    }
  };

  // Billing Address
  const [billingStreet, setBillingStreet] = useState('');
  const [billingPin, setBillingPin] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingState, setBillingState] = useState('Maharashtra');

  // Shipping Address Same Checkbox
  const [shippingSameAsBilling, setShippingSameAsBilling] = useState(false);

  // Shipping Address
  const [shippingStreet, setShippingStreet] = useState('');
  const [shippingPin, setShippingPin] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingState, setShippingState] = useState('Maharashtra');

  // Balances
  const [regularBalance, setRegularBalance] = useState('');
  const [cashBalance, setCashBalance] = useState('');

  const [salesVolume, setSalesVolume] = useState('');

  const [loadingBillingPin, setLoadingBillingPin] = useState(false);
  const [loadingShippingPin, setLoadingShippingPin] = useState(false);
  const [loadingGst, setLoadingGst] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (customer) {
      setCustomerSegment(customer.customerSegment || 'b2b');
      setCustomerType(customer.customerSegment === 'b2c' ? 'cash' : customer.customerType || 'gst');
      setPartySubType(customer.partySubType || (customer.customerSegment === 'b2c' ? 'individual' : 'distributor'));
      setCompany(customer.company || '');
      setContactPerson(customer.contactPerson || customer.name || '');
      setPhone(customer.phone || '');
      setEmail(customer.email || '');
      setGstin(customer.gstin || '');
      setPan(customer.pan || '');
      setPlaceOfSupply(customer.placeOfSupply || customer.state || '');

      const currentTerms = customer.paymentTerms || 'Net 30';
      setPaymentTerms(currentTerms);
      if (standardTerms.includes(currentTerms)) {
        setSelectedDropdownTerm(currentTerms);
      } else {
        setSelectedDropdownTerm('Custom');
      }

      const billing = customer.billingAddress || { street: '', pin: '', city: '', state: '' };
      setBillingStreet(billing.street || '');
      setBillingPin(billing.pin || '');
      setBillingCity(billing.city || '');
      setBillingState(billing.state || 'Maharashtra');

      setShippingSameAsBilling(!!customer.shippingSameAsBilling);

      const shipping = customer.shippingAddress || { street: '', pin: '', city: '', state: '' };
      setShippingStreet(shipping.street || '');
      setShippingPin(shipping.pin || '');
      setShippingCity(shipping.city || '');
      setShippingState(shipping.state || 'Maharashtra');

      setRegularBalance(customer.regularBalance.toString());
      setCashBalance(customer.cashBalance ? customer.cashBalance.toString() : '0');
      setRecordTracking(customer.recordTracking || 'invoice_ledger');

      setSalesVolume(customer.salesVolume.toString());
    } else {
      setCustomerType('gst');
      setCustomerSegment('b2b');
      setPartySubType('distributor');
      setRecordTracking('invoice_ledger');
      setCompany('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setGstin('');
      setPan('');
      setPlaceOfSupply('');
      setPaymentTerms('Net 30');
      setSelectedDropdownTerm('Net 30');
      setShowTermsDropdown(false);
      setBillingStreet('');
      setBillingPin('');
      setBillingCity('');
      setBillingState('Maharashtra');
      setShippingSameAsBilling(false);
      setShippingStreet('');
      setShippingPin('');
      setShippingCity('');
      setShippingState('Maharashtra');
      setRegularBalance('');
      setCashBalance('');

      setSalesVolume('');
    }
  }, [customer, visible]);

  // GSTIN Changes -> Extract PAN and Place of Supply State
  const handleGstinChange = (val: string) => {
    setGstin(val);
    const cleaned = val.trim().toUpperCase();

    // PAN Extract (char 3 to 12)
    if (cleaned.length >= 12) {
      const panPart = cleaned.substring(2, 12);
      if (/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panPart)) {
        setPan(panPart);
      }
    }

    // Place of supply extract (char 1-2 state code)
    if (cleaned.length >= 2) {
      const stateCode = cleaned.substring(0, 2);
      const stateName = GST_STATE_CODES[stateCode];
      if (stateName) {
        setPlaceOfSupply(stateName);
      }
    }
  };

  const handleAutoFillGst = async () => {
    if (!gstin.trim()) {
      showToast('Please enter a GSTIN first.', 'error');
      return;
    }
    setLoadingGst(true);
    try {
      const data = await api.verifyGSTIN(gstin.trim());
      setCompany(data.companyName);
      setContactPerson(data.companyName.split('(')[0].trim());
      setBillingStreet(data.billingAddress);
      setBillingState(data.state);
      setPlaceOfSupply(data.placeOfSupply);

      if (gstin.length >= 12) {
        setPan(gstin.substring(2, 12).toUpperCase());
      }

      showToast('GSTIN verified & profile auto-filled!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Verification failed. Please check GSTIN format.', 'error');
    } finally {
      setLoadingGst(false);
    }
  };

  // Billing Pin Change Handler
  const handleBillingPinChange = async (val: string) => {
    setBillingPin(val);
    if (val.length === 6 && /^\d+$/.test(val)) {
      setLoadingBillingPin(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${val}`);
        const data = await res.json();
        if (data && data[0] && data[0].Status === 'Success') {
          const postOffice = data[0].PostOffice[0];
          const city = postOffice.District || postOffice.Name || '';
          const state = postOffice.State || 'Maharashtra';
          setBillingCity(city);
          setBillingState(state);

          if (shippingSameAsBilling) {
            setShippingCity(city);
            setShippingState(state);
            setShippingPin(val);
          }
        }
      } catch (err) {
        showToast('Could not look up the city and state for this PIN. Enter them manually.', 'warning');
      } finally {
        setLoadingBillingPin(false);
      }
    }
  };

  // Shipping Pin Change Handler
  const handleShippingPinChange = async (val: string) => {
    setShippingPin(val);
    if (val.length === 6 && /^\d+$/.test(val)) {
      setLoadingShippingPin(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${val}`);
        const data = await res.json();
        if (data && data[0] && data[0].Status === 'Success') {
          const postOffice = data[0].PostOffice[0];
          setShippingCity(postOffice.District || postOffice.Name || '');
          setShippingState(postOffice.State || 'Maharashtra');
        }
      } catch (err) {
        showToast('Could not look up the city and state for this PIN. Enter them manually.', 'warning');
      } finally {
        setLoadingShippingPin(false);
      }
    }
  };

  // Checkbox Change Handler
  const handleCheckboxChange = (checked: boolean) => {
    setShippingSameAsBilling(checked);
    if (checked) {
      setShippingStreet(billingStreet);
      setShippingPin(billingPin);
      setShippingCity(billingCity);
      setShippingState(billingState);
    }
  };

  const handleSave = async () => {
    if (customerSegment === 'doctor') { showToast('Doctor profiles are created and approved through the Medical Representative lifecycle.', 'success'); return; }
    const isCash = customerSegment === 'b2c' || customerType === 'cash';
    const primaryName = isCash ? contactPerson.trim() : company.trim();

    if (!primaryName) {
      setShowErrors(true);
      showToast(isCash ? 'Customer / Contact Name is required' : 'Company Name is required', 'error');
      return;
    }
    setShowErrors(false);

    if (!isCash && gstin.trim()) {
      const targetState = placeOfSupply.trim() || billingState.trim();
      const gstCheck = validateGstinWithState(gstin.trim(), targetState);
      if (!gstCheck.valid) {
        showToast(gstCheck.error ?? 'Unable to verify this GSTIN.', 'error');
        return;
      }
    }

    const payload = {
      name: contactPerson.trim() || company.trim(),
      company: isCash ? '' : company.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      customerType,
      recordTracking,
      gstin: isCash ? '' : gstin.trim().toUpperCase(),
      pan: isCash ? '' : pan.trim().toUpperCase(),
      placeOfSupply: isCash ? '' : placeOfSupply.trim(),
      state: placeOfSupply.trim() || billingState,
      paymentTerms: paymentTerms.trim(),
      billingAddress: {
        street: billingStreet.trim(),
        pin: billingPin.trim(),
        city: billingCity.trim(),
        state: billingState.trim()
      },
      shippingAddress: {
        street: shippingSameAsBilling ? billingStreet.trim() : shippingStreet.trim(),
        pin: shippingSameAsBilling ? billingPin.trim() : shippingPin.trim(),
        city: shippingSameAsBilling ? billingCity.trim() : shippingCity.trim(),
        state: shippingSameAsBilling ? billingState.trim() : shippingState.trim()
      },
      shippingSameAsBilling,
      regularBalance: isCash ? 0 : (parseInt(regularBalance) || 0),
      cashBalance: canAccessCash ? (parseInt(cashBalance) || 0) : 0,

      salesVolume: parseInt(salesVolume) || 0,
    };

    try {
      if (customer) {
        await api.updateCustomer(customer._id, payload);
      } else {
        await api.createCustomer(payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Failed to save customer details', 'error');
    }
  };

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={visible} onRequestClose={onClose}>
      <View style={styles.modalContainer}>
        <PageHeader 
          title={customer ? 'Edit Customer' : 'Add Customer Entity'} 
          breadcrumbs={[{ label: 'Customers', onPress: onClose }, { label: customer ? 'Edit Customer' : 'New Customer' }]}
          backButton={onClose}
          renderActions={() => (
            <TouchableOpacity onPress={handleSave} accessibilityLabel="Checkmark circle" accessibilityRole="button">
              <Ionicons name="checkmark-circle" size={26} color={colors.success} />
            </TouchableOpacity>
          )}
          style={{ paddingHorizontal: Spacing.lg, paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary }}
        />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: Spacing.lg }}>
          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Business Segment</Text></View>
          {customer?.customerSegment === 'doctor' ? (
            <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: 12 }}>Doctor / Healthcare Professional records are managed through the MR approval workflow and are read-only in this customer form.</Text>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              {([{ value: 'b2c', label: 'B2C · Individual', icon: 'person-outline' }, { value: 'b2b', label: 'B2B · Business', icon: 'business-outline' }] as const).map(option => (
                <TouchableOpacity key={option.value} onPress={() => { setCustomerSegment(option.value); if (option.value === 'b2c') { setCustomerType('cash'); setRecordTracking('cash_ledger'); } else { setCustomerType('gst'); setRecordTracking('invoice_ledger'); } }} style={[styles.typeSelectorBtn, { borderColor: customerSegment === option.value ? colors.primary : colors.border, backgroundColor: customerSegment === option.value ? colors.primary + '14' : colors.bg.card }]}>
                  <Ionicons name={option.icon as any} size={16} color={customerSegment === option.value ? colors.primary : colors.text.muted} />
                  <Text style={[styles.typeSelectorText, { color: customerSegment === option.value ? colors.primary : colors.text.secondary }]}>{option.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {customerSegment === 'b2b' && (
            <FormField label="Business account subtype">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                {([
                  ['distributor', 'Distributor'], ['super_stockist', 'Super stockist'], ['wholesaler', 'Wholesaler'],
                  ['retailer', 'Retailer'], ['pharmacy', 'Pharmacy'], ['hospital', 'Hospital'],
                  ['clinic', 'Clinic'], ['institution', 'Institution'], ['other', 'Other']
                ] as const).map(([value, label]) => (
                  <TouchableOpacity key={value} onPress={() => setPartySubType(value)} style={{ paddingHorizontal: 10, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: partySubType === value ? colors.primary : colors.border, backgroundColor: partySubType === value ? colors.primary + '14' : colors.bg.card }}>
                    <Text style={{ ...Typography.caption, color: partySubType === value ? colors.primary : colors.text.secondary }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>
          )}

          {customerSegment === 'b2b' && canAccessCash && (
            <>
              <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Tax / Billing Registration</Text></View>

              <View style={styles.formGroup}>
                <View style={{ flexDirection: 'row', gap: 12, marginTop: Spacing.xs }}>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      customerType === 'gst' && { backgroundColor: colors.primary + '18', borderColor: colors.primary }
                    ]}
                    onPress={() => {
                      setCustomerType('gst');
                      setRecordTracking('invoice_ledger');
                    }}
                  >
                    <Ionicons name="business-outline" size={16} color={customerType === 'gst' ? colors.primary : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: customerType === 'gst' ? colors.primary : colors.text.secondary }]}>
                      GST Registered
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      customerType === 'cash' && { backgroundColor: colors.warning + '18', borderColor: colors.warning }
                    ]}
                    onPress={() => {
                      setCustomerType('cash');
                      setRecordTracking('cash_ledger');
                    }}
                  >
                    <Ionicons name="cash-outline" size={16} color={customerType === 'cash' ? colors.warning : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: customerType === 'cash' ? colors.warning : colors.text.secondary }]}>
                      Cash / Unregistered
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Ledger / Record Tracking style</Text></View>

              <View style={styles.formGroup}>
                <View style={{ flexDirection: 'row', gap: 12, marginTop: Spacing.xs }}>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      recordTracking === 'invoice_ledger' && { backgroundColor: colors.primary + '18', borderColor: colors.primary },
                      customerType === 'cash' && { opacity: 0.4 }
                    ]}
                    disabled={customerType === 'cash'}
                    onPress={() => setRecordTracking('invoice_ledger')}
                  >
                    <Ionicons name="receipt-outline" size={16} color={recordTracking === 'invoice_ledger' ? colors.primary : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: recordTracking === 'invoice_ledger' ? colors.primary : colors.text.secondary }]}>
                      GST / Regular Invoice Ledger {customerType === 'cash' ? '(Disabled)' : ''}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      recordTracking === 'cash_ledger' && { backgroundColor: colors.warning + '18', borderColor: colors.warning }
                    ]}
                    onPress={() => setRecordTracking('cash_ledger')}
                  >
                    <Ionicons name="wallet-outline" size={16} color={recordTracking === 'cash_ledger' ? colors.warning : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: recordTracking === 'cash_ledger' ? colors.warning : colors.text.secondary }]}>
                      Cash / Challan Ledger
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>General Profile</Text></View>

          {customerSegment === 'b2b' && customerType === 'gst' ? (
            <FormField label="Company / Business Name" required error={showErrors && !company.trim() ? 'Company Name is required' : undefined}>
              <View style={styles.formInput}>
                <Ionicons name="business" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="e.g. Acme Corp Pvt Ltd" placeholderTextColor={colors.text.muted} value={company} onChangeText={setCompany} />
              </View>
            </FormField>
          ) : null}

          <FormField label={customerSegment === 'b2c' || customerType === 'cash' ? 'Customer Name' : 'Contact Person'} required={customerSegment === 'b2c' || customerType === 'cash'} error={showErrors && (customerSegment === 'b2c' || customerType === 'cash') && !contactPerson.trim() ? 'Customer Name is required' : undefined}>
            <View style={styles.formInput}>
              <Ionicons name="person" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. Clark Kent" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />
            </View>
          </FormField>

          <FormField label="Phone Number">
            <View style={styles.formInput}>
              <Ionicons name="call" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. +91 9876543210" placeholderTextColor={colors.text.muted} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            </View>
          </FormField>

          <FormField label="Email Address (Optional)">
            <View style={styles.formInput}>
              <Ionicons name="mail" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. billing@acme.com" placeholderTextColor={colors.text.muted} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
            </View>
          </FormField>

          <View style={[styles.formGroup, { zIndex: 1010 }]}>
            <Text style={styles.formLabel}>Payment Terms</Text>
            <View style={styles.formInput}>
              <Ionicons name="time" size={16} color={colors.text.muted} />
              {Platform.OS === 'web' ? React.createElement('select', {
                value: selectedDropdownTerm,
                onChange: (e: any) => handleDropdownTermChange(e.target.value),
                style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
              }, [
                React.createElement('option', { value: 'Due on Receipt', key: 'receipt' }, 'Due on Receipt'),
                React.createElement('option', { value: 'Net 15', key: '15' }, 'Net 15 (15 Days)'),
                React.createElement('option', { value: 'Net 30', key: '30' }, 'Net 30 (30 Days)'),
                React.createElement('option', { value: 'Net 45', key: '45' }, 'Net 45 (45 Days)'),
                React.createElement('option', { value: 'Net 60', key: '60' }, 'Net 60 (60 Days)'),
                React.createElement('option', { value: 'Net 90', key: '90' }, 'Net 90 (90 Days)'),
                React.createElement('option', { value: 'Custom', key: 'custom' }, 'Custom...')
              ]) : (
                <>
                  <TouchableOpacity style={{ flex: 1, height: '100%', justifyContent: 'center' }} onPress={() => setShowTermsDropdown(!showTermsDropdown)}>
                    <Text style={{ ...Typography.body, color: selectedDropdownTerm ? colors.text.primary : colors.text.muted }}>
                      {selectedDropdownTerm === 'Custom' ? 'Custom...' : (selectedDropdownTerm || 'Select Terms...')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setShowTermsDropdown(!showTermsDropdown)}>
                    <Ionicons name={showTermsDropdown ? "chevron-up" : "chevron-down"} size={16} color={colors.text.muted} />
                  </TouchableOpacity>
                </>
              )}
            </View>

            {showTermsDropdown && Platform.OS !== 'web' && (
              <View style={[styles.customSelectPanel, { top: 75 }]}>
                <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }} keyboardShouldPersistTaps="handled">
                  {[
                    { val: 'Due on Receipt', label: 'Due on Receipt' },
                    { val: 'Net 15', label: 'Net 15 (15 Days)' },
                    { val: 'Net 30', label: 'Net 30 (30 Days)' },
                    { val: 'Net 45', label: 'Net 45 (45 Days)' },
                    { val: 'Net 60', label: 'Net 60 (60 Days)' },
                    { val: 'Net 90', label: 'Net 90 (90 Days)' },
                    { val: 'Custom', label: 'Custom...' },
                  ].map(t => (
                    <TouchableOpacity
                      key={t.val}
                      style={styles.customSelectItem}
                      onPress={() => {
                        handleDropdownTermChange(t.val);
                        setShowTermsDropdown(false);
                      }}
                    >
                      <Text style={styles.customSelectItemText}>{t.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          {selectedDropdownTerm === 'Custom' && (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Custom Payment Terms</Text>
              <View style={styles.formInput}>
                <Ionicons name="create-outline" size={16} color={colors.text.muted} />
                <TextInput
                  style={styles.formInputText}
                  placeholder="e.g. Net 7 or 10 Days"
                  placeholderTextColor={colors.text.muted}
                  value={paymentTerms}
                  onChangeText={setPaymentTerms}
                />
              </View>
            </View>
          )}

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Billing Address (Lookup)</Text></View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Street Address</Text>
            <View style={styles.formInput}>
              <Ionicons name="home-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="Shop/Office Number, Building, Area" placeholderTextColor={colors.text.muted} value={billingStreet} onChangeText={(val) => { setBillingStreet(val); if (shippingSameAsBilling) setShippingStreet(val); }} />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>PIN Code</Text>
            <View style={styles.formInput}>
              <Ionicons name="location" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="6-digit PIN code" placeholderTextColor={colors.text.muted} value={billingPin} onChangeText={handleBillingPinChange} keyboardType="numeric" maxLength={6} />
              {loadingBillingPin && <ActivityIndicator size="small" color={colors.primary} />}
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>City (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="map" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="City name" placeholderTextColor={colors.text.muted} value={billingCity} onChangeText={(val) => { setBillingCity(val); if (shippingSameAsBilling) setShippingCity(val); }} />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>State / UT (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="map-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="State name" placeholderTextColor={colors.text.muted} value={billingState} onChangeText={(val) => { setBillingState(val); if (shippingSameAsBilling) setShippingState(val); }} />
            </View>
          </View>

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Shipping Address</Text></View>

          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 12, gap: Spacing.sm }}
            onPress={() => handleCheckboxChange(!shippingSameAsBilling)}
          >
            <Ionicons
              name={shippingSameAsBilling ? "checkbox" : "square-outline"}
              size={24}
              color={shippingSameAsBilling ? colors.primary : colors.text.muted}
            />
            <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
              Shipping Address is same as Billing Address
            </Text>
          </TouchableOpacity>

          {!shippingSameAsBilling && (
            <View>
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Street Address</Text>
                <View style={styles.formInput}>
                  <Ionicons name="home-outline" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="Delivery address street details" placeholderTextColor={colors.text.muted} value={shippingStreet} onChangeText={setShippingStreet} />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>PIN Code</Text>
                <View style={styles.formInput}>
                  <Ionicons name="location" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="Shipping PIN Code" placeholderTextColor={colors.text.muted} value={shippingPin} onChangeText={handleShippingPinChange} keyboardType="numeric" maxLength={6} />
                  {loadingShippingPin && <ActivityIndicator size="small" color={colors.primary} />}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>City (Auto-filled)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="map" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="City name" placeholderTextColor={colors.text.muted} value={shippingCity} onChangeText={setShippingCity} />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>State / UT (Auto-filled)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="map-outline" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="State name" placeholderTextColor={colors.text.muted} value={shippingState} onChangeText={setShippingState} />
                </View>
              </View>
            </View>
          )}

          {customerType === 'gst' ? (
            <>
              <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Tax & Statutory Information</Text></View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>GSTIN</Text>
                <View style={styles.formInput}>
                  <Ionicons name="finger-print" size={16} color={colors.text.muted} />
                  <TextInput style={[styles.formInputText, { flex: 1 }]} placeholder="e.g. 27AAAAA1111A1Z1" placeholderTextColor={colors.text.muted} value={gstin} onChangeText={handleGstinChange} autoCapitalize="characters" />
                  {loadingGst ? (
                    <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: Spacing.sm }} />
                  ) : (
                    <TouchableOpacity
                      onPress={handleAutoFillGst}
                      style={{ paddingHorizontal: 10, paddingVertical: Spacing.xs, backgroundColor: colors.primary + '15', borderRadius: Radius.xs, marginLeft: Spacing.sm }}
                    >
                      <Text style={{ ...Typography.caption, color: colors.primary }}>Auto-Fill</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>PAN Card Number (Auto-extracted)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="card" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="PAN details" placeholderTextColor={colors.text.muted} value={pan} onChangeText={setPan} autoCapitalize="characters" />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Place of Supply (GST State - Auto-extracted)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="map" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="State place of supply" placeholderTextColor={colors.text.muted} value={placeOfSupply} onChangeText={setPlaceOfSupply} />
                </View>
              </View>
            </>
          ) : null}

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Balances & Volumes</Text></View>

          {customerType === 'gst' ? (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Opening Invoice Balance (₹)</Text>
              <View style={styles.formInput}>
                <Ionicons name="cash" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={regularBalance} onChangeText={setRegularBalance} keyboardType="numeric" />
              </View>
            </View>
          ) : null}

          {canAccessCash ? (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Opening Cash/Challan Balance (₹)</Text>
              <View style={styles.formInput}>
                <Ionicons name="wallet-outline" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={cashBalance} onChangeText={setCashBalance} keyboardType="numeric" />
              </View>
            </View>
          ) : null}



          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Initial Sales Volume (₹)</Text>
            <View style={styles.formInput}>
              <Ionicons name="cart" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={salesVolume} onChangeText={setSalesVolume} keyboardType="numeric" />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

// --- Customer Ledger Modal ---
function CustomerLedgerModal({
  customer, visible, onClose
}: { customer: Customer | null; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [rows, setRows] = useState<any[]>([]);
  const [initialBalance, setInitialBalance] = useState(0);
  const [closingBalance, setClosingBalance] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeLedgerMode, setActiveLedgerMode] = useState<'regular' | 'cash'>('regular');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (visible && customer) {
      setActiveLedgerMode(customer.recordTracking === 'cash_ledger' ? 'cash' : 'regular');
    }
  }, [visible, customer]);

  const load = useCallback(async () => {
    if (!customer) return;
    setLoading(true);
    try {
      const name = customer.company || customer.name || '';
      const [allInvoices, allPayments, allChallans] = await Promise.all([
        api.getSaleInvoices(name),
        api.getPayments(customer._id, 'all', 'Customer'),
        api.getChallans('', activeLedgerMode, customer._id)
      ]);

      const filteredInvoices = activeLedgerMode === 'regular'
        ? allInvoices.filter((i: any) => {
          if (!i.isFinalized) return false;
          const matchesName = (i.customerName || '').toLowerCase().includes(name.toLowerCase());
          return ['regular', 'pakka'].includes(i.mode) && matchesName;
        })
        : [];

      // Search may miss if partyName doesn't exactly match the search string, so include by exact ID as well
      const filteredPayments = allPayments.filter(p => {
        const matchesParty = ((p.partyName || '').toLowerCase().includes(name.toLowerCase()) || p.partyId === customer._id);
        return p.mode === activeLedgerMode && matchesParty;
      });

      // Posted Sale Challans are the authoritative physical-sale records. Do not
      // read the retired StockMovement archive for current customer ledgers.
      const filteredChallans = allChallans.filter((challan: any) => {
        return challan.challanType === 'sale'
          && challan.status === 'finalized'
          && challan.inventoryPostingStatus === 'posted'
          && challan.mode === activeLedgerMode
          && (activeLedgerMode === 'cash' || !challan.invoiceId);
      });

      type Row = { _id: string; date: string; no: string; mode: string; status: string; amount: number; isInvoice: boolean; isMovement?: boolean; dueDate?: string };
      let items: Row[] = [];

      filteredInvoices.forEach((inv: any) => {
        items.push({
          _id: inv._id,
          date: inv.date,
          no: inv.invoiceNo,
          mode: inv.mode,
          status: inv.status,
          amount: inv.amount, // Customer owes us more
          isInvoice: true,
          dueDate: inv.dueDate
        });
      });

      filteredChallans.forEach((m: any) => {
        items.push({
          _id: m._id,
          date: m.date,
          no: m.challanNo,
          mode: m.mode || 'regular',
          status: m.status,
          amount: m.nettTotal || 0, // Customer owes us more until invoiced
          isInvoice: false,
          isMovement: true
        });
      });

      filteredPayments.forEach(p => {
        items.push({
          _id: p._id,
          date: p.date,
          no: p.referenceNo || p.paymentMethod || 'Payment',
          mode: p.mode,
          status: p.type === 'receive' ? 'Received' : 'Refund',
          amount: p.type === 'receive' ? -p.amount : p.amount, // Receive decreases debt, Refund increases debt
          isInvoice: false
        });
      });

      // Sort by date ascending
      items.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      // Compute Total Current Balance
      const currentTotalBalance = activeLedgerMode === 'regular' ? (customer.regularBalance || 0) : (customer.cashBalance || 0);

      // Calculate Initial Balance
      const totalAmountChange = items.reduce((sum, item) => sum + item.amount, 0);
      const startBalance = currentTotalBalance - totalAmountChange;

      // Compute running balances for all transactions
      let running = startBalance;
      const allRows = items.map(item => {
        running += item.amount;
        return { ...item, balance: running };
      });

      // Filter by date range
      let finalRows = allRows;
      let periodInitialBalance = startBalance;
      let periodClosingBalance = running;

      if (startDate) {
        const startTimestamp = new Date(startDate).getTime();
        finalRows = finalRows.filter(r => new Date(r.date).getTime() >= startTimestamp);
        const priorRows = allRows.filter(r => new Date(r.date).getTime() < startTimestamp);
        if (priorRows.length > 0) {
          periodInitialBalance = priorRows[priorRows.length - 1].balance;
        }
      }

      if (endDate) {
        const endTimestamp = new Date(endDate);
        endTimestamp.setHours(23, 59, 59, 999);
        finalRows = finalRows.filter(r => new Date(r.date).getTime() <= endTimestamp.getTime());
      }

      if (finalRows.length > 0) {
        periodClosingBalance = finalRows[finalRows.length - 1].balance;
      } else {
        periodClosingBalance = periodInitialBalance;
      }

      setRows([...finalRows].reverse());
      setInitialBalance(periodInitialBalance);
      setClosingBalance(periodClosingBalance);
    } catch (err: any) {
      console.error("Error loading customer ledger:", err);
      setRows([]);
      showToast(err.message || 'Failed to load customer ledger. Please retry.', 'error');
    } finally {
      setLoading(false);
    }
  }, [customer, activeLedgerMode, startDate, endDate]);

  useEffect(() => {
    if (visible && customer) load();
  }, [visible, customer, load]);



  if (!customer) return null;

  const printLedger = () => {
    if (Platform.OS !== 'web') {
      showToast('Print is available on web only.', 'error');
      return;
    }

    const fmt = (n: number) => formatMoneyAuto(Math.abs(n));
    const bDC = (n: number) => n > 0 ? 'DR' : n < 0 ? 'CR' : '';

    let periodStr = 'All Time';
    if (startDate && endDate) {
      periodStr = `From ${startDate} to ${endDate}`;
    } else if (startDate) {
      periodStr = `From ${startDate}`;
    } else if (endDate) {
      periodStr = `Up to ${endDate}`;
    }

    const tableRows = rows.map(r => {
      const d = formatDate(r.date, 'day');
      const dr = r.amount > 0 ? fmt(r.amount) : '';
      const cr = r.amount < 0 ? fmt(-r.amount) : '';
      const balStr = `${bDC(r.balance)} ${fmt(r.balance)}`;

      return `
        <tr>
          <td>${d}</td>
          <td>${r.no}</td>
          <td>${r.mode === 'regular' ? 'GST' : 'Cash'}</td>
          <td style="color:${r.amount > 0 ? 'red' : 'green'}">${dr}</td>
          <td style="color:${r.amount < 0 ? 'green' : 'red'}">${cr}</td>
          <td><strong>${balStr}</strong></td>
        </tr>
      `;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Statement - ${customer.company || customer.name}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; color: #333; }
    .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #ccc; padding-bottom: 10px; }
    .header h1 { font-size: 20px; margin-bottom: 5px; color: #000; }
    .header p { margin-bottom: 2px; }
    .details { display: flex; justify-content: space-between; margin-bottom: 20px; }
    .details div { width: 48%; }
    h2 { font-size: 16px; margin-bottom: 10px; border-bottom: 1px solid #ccc; padding-bottom: 5px; color: #000; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
    th { background-color: #f4f4f4; color: #000; }
    td:nth-child(4), td:nth-child(5), td:nth-child(6) { text-align: right; }
    th:nth-child(4), th:nth-child(5), th:nth-child(6) { text-align: right; }
    .summary-row { background-color: #f9f9f9; font-weight: bold; }
    @media print {
      body { width: 210mm; margin: 0 auto; padding: 0; }
      @page { size: A4; margin: 10mm; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${FIRM_DETAILS.name}</h1>
    <p>${FIRM_DETAILS.address}</p>
    <p>Email: ${FIRM_DETAILS.email} | Phone: ${FIRM_DETAILS.phone}</p>
    <p><strong>GSTIN: ${FIRM_DETAILS.gstin}</strong></p>
  </div>
  
  <h2 style="text-align:center; border:none;">Statement of account</h2>
  
  <div class="details">
    <div>
      <strong>To:</strong><br/>
      ${customer.company || customer.name}<br/>
      ${customer.billingAddress?.city ? customer.billingAddress.city : ''} ${customer.state ? ', ' + customer.state : ''}<br/>
      ${customer.gstin ? `GSTIN: ${customer.gstin}` : 'UNREGISTERED'}
    </div>
    <div style="text-align:right;">
      <strong>Period:</strong><br/>
      ${periodStr}<br/><br/>
      <strong>Ledger Type:</strong><br/>
      ${activeLedgerMode === 'regular' ? 'Invoice (GST) Ledger' : 'Cash Ledger'}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 12%">Date</th>
        <th style="width: 30%">Ref No.</th>
        <th style="width: 10%">Mode</th>
        <th style="width: 16%">Debit (DR)</th>
        <th style="width: 16%">Credit (CR)</th>
        <th style="width: 16%">Balance</th>
      </tr>
    </thead>
    <tbody>
      <tr class="summary-row">
        <td colspan="3">Opening Balance</td>
        <td></td>
        <td></td>
        <td>${bDC(initialBalance)} ${fmt(initialBalance)}</td>
      </tr>
      ${tableRows}
      <tr class="summary-row" style="border-top: 2px solid #ccc;">
        <td colspan="3">Closing Balance</td>
        <td></td>
        <td></td>
        <td>${bDC(closingBalance)} ${fmt(closingBalance)}</td>
      </tr>
    </tbody>
  </table>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 250);
    }
  </script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=800,height=900');
    if (win) {
      win.document.write(html);
      win.document.close();
    }
  };

  const drCrOf = (n: number) =>
    n > 0 ? { label: 'DR', color: colors.success } :
      n < 0 ? { label: 'CR', color: colors.danger } :
        { label: '', color: colors.text.muted };

  const fmt = (n: number) => formatMoneyAuto(Math.abs(n));
  const bal = drCrOf(closingBalance);
  const startBal = drCrOf(initialBalance);

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.ledgerOverlay} onPress={onClose}>
        <Pressable style={styles.ledgerSheet} onPress={() => { }}>
          <PageHeader 
            title="Customer Ledger" 
            subtitle={customer.company || customer.name}
            breadcrumbs={[{ label: 'Customers', onPress: onClose }, { label: 'Ledger' }]}
            backButton={onClose}
            actions={[
              { key: 'receive', label: 'Receive', icon: 'card-outline', color: colors.success, onPress: () => setShowPaymentModal(true) },
              ...(Platform.OS === 'web' ? [{ key: 'print', label: 'Print', icon: 'print-outline' as any, variant: 'secondary' as any, onPress: printLedger }] : [])
            ]}
            style={{ borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: Spacing.lg, paddingTop: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary }}
          />

          {canAccessCash && (
            <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.lg }}>
              <TouchableOpacity
                onPress={() => setActiveLedgerMode('regular')}
                style={[
                  { paddingVertical: 12, marginRight: 24, borderBottomWidth: 2, borderBottomColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: 6 },
                  activeLedgerMode === 'regular' && { borderColor: colors.primary, backgroundColor: colors.primary + '0a' }
                ]}
              >
                <Ionicons name="business" size={16} color={activeLedgerMode === 'regular' ? colors.primary : colors.text.muted} />
                <Text style={[{ ...Typography.bodySm, fontWeight: '600', color: colors.text.muted }, activeLedgerMode === 'regular' && { color: colors.primary }]}>Invoice (GST) Ledger</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setActiveLedgerMode('cash')}
                style={[
                  { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: 6 },
                  activeLedgerMode === 'cash' && { borderColor: colors.warning, backgroundColor: colors.warning + '0a' }
                ]}
              >
                <Ionicons name="cash" size={16} color={activeLedgerMode === 'cash' ? colors.warning : colors.text.muted} />
                <Text style={[{ ...Typography.bodySm, fontWeight: '600', color: colors.text.muted }, activeLedgerMode === 'cash' && { color: colors.warning }]}>Cash Ledger</Text>
              </TouchableOpacity>
            </View>
          )}



          {/* Date Filter */}
          <View style={{ flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingVertical: 10, gap: 10, backgroundColor: colors.bg.primary, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs }}>From Date</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10 }}>
                <Ionicons name="calendar-outline" size={14} color={colors.text.muted} />
                {Platform.OS === 'web' ? React.createElement('input', {
                  type: 'date',
                  value: startDate,
                  onChange: (e: any) => setStartDate(e.target.value),
                  style: { ...Typography.bodySm, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
                }) : (
                  <TextInput style={{ ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm }} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={startDate} onChangeText={setStartDate} />
                )}
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs }}>To Date</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10 }}>
                <Ionicons name="calendar-outline" size={14} color={colors.text.muted} />
                {Platform.OS === 'web' ? React.createElement('input', {
                  type: 'date',
                  value: endDate,
                  onChange: (e: any) => setEndDate(e.target.value),
                  style: { ...Typography.bodySm, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
                }) : (
                  <TextInput style={{ ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm }} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={endDate} onChangeText={setEndDate} />
                )}
              </View>
            </View>
          </View>

          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator>
            <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
              <View style={styles.ledgerTable}>
                <View style={styles.ledgerHeaderRow}>
                  <Text style={[styles.ledgerHeaderCell, { width: 100 }]}>Date</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 160 }]}>Invoice / Ref #</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 80 }]}>Mode</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 80 }]}>Status</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 120, textAlign: 'right' }]}>Amount</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 130, textAlign: 'right' }]}>Balance</Text>
                </View>

                {rows.length > 0 && (
                  <View style={[styles.ledgerRow, { backgroundColor: colors.bg.secondary, borderBottomWidth: 2, borderBottomColor: colors.border }]}>
                    <Text style={[styles.ledgerCell, { width: 100 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 160, fontWeight: '600', color: colors.text.primary }]}>Closing Balance</Text>
                    <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 120 }]}></Text>
                    <Text style={[styles.ledgerCell, { ...Typography.body, width: 130, textAlign: 'right', fontWeight: '600', color: bal.color }]}>
                      {bal.label} {fmt(closingBalance)}
                    </Text>
                  </View>
                )}

                {loading ? (
                  <View style={{ padding: 32, alignItems: 'center', width: 670 }}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }}>Loading transactions…</Text>
                  </View>
                ) : rows.length === 0 ? (
                  <View style={{ padding: 32, alignItems: 'center', width: 670 }}>
                    <Ionicons name="receipt-outline" size={32} color={colors.text.muted} />
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }}>No transactions found for this customer</Text>
                  </View>
                ) : rows.map((row) => {
                  const d = formatDate(row.date, 'dayShortYear');
                  const bDC = drCrOf(row.balance);

                  let displayStatus = row.status;
                  let isOverdue = false;
                  if (row.isInvoice && row.status === 'unpaid') {
                    let due = row.dueDate ? new Date(row.dueDate) : null;
                    if (!due) {
                      const termsStr = customer.paymentTerms || 'Net 30';
                      const match = termsStr.match(/\d+/);
                      const termDays = match ? parseInt(match[0], 10) : 30;
                      due = new Date(new Date(row.date).getTime() + termDays * 24 * 60 * 60 * 1000);
                    }
                    due.setHours(0, 0, 0, 0);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    if (today.getTime() > due.getTime()) {
                      isOverdue = true;
                      const diffDays = Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
                      displayStatus = `Overdue (${diffDays}d)`;
                    }
                  }

                  return (
                    <View key={row._id} style={styles.ledgerRow}>
                      <Text style={[styles.ledgerCell, { ...Typography.caption, width: 100 }]}>{d}</Text>
                      <Text style={[styles.ledgerCell, { width: 160, fontWeight: '600' }]} numberOfLines={1}>{row.no}</Text>
                      <View style={{ width: 80, paddingRight: Spacing.sm, justifyContent: 'center' }}>
                        <StatusPill tone={row.mode === 'regular' ? 'primary' : 'warning'} label={row.mode === 'regular' ? 'GST' : 'Cash'} />
                      </View>
                      <Text style={[styles.ledgerCell, {
                        ...Typography.caption, width: 80, fontWeight: isOverdue ? 'bold' : 'normal', color: (row.status === 'paid' || row.status === 'finalized' || row.status === 'Received') ? colors.success
                          : isOverdue ? colors.danger
                            : colors.text.muted
                      }]}>
                        {displayStatus}
                      </Text>
                      <Text style={[styles.ledgerCell, { width: 120, textAlign: 'right', fontWeight: '600', color: row.amount > 0 ? colors.success : colors.danger }]}>
                        {row.amount > 0 ? '+' : ''}{fmt(row.amount)}
                      </Text>
                      <Text style={[styles.ledgerCell, { width: 130, textAlign: 'right', fontWeight: '600', color: bDC.color }]}>
                        {bDC.label} {fmt(row.balance)}
                      </Text>
                    </View>
                  );
                })}

                <View style={[styles.ledgerRow, { backgroundColor: colors.bg.secondary, borderTopWidth: 2, borderTopColor: colors.border }]}>
                  <Text style={[styles.ledgerCell, { ...Typography.caption, width: 100, color: colors.text.muted }]}>Opening</Text>
                  <Text style={[styles.ledgerCell, { width: 160, color: colors.text.muted }]}>Opening Balance</Text>
                  <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 120 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 130, textAlign: 'right', fontWeight: '600', color: startBal.color }]}>
                    {startBal.label} {fmt(initialBalance)}
                  </Text>
                </View>
              </View>
            </ScrollView>
          </ScrollView>

          <View style={styles.ledgerFooter}>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={{ ...Typography.body, color: colors.text.secondary, fontWeight: '600' }}>Close</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>

      <AddPaymentModal
        visible={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        onSaved={() => {
          setShowPaymentModal(false);
          load();
        }}
        initialType="receive"
        fixedPartyId={customer._id}
        fixedPartyName={customer.company || customer.name}
      />
    </Modal>
  );
}

export default function CustomersScreen() {
  const perm = usePermission();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useListState('customers_search', '');
  const params = useLocalSearchParams<{ search?: string }>();
  
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'gst' | 'cash'>('customers_tab', 'gst');
  const [customerSegmentFilter, setCustomerSegmentFilter] = useListState<'b2c' | 'b2b' | 'doctor'>('customers_segment', 'b2b');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Initial-load flag so DataTable shows its skeleton instead of an empty table.
  const [listLoading, setListLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedCust, setSelectedCust] = useState<Customer | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [ledgerVisible, setLedgerVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const { colors } = useTheme();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  // Lazy loading state
  const [page, setPage] = useListState('customers_page', 1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 50;

  const load = useCallback(async () => {
    if (page === 1) setListLoading(true);
    else setLoadingMore(true);
    setLoadError('');
    try {
      const res = await api.getCustomers(debouncedSearch, customerSegmentFilter === 'doctor' ? 'all' : customerSegmentFilter === 'b2c' ? 'cash' : activeTab, page, limit, customerSegmentFilter);
      if (res && res.data) {
        if (page === 1) setCustomers(res.data);
        else setCustomers(prev => {
          const existingIds = new Set(prev.map(c => c._id));
          return [...prev, ...res.data.filter((c: any) => !existingIds.has(c._id))];
        });
        setTotalPages(res.totalPages || 1);
      } else {
        setCustomers(Array.isArray(res) ? res : []);
        setTotalPages(1);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load customers. Please retry.');
    } finally {
      setListLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, activeTab, page, customerSegmentFilter]);

  useEffect(() => { setPage(1); }, [debouncedSearch, activeTab, customerSegmentFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!canAccessCash && activeTab !== 'gst') {
      setActiveTab('gst');
    }
  }, [canAccessCash, activeTab]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    await load();
  }, [load]);
  const columns: Column<Customer>[] = [
    {
      key: 'name',
      title: 'Registered Name / Customer',
      width: 240,
      render: (c) => {
        const compName = toTitleCase(c.company || c.name) || 'N/A';
        const avatar = getAvatarColor(compName, colors);
        return (
          <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }} onPress={() => { setSelectedCust(c); if (c.customerSegment === 'doctor') setDetailVisible(true); else setLedgerVisible(true); }}>
            <View style={[styles.avatarCircle, { backgroundColor: avatar.bg }]}>
              <Text style={[styles.avatarCircleText, { color: avatar.text }]}>
                {compName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.primaryText} numberOfLines={1}>{compName}</Text>
              {c.name && c.company ? <Text style={styles.secondaryText} numberOfLines={1}>{toTitleCase(c.name)}</Text> : null}
              <StatusPill
                tone={c.customerSegment === 'doctor' ? 'primary' : c.customerSegment === 'b2c' ? 'warning' : 'success'}
                label={c.customerSegment === 'doctor' ? 'Doctor / HCP' : c.customerSegment === 'b2c' ? 'B2C Individual' : 'B2B Account'}
              />
            </View>
          </Pressable>
        );
      }
    },
    {
      key: 'gstin',
      title: 'GSTIN',
      width: 150,
      hideOnMobile: true,
      render: (c) => {
        const isCash = !c.gstin || !c.gstin.trim();
        return isCash ? (
          <View style={[styles.gstinBadge, { backgroundColor: colors.warning + '0c', borderColor: colors.warning + '20' }]}>
            <Ionicons name="cash" size={10} color={colors.warning} />
            <Text style={[styles.gstinText, { color: colors.warning }]}>Cash only</Text>
          </View>
        ) : c.gstin ? (
          <View style={styles.gstinBadge}>
            <Ionicons name="shield-checkmark" size={10} color={colors.primary} />
            <Text style={styles.gstinText} numberOfLines={1}>{c.gstin}</Text>
          </View>
        ) : (
          <Text style={styles.naText}>—</Text>
        );
      }
    },
    {
      key: 'contactPerson',
      title: 'Contact Person',
      width: 160,
      hideOnMobile: true,
      render: (c) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="person-outline" size={12} color={colors.text.muted} />
          <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }} numberOfLines={1}>
            {toTitleCase(c.contactPerson || c.name) || '—'}
          </Text>
        </View>
      )
    },
    {
      key: 'phone',
      title: 'Phone',
      width: 150,
      render: (c) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="call-outline" size={12} color={colors.success} />
          <Text style={styles.monoText} numberOfLines={1}>{formatPhoneWithCountryCode(c.phone)}</Text>
        </View>
      )
    },
    {
      key: 'city',
      title: 'City',
      width: 140,
      hideOnMobile: true,
      render: (c) => {
        const billing = c.billingAddress || { city: '', state: '', street: '' };
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="location-outline" size={13} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }} numberOfLines={1}>{toTitleCase(billing.city) || '—'}</Text>
              {c.state || billing.state ? <Text style={styles.secondaryText} numberOfLines={1}>{toTitleCase(c.state || billing.state)}</Text> : null}
            </View>
          </View>
        );
      }
    },
    {
      key: 'balance',
      title: 'Balance',
      width: 140,
      align: 'right',
      render: (c) => {
        const isCash = c.recordTracking === 'cash_ledger';
        const amount = isCash ? (c.cashBalance || 0) : (c.regularBalance || 0);
        const label = amount > 0 ? 'DR.' : amount < 0 ? 'CR.' : '';
        const color = amount > 0 ? (isCash ? colors.warning : colors.success) : amount < 0 ? colors.danger : colors.text.muted;
        const bg = amount > 0 ? (isCash ? colors.warning + '12' : colors.success + '12') : amount < 0 ? colors.danger + '12' : colors.bg.secondary;
        return (
          <StatusPill label={<>
            {label} {formatNumber(Math.abs(amount))}
          </>} tone={amount > 0 ? (isCash ? 'warning' : 'success') : amount < 0 ? 'danger' : 'neutral'} textStyle={[styles.balanceText, { ...Typography.bodySm, fontWeight: '600' }]} />
        );
      }
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (c) => (
        <TouchableOpacity style={styles.viewBtn} onPress={() => { setSelectedCust(c); setDetailVisible(true); }}>
          <Ionicons name="eye-outline" size={13} color={colors.primary} />
          <Text style={styles.viewBtnText}>View</Text>
        </TouchableOpacity>
      )
    }
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>

        <View style={{ flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm }}>
          {([{ value: 'b2c', label: 'B2C' }, { value: 'b2b', label: 'B2B' }, { value: 'doctor', label: 'Doctors / HCPs' }] as const).map(item => (
            <TouchableOpacity key={item.value} onPress={() => { setCustomerSegmentFilter(item.value); setPage(1); }} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.md, borderWidth: 1, borderColor: customerSegmentFilter === item.value ? colors.primary : colors.border, backgroundColor: customerSegmentFilter === item.value ? colors.primary + '14' : colors.bg.card }}>
              <Text style={{ ...Typography.caption, color: customerSegmentFilter === item.value ? colors.primary : colors.text.secondary }}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ zIndex: 1100, position: 'relative' }}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={customers ? customers.length : 0}
            searchPlaceholder={isDesktop ? "Search customers..." : "Search..."}
            primaryAction={perm.can('customer:create') ? {
              label: 'New Customer',
              icon: 'add',
              onPress: () => { setSelectedCust(null); setIsEditing(false); setAddVisible(true); }
            } : undefined}
            renderFilters={() => customerSegmentFilter === 'doctor' ? null : (
              <View style={{ position: 'relative', zIndex: 1200 }}>
                <TouchableOpacity
                  style={[styles.filterDropdownButton, { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.xs }]}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Ionicons name={activeTab === 'gst' ? "business" : "cash"} size={14} color={activeTab === 'gst' ? colors.primary : colors.warning} />
                  <Text style={styles.filterDropdownButtonText}>
                    {activeTab === 'gst' ? (isDesktop ? 'GST Customers' : 'GST') : (isDesktop ? 'Cash / Unreg' : 'Cash')}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={[styles.filterDropdownPanel, { top: 40, right: 0, width: isDesktop ? 220 : 160 }]}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                      <TouchableOpacity
                        style={[styles.filterDropdownItem, activeTab === 'gst' && { backgroundColor: colors.primary + '08' }]}
                        onPress={() => {
                          setActiveTab('gst');
                          setShowFilterDropdown(false);
                        }}
                      >
                        <Text style={[styles.filterDropdownItemText, activeTab === 'gst' && { fontWeight: '600', color: colors.primary }]}>
                          GST Customers
                        </Text>
                      </TouchableOpacity>
                      {canAccessCash && (
                        <TouchableOpacity
                          style={[styles.filterDropdownItem, activeTab === 'cash' && { backgroundColor: colors.primary + '08' }]}
                          onPress={() => {
                            setActiveTab('cash');
                            setShowFilterDropdown(false);
                          }}
                        >
                          <Text style={[styles.filterDropdownItemText, activeTab === 'cash' && { fontWeight: '600', color: colors.warning }]}>
                            Cash / Unregistered
                          </Text>
                        </TouchableOpacity>
                      )}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}
          />
        </View>

        <View style={{ flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md }}>
          {loadError && customers.length === 0 && !listLoading ? (
            <WorkspaceError message={loadError} onRetry={load} />
          ) : (
            <>
              {loadError && customers.length > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs }}>
                  <Text style={{ ...Typography.bodySm, color: colors.danger, flex: 1 }} numberOfLines={2}>{loadError}</Text>
                  <WorkspaceButton label="Retry" variant="secondary" onPress={load} />
                </View>
              ) : null}
              <DataTable
                data={customers}
                columns={columns}
                keyExtractor={item => item._id}
                isLoading={listLoading}
                isRefreshing={refreshing}
                onRefresh={onRefresh}
                onLoadMore={page < totalPages ? () => {
                  if (!loadingMore) setPage(p => p + 1);
                } : undefined}
                hasMore={page < totalPages}
                isLoadingMore={loadingMore}
                onRowPress={(c) => { setSelectedCust(c); if (c.customerSegment === 'doctor') setDetailVisible(true); else setLedgerVisible(true); }}
                ListEmptyComponent={
                  <EmptyState title={<>
                    {search.trim() ? 'No matching customers found' : `No ${customerSegmentFilter === 'b2c' ? 'B2C' : customerSegmentFilter === 'doctor' ? 'Doctor / HCP' : 'B2B'} records registered`}
                  </>} message={search.trim() ? 'Try another search or clear the current query.' : undefined} actionLabel={search.trim() ? 'Clear Search' : undefined} onAction={search.trim() ? () => setSearch('') : undefined} />
                }
              />
            </>
          )}
        </View>
      </View>

      <CustomerDetailModal
        customer={selectedCust}
        visible={detailVisible}
        onClose={() => { setDetailVisible(false); load(); }}
        onDeleted={load}
        onEdit={() => {
          setDetailVisible(false);
          setIsEditing(true);
          setAddVisible(true);
        }}
      />

      <CustomerLedgerModal
        customer={selectedCust}
        visible={ledgerVisible}
        onClose={() => { setLedgerVisible(false); load(); }}
      />

      <AddEditCustomerModal
        visible={addVisible}
        onClose={() => { setAddVisible(false); setSelectedCust(null); setIsEditing(false); }}
        onSaved={load}
        customer={isEditing ? selectedCust : null}
      />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, margin: Spacing.lg, paddingHorizontal: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: 10 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  addBtn: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: 10 },

  table: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start', marginVertical: Spacing.md, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  avatarCircleText: { ...Typography.bodySm, fontWeight: '600' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.primary + '0a', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '20', alignSelf: 'flex-start' },
  gstinText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },

  // Balance Pill Badge
  balanceBadge: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.md },
  balanceBadgeLabel: { ...Typography.eyebrow },

  // Text styles
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  monoText: { ...Typography.bodySm, color: colors.text.secondary },
  naText: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic' },
  balanceText: { ...Typography.body, fontWeight: '600' },

  // Action button
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm, borderWidth: 0, backgroundColor: 'transparent' },
  viewBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },

  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },

  // Modals
  modalContainer: { flex: 1, backgroundColor: colors.bg.primary, width: '100%', maxWidth: 650, alignSelf: 'center', borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  modalTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  profileHeader: { alignItems: 'center', marginBottom: 20, marginTop: 10 },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.pill, backgroundColor: colors.purple + '15', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  profileAvatarText: { ...Typography.display, fontWeight: '600', color: colors.purple },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: 14 },
  infoSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6, marginTop: 10, marginBottom: Spacing.xs },
  infoSectionTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.muted },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoIcon: { width: 22, textAlign: 'center' },
  infoLabel: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },

  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: 12, flex: 1 },
  editBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: 12, width: 120 },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6, marginTop: 20, marginBottom: 12 },
  formSectionTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },
  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: 6 },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },

  // Cash selector additions
  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeSelectorText: { ...Typography.bodySm, fontWeight: '600' },

  // Tab filter styles
  tabContainer: { flexDirection: 'row', gap: 10, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  tabText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  // Dropdown filter styles
  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, height: 36, gap: 6 },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', top: 52, right: 50, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 250, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: colors.primary + '08' },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  // Ledger modal
  ledgerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end', alignItems: 'center' },
  ledgerSheet: { backgroundColor: colors.bg.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, height: '80%', borderTopWidth: 1, borderColor: colors.border, width: '100%' },
  ledgerHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingTop: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  ledgerTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  ledgerTable: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 10, marginTop: 12 },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  ledgerRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border + '80', paddingVertical: 10, alignItems: 'center' },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.sm },
  ledgerFooter: { padding: Spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary },
  closeBtn: { alignItems: 'center', padding: 12, borderRadius: Radius.md, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },

  customSelectPanel: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 9999,
    ...Shadows.floating
  },
  customSelectItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customSelectItemText: { ...Typography.body, color: colors.text.primary },
});
