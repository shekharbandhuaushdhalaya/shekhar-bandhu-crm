import { formatDate, formatMoneyAuto, formatMoney } from '../../../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, Customer } from '../../../../utils/api';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { useRouter } from 'expo-router';
import { createStyles } from '../customerStyles';
import { withAlpha } from '../../../../constants/theme';
import { Money } from '../../../../components/Money';

const statusPillStyle = (tone: string) => ({ borderColor: tone, backgroundColor: withAlpha(tone, 0.082) });
const statusTextStyle = (tone: string) => ({ color: tone });

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.cdSection}>
      <View style={styles.infoSectionHeader}>
        <Text style={styles.infoSectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function LedgerRow({ label, value, strong, success, divider }: { label: string; value: string; strong?: boolean; success?: boolean; divider?: boolean }) {
  const styles = useStyles(createStyles);
  const labelStyle = strong ? styles.cdLedgerLabelStrong : styles.cdLedgerLabel;
  const valueStyle = success ? styles.cdLedgerValueSuccess : strong ? styles.cdLedgerValue : styles.cdLedgerValuePlain;
  return (
    <View style={[styles.cdLedgerRow, divider && styles.cdLedgerRowDivider]}>
      <Text style={labelStyle}>{label}</Text>
      <Text style={valueStyle}>{value}</Text>
    </View>
  );
}

export default function CustomerDetailModal({
  customer, visible, onClose, onDeleted, onEdit
}: { customer: Customer | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const perm = usePermission();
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
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Customer Details"
      subtitle={customer.company || customer.name || undefined}
      size="lg"
      bodyStyle={styles.cdBody}
    >
          <View style={styles.profileHeader}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>{(customer.company || customer.name || 'C').charAt(0)}</Text>
            </View>
            <Text style={styles.profileName}>{customer.company || customer.name || 'N/A'}</Text>
            {customer.company && customer.name ? (
              <Text style={styles.profileCompany}>{`Contact: ${customer.name}`}</Text>
            ) : null}

            {customer.customerSegment === 'doctor' ? (
              <View style={[styles.cdBadge, styles.cdBadgePrimary]}>
                <Ionicons name="medical" size={11} color={colors.primary} />
                <Text style={[styles.cdBadgeText, styles.cdBadgeTextPrimary]}>Doctor / Healthcare Professional</Text>
              </View>
            ) : isCash ? (
              <View style={[styles.cdBadge, styles.cdBadgeWarning]}>
                <Ionicons name="cash" size={11} color={colors.warning} />
                <Text style={[styles.cdBadgeText, styles.cdBadgeTextWarning]}>Cash Customer</Text>
              </View>
            ) : (
              <View style={[styles.cdBadge, styles.cdBadgePrimary]}>
                <Ionicons name="business" size={11} color={colors.primary} />
                <Text style={[styles.cdBadgeText, styles.cdBadgeTextPrimary]}>GST Customer</Text>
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
              <View style={styles.cdAddressBody}>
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
              <View style={styles.cdAddressBody}>
                <Text style={styles.infoLabel}>Address</Text>
                {customer.shippingSameAsBilling ? (
                  <Text style={[styles.infoValue, styles.cdAddressMuted]}>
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
                <Text style={[styles.infoValue, customer.regularBalance > 0 ? styles.cdBalanceSuccess : styles.cdBalanceMuted]}>
                  {formatMoney(customer.regularBalance)}
                </Text>
              </View>
            </View>

            <View style={styles.infoItem}>
              <Ionicons name="wallet-outline" size={16} color={colors.warning} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Challan Balance (Cash/No GST) {customer.recordTracking === 'cash_ledger' ? '⭐ (Active Ledger)' : ''}</Text>
                <Text style={[styles.infoValue, (customer.cashBalance || 0) > 0 ? styles.cdBalanceWarning : styles.cdBalanceMuted]}>
                  {formatMoney((customer.cashBalance || 0))}
                </Text>
              </View>
            </View>

            <View style={styles.infoItem}>
              <Ionicons name="ribbon" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Sales Volume & Payment Terms</Text>
                <Text style={styles.infoValue}><Money value={customer.salesVolume} compact style={styles.infoValue} /> | {customer.paymentTerms || 'Net 30'}</Text>
              </View>
            </View>

          </View>

          {/* Storefront E-Commerce Order History */}
          <DetailSection title="Sales Order History">
            {loadingCustomer360 ? (
              <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
            ) : customerOrders.length === 0 ? (
              <Text style={[styles.cdEmptyText, styles.cdEmptyTextItalic]}>
                No Sales Orders found for this customer.
              </Text>
            ) : (
              <View style={styles.cdStack}>
                {customerOrders.map((o) => {
                  const tone = getOrderStatusColor(o.status);
                  return (
                    <View key={o._id} style={styles.cdOrderCard}>
                      <View style={styles.cdOrderBody}>
                        <Text style={styles.cdOrderRef}>
                          #{o._id.substring(o._id.length - 8).toUpperCase()}
                        </Text>
                        <Text style={styles.cdOrderMeta}>
                          Date: {formatDate(o.createdAt)}  |  Amt: {formatMoneyAuto(o.totalAmount)}
                        </Text>
                      </View>
                      <View style={[styles.cdStatusPill, statusPillStyle(tone)]}>
                        <Text style={[styles.cdStatusText, statusTextStyle(tone)]}>{o.status}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </DetailSection>

          {customer360Error ? (
            <View style={styles.cdErrorBlock}>
              <Text accessibilityRole="alert" style={styles.cdErrorText}>{customer360Error}</Text>
              <TouchableOpacity
                onPress={() => setCustomer360RefreshKey(value => value + 1)}
                accessibilityRole="button"
                accessibilityLabel="Retry loading customer activity"
                style={styles.cdRetryBtn}
              >
                <Text style={styles.cdRetryText}>Retry customer activity</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {canViewCustomerLedger ? (
            <DetailSection title="Financial Position">
              {loadingCustomer360 ? (
                <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
              ) : customerLedger ? (
                <View style={styles.cdLedgerCard}>
                  <LedgerRow label="Opening balance" value={`${formatMoneyAuto(Number(customerLedger.openingBalance || 0))}`} />
                  <LedgerRow label="Finalized invoices (debit)" value={`${formatMoneyAuto(Number(customerLedger.periodDebit || 0))}`} />
                  <LedgerRow label="Receipts / credits" value={`${formatMoneyAuto(Number(customerLedger.periodCredit || 0))}`} success />
                  <LedgerRow label="Closing balance" value={`${formatMoneyAuto(Number(customerLedger.closingBalance || 0))}`} strong divider />
                  <Text style={styles.cdLedgerNote}>Read-only posted ledger. Cash entries follow the user's existing cash-access permission.</Text>
                  {(customerLedger.entries || []).slice(-8).reverse().map((entry: any) => (
                    <View key={entry.id} style={styles.cdLedgerEntry}>
                      <View style={styles.cdLedgerEntryBody}>
                        <Text style={styles.cdLedgerEntryTitle}>{entry.documentType} · {entry.documentNo || '—'}</Text>
                        <Text style={styles.cdLedgerEntryDate}>{entry.date ? formatDate(entry.date) : 'Date unavailable'}</Text>
                      </View>
                      <Money value={Number(entry.debit || entry.credit || 0)} compact style={styles.cdLedgerValuePlain} />
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.cdEmptyText}>Financial ledger is unavailable or has no posted activity.</Text>
              )}
            </DetailSection>
          ) : null}

          <DetailSection title="Recent Activity Timeline">
            {loadingCustomer360 ? (
              <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
            ) : customerTimeline.length === 0 ? (
              <Text style={styles.cdEmptyText}>No dated customer activity is available in the records you can access.</Text>
            ) : (
              <View style={styles.cdStack}>
                {customerTimeline.map((event: any) => (
                  <TouchableOpacity
                    key={event.id}
                    disabled={!event.route}
                    onPress={() => event.route && router.push(event.route as any)}
                    accessibilityRole={event.route ? 'button' : undefined}
                    accessibilityLabel={event.route ? `Open ${event.title} workspace for ${event.reference}` : undefined}
                    style={[styles.cdTimelineRow, !event.route && styles.cdTimelineRowDim]}
                  >
                    <View style={styles.cdTimelineDot} />
                    <View style={styles.cdTimelineBody}>
                      <View style={styles.cdTimelineTop}>
                        <Text style={styles.cdTimelineTitle}>{event.title} · {event.reference}</Text>
                        <Text style={styles.cdTimelineDate}>{formatDate(event.date)}</Text>
                      </View>
                      <Text style={styles.cdTimelineDetail}>{event.detail}{event.amount > 0 ? ` · ${formatMoneyAuto(event.amount)}` : ''}</Text>
                      {event.route ? <Text style={styles.cdTimelineLink}>Open source workspace →</Text> : null}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </DetailSection>

          {canViewCustomerReturns ? (
            <DetailSection title="Sales Return History">
              {loadingCustomer360 ? (
                <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
              ) : customerReturns.length === 0 ? (
                <Text style={[styles.cdEmptyText, styles.cdEmptyTextItalic]}>No sales returns found for this customer.</Text>
              ) : (
                <View style={styles.cdStack}>
                  {customerReturns.map((row: any) => (
                    <View key={row._id} style={styles.cdReturnRow}>
                      <View style={styles.cdReturnBody}>
                        <Text style={styles.cdReturnRef}>{row.returnNo || `Return ${String(row._id || '').slice(-8).toUpperCase()}`}</Text>
                        <Text style={styles.cdReturnDate}>{row.createdAt ? formatDate(row.createdAt) : 'Date unavailable'}</Text>
                      </View>
                      <Text style={styles.cdReturnStatus}>{String(row.status || 'unknown').toUpperCase()}</Text>
                    </View>
                  ))}
                </View>
              )}
            </DetailSection>
          ) : null}

          <View style={styles.cdFooterRow}>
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
    </AppModal>
  );
}
