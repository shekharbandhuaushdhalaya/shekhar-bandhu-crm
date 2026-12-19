import { formatDate, formatMoneyAuto } from '../../../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, Customer } from '../../../../utils/api';
import type { CustomerPricingRule, Order, PartyLedger, PartyLedgerEntry, SalesReturn, SalesReturnPage } from '../../../../utils/api';
import { messageOf } from '../../../../utils/errorMessage';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { useRouter, type Href } from 'expo-router';
import { createStyles } from '../customerStyles';
import { Money } from '../../../../components/Money';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { EntityHeader } from '../../../../components/EntityHeader';
import { useConfirm } from '../../../../utils/ConfirmContext';
import { CustomerPricingModal } from './CustomerPricingModal';

/** Orders, ledger rows, returns and dispatches merged into one dated list. */
type TimelineEvent = {
  id: string;
  date?: string;
  title: string;
  reference: string;
  detail: string;
  amount: number;
  route: Href | null;
};

const statusPillStyle = (tone: string, surface: string) => ({ borderColor: tone, backgroundColor: surface });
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

type CustomerDetailProps = { customer: Customer | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: () => void };

// One body per customer: the 360 fetch belongs to the customer being viewed, and closing
// the dialog drops the fetched rows instead of clearing them through an effect.
export default function CustomerDetailModal(props: CustomerDetailProps) {
  if (!props.visible || !props.customer) return null;
  return <CustomerDetailBody key={props.customer._id} {...props} customer={props.customer} />;
}

const CustomerDetailBody = ({
  customer, visible, onClose, onDeleted, onEdit
}: CustomerDetailProps & { customer: Customer }) => {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const perm = usePermission();
  const { confirm } = useConfirm();
  const canViewCustomerLedger = perm.can('payment:view');
  const canViewCustomerReturns = perm.can('salesreturn:view');
  const canViewPricing = perm.can('pricing:view');
  const canEditPricing = perm.can('pricing:edit');
  const canDeletePricing = perm.can('pricing:delete');

  const [customerOrders, setCustomerOrders] = React.useState<Order[]>([]);
  const [customerLedger, setCustomerLedger] = React.useState<PartyLedger | null>(null);
  const [customerReturns, setCustomerReturns] = React.useState<SalesReturn[]>([]);
  const [loadingCustomer360, setLoadingCustomer360] = React.useState(true);
  const [customer360Error, setCustomer360Error] = React.useState('');
  const [customer360RefreshKey, setCustomer360RefreshKey] = React.useState(0);
  const [pricingRules, setPricingRules] = React.useState<CustomerPricingRule[]>([]);
  const [pricingEditor, setPricingEditor] = React.useState<{ open: boolean; rule: CustomerPricingRule | null }>({ open: false, rule: null });
  const [deletingPricingId, setDeletingPricingId] = React.useState('');
  const customer360Request = React.useRef(0);

  React.useEffect(() => {
    const requestId = ++customer360Request.current;
    let active = true;
    // The id is the trigger; the rest of the record may change without a refetch.
    const customerId = customer._id;

    const fetchCustomer360 = async () => {
      const jobs: [
        Promise<Order[] | { data: Order[] }>,
        Promise<PartyLedger | null>,
        Promise<SalesReturnPage | SalesReturn[] | null>,
        Promise<CustomerPricingRule[] | null>,
      ] = [
        api.getOrders(1, 25, customerId),
        canViewCustomerLedger
          ? api.requestJson<PartyLedger>(`/payments/ledger/Customer/${encodeURIComponent(customerId)}?page=1&limit=25`)
          : Promise.resolve(null),
        canViewCustomerReturns
          ? api.requestJson<SalesReturnPage | SalesReturn[]>(`/sales-returns?customerId=${encodeURIComponent(customerId)}&page=1&limit=25`)
          : Promise.resolve(null),
        canViewPricing ? api.getCustomerPricing(customerId) : Promise.resolve(null),
      ];
      const results = await Promise.allSettled(jobs);
      if (!active || requestId !== customer360Request.current) return;

      const failures: string[] = [];
      if (results[0].status === 'fulfilled') {
        const result = results[0].value;
        setCustomerOrders(Array.isArray(result) ? result : result.data);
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
        // null means the caller lacks salesreturn:view, not that the fetch failed.
        setCustomerReturns(!result ? [] : Array.isArray(result) ? result : result.items);
      } else {
        setCustomerReturns([]);
        failures.push('sales returns');
      }
      if (results[3].status === 'fulfilled') {
        // null means the caller lacks pricing:view, not that the fetch failed.
        setPricingRules(results[3].value || []);
      } else {
        setPricingRules([]);
        failures.push('special pricing');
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
  }, [customer._id, canViewCustomerLedger, canViewCustomerReturns, canViewPricing, customer360RefreshKey]);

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
    } catch (err: unknown) {
      showToast(messageOf(err, 'Failed to delete customer'), 'error');
    }
  };

  const handleDeletePricing = (rule: CustomerPricingRule) => {
    const itemName = rule.productId?.name || rule.rawMaterialId?.name || 'this item';
    const itemType = rule.productId ? 'product' : rule.rawMaterialId ? 'rawMaterial' : 'rule';
    const itemId = rule.productId?._id || rule.rawMaterialId?._id || rule._id;
    confirm({
      title: 'Remove this special price?',
      description: `${customer.company || customer.name || 'This customer'} goes back to the list price for ${itemName}. The rule is deleted, not archived.`,
      confirmLabel: 'Remove price',
      destructive: true,
      iconName: 'trash-outline',
      onConfirm: async () => {
        setDeletingPricingId(rule._id);
        try {
          const removed = await api.deleteCustomerPricing(customer._id, itemType, itemId);
          if (!removed) throw new Error('remove failed');
          setPricingRules(rows => rows.filter(row => row._id !== rule._id));
          showToast(`Special price for ${itemName} removed.`, 'success');
        } catch (err) {
          showToast(messageOf(err, 'The special price could not be removed.'), 'error');
        } finally {
          setDeletingPricingId('');
        }
      },
    });
  };

  const isCash = !customer.gstin || !customer.gstin.trim();
  const billing = customer.billingAddress || { street: '', city: '', pin: '', state: '' };
  const shipping = customer.shippingAddress || { street: '', city: '', pin: '', state: '' };
  const ledgerRoute = (entry: PartyLedgerEntry): Href => {
    if (entry.sourceType === 'payment') return `/payments?paymentId=${encodeURIComponent(entry.id)}` as Href;
    if (entry.sourceType === 'credit-note' || entry.sourceType === 'debit-note') return `/credit-notes?noteId=${encodeURIComponent(entry.id)}` as Href;
    if (entry.sourceType === 'invoice' && entry.documentNo) return `/invoices/sale?search=${encodeURIComponent(entry.documentNo)}` as Href;
    return '/payments' as Href;
  };

  const events: TimelineEvent[] = [
    ...customerOrders.flatMap((row): TimelineEvent[] => [
      { id: `order-${row._id}`, date: row.createdAt, title: 'Sales order', reference: row.orderNo || String(row._id || '').slice(-8).toUpperCase(), detail: row.status || 'Status unavailable', amount: Number(row.totalAmount || 0), route: `/sales-workspace?tab=orders&viewOrderId=${encodeURIComponent(row._id)}` as Href },
      // enrichOrders() sends no amount on the Challan rollup, so the timeline shows none.
      ...(row.challans || []).map((challan): TimelineEvent => ({ id: `challan-${challan._id}`, date: challan.date || challan.createdAt, title: 'Sale challan', reference: challan.challanNo || String(challan._id || '').slice(-8).toUpperCase(), detail: challan.inventoryPostingStatus || challan.status || 'Status unavailable', amount: 0, route: `/sales-workspace?tab=challans&viewChallanId=${encodeURIComponent(challan._id)}` as Href })),
      ...(row.invoices || []).map((invoice): TimelineEvent => ({ id: `invoice-${invoice._id}`, date: invoice.date || invoice.createdAt, title: 'Sales invoice', reference: invoice.invoiceNo || String(invoice._id || '').slice(-8).toUpperCase(), detail: invoice.isFinalized ? (invoice.status || 'Finalized') : 'Draft', amount: Number(invoice.amount || 0), route: invoice.invoiceNo ? `/invoices/sale?search=${encodeURIComponent(invoice.invoiceNo)}` as Href : null })),
      ...(row.dispatches || []).map((dispatch): TimelineEvent => ({ id: `dispatch-${dispatch._id}`, date: dispatch.deliveredAt || dispatch.createdAt, title: 'Dispatch', reference: dispatch.dispatchNo || String(dispatch._id || '').slice(-8).toUpperCase(), detail: dispatch.status || 'Status unavailable', amount: 0, route: `/inventorydispatch?search=${encodeURIComponent(dispatch.dispatchNo || '')}&viewDispatchId=${encodeURIComponent(dispatch._id)}` as Href })),
    ]),
    ...(customerLedger?.entries || []).map((row): TimelineEvent => ({ id: `ledger-${row.id}`, date: row.date, title: row.documentType || 'Ledger entry', reference: row.documentNo || '', detail: row.debit > 0 ? 'Debit' : 'Credit', amount: Number(row.debit || row.credit || 0), route: ledgerRoute(row) })),
    ...customerReturns.map((row): TimelineEvent => ({ id: `return-${row._id}`, date: row.createdAt, title: 'Sales return', reference: row.returnNo || String(row._id || '').slice(-8).toUpperCase(), detail: row.status || 'Status unavailable', amount: Number(row.totalAmount || 0), route: `/sales-returns?returnId=${encodeURIComponent(row._id)}` as Href })),
  ];
  const customerTimeline = events
    .filter((event) => Boolean(event.date && Number.isFinite(new Date(event.date).getTime())))
    .filter((event, index, all) => all.findIndex((candidate) => candidate.id === event.id) === index)
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
    .slice(0, 20);

  return (
    <>
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Customer details"
        subtitle={customer.company || customer.name || undefined}
        size="lg"
        bodyPadding="normal"
      >
            <EntityHeader
              initial={customer.company || customer.name || 'C'}
              title={customer.company || customer.name || 'N/A'}
              subtitle={customer.company && customer.name ? `Contact: ${customer.name}` : undefined}
            >
              {customer.customerSegment === 'doctor' ? (
                <View style={[styles.cdBadge, styles.cdBadgePrimary]}>
                  <Ionicons name="medical" size={11} color={colors.primary} />
                  <Text style={[styles.cdBadgeText, styles.cdBadgeTextPrimary]}>Doctor / Healthcare Professional</Text>
                </View>
              ) : isCash ? (
                <View style={[styles.cdBadge, styles.cdBadgeWarning]}>
                  <Ionicons name="cash" size={11} color={colors.warning} />
                  <Text style={[styles.cdBadgeText, styles.cdBadgeTextWarning]}>Cash customer</Text>
                </View>
              ) : (
                <View style={[styles.cdBadge, styles.cdBadgePrimary]}>
                  <Ionicons name="business" size={11} color={colors.primary} />
                  <Text style={[styles.cdBadgeText, styles.cdBadgeTextPrimary]}>GST customer</Text>
                </View>
              )}
            </EntityHeader>

            <View style={styles.infoGrid}>
              <View style={styles.infoSectionHeader}>
                <Text style={styles.infoSectionTitle}>General profile</Text>
              </View>
              <View style={styles.infoItem}>
                <Ionicons name="person" size={16} color={colors.primary} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>Contact person</Text>
                  <Text style={styles.infoValue}>{customer.contactPerson || customer.name || 'N/A'}</Text>
                </View>
              </View>
              <View style={styles.infoItem}>
                <Ionicons name="call" size={16} color={colors.success} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>Phone number</Text>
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
                <Text style={styles.infoSectionTitle}>Billing address</Text>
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
                <Text style={styles.infoSectionTitle}>Shipping address</Text>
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
                    <Money value={customer.regularBalance} />
                  </Text>
                </View>
              </View>

              <View style={styles.infoItem}>
                <Ionicons name="wallet-outline" size={16} color={colors.warning} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>Challan Balance (Cash/No GST) {customer.recordTracking === 'cash_ledger' ? '⭐ (Active Ledger)' : ''}</Text>
                  <Text style={[styles.infoValue, (customer.cashBalance || 0) > 0 ? styles.cdBalanceWarning : styles.cdBalanceMuted]}>
                    <Money value={(customer.cashBalance || 0)} />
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

            {canViewPricing ? (
              <DetailSection title="Special pricing">
                {loadingCustomer360 ? (
                  <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
                ) : pricingRules.length === 0 ? (
                  <Text style={[styles.cdEmptyText, styles.cdEmptyTextItalic]}>
                    This customer pays the list price for every item.
                  </Text>
                ) : (
                  <View style={styles.cdStack}>
                    {pricingRules.map(rule => {
                      const itemName = rule.productId?.name || rule.rawMaterialId?.name || 'Unknown item';
                      const kind = rule.productId ? 'Product' : rule.rawMaterialId ? 'Raw material' : 'Rule';
                      const price = rule.customRate != null
                        ? `${formatMoneyAuto(rule.customRate)} / unit`
                        : rule.discountPercent ? `${rule.discountPercent}% off list` : 'No effect';
                      const tiers = rule.volumeTiers?.length ? ` · ${rule.volumeTiers.length} quantity break${rule.volumeTiers.length === 1 ? '' : 's'}` : '';
                      return (
                        <View key={rule._id} style={styles.cdPricingRow}>
                          <View style={styles.cdPricingBody}>
                            <Text style={styles.cdPricingItem}>{itemName}</Text>
                            <Text style={styles.cdPricingMeta}>
                              {kind} · {price}{rule.validUntil ? ` · until ${formatDate(rule.validUntil)}` : ''}{tiers}
                            </Text>
                          </View>
                          <View style={styles.cdPricingActions}>
                            {canEditPricing ? (
                              <WorkspaceButton label="Edit" size="sm" variant="secondary" onPress={() => setPricingEditor({ open: true, rule })} accessibilityLabel={`Edit the special price for ${itemName}`} />
                            ) : null}
                            {canDeletePricing ? (
                              <WorkspaceButton label="Remove" size="sm" variant="danger" icon="trash-outline" loading={deletingPricingId === rule._id} onPress={() => handleDeletePricing(rule)} accessibilityLabel={`Remove the special price for ${itemName}`} />
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
                {canEditPricing ? (
                  <WorkspaceButton label="Add special price" icon="add" variant="secondary" size="sm" style={styles.cdPricingAdd} onPress={() => setPricingEditor({ open: true, rule: null })} />
                ) : null}
              </DetailSection>
            ) : null}

            {/* Storefront E-Commerce Order History */}
            <DetailSection title="Sales order history">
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
                            Date: {formatDate(o.createdAt)}  |  Amt: <Money value={o.totalAmount} compact />
                          </Text>
                        </View>
                        <View style={[styles.cdStatusPill, statusPillStyle(tone, colors.bg.secondary)]}>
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
                <WorkspaceButton label="Retry customer activity" onPress={() => setCustomer360RefreshKey(value => value + 1)} variant="secondary" />
              </View>
            ) : null}

            {canViewCustomerLedger ? (
              <DetailSection title="Financial position">
                {loadingCustomer360 ? (
                  <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
                ) : customerLedger ? (
                  <View style={styles.cdLedgerCard}>
                    <LedgerRow label="Opening balance" value={`${formatMoneyAuto(Number(customerLedger.openingBalance || 0))}`} />
                    <LedgerRow label="Finalized invoices (debit)" value={`${formatMoneyAuto(Number(customerLedger.periodDebit || 0))}`} />
                    <LedgerRow label="Receipts / credits" value={`${formatMoneyAuto(Number(customerLedger.periodCredit || 0))}`} success />
                    <LedgerRow label="Closing balance" value={`${formatMoneyAuto(Number(customerLedger.closingBalance || 0))}`} strong divider />
                    <Text style={styles.cdLedgerNote}>Read-only posted ledger. Cash entries follow the user's existing cash-access permission.</Text>
                    {(customerLedger.entries || []).slice(-8).reverse().map((entry) => (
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

            <DetailSection title="Recent activity timeline">
              {loadingCustomer360 ? (
                <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
              ) : customerTimeline.length === 0 ? (
                <Text style={styles.cdEmptyText}>No dated customer activity is available in the records you can access.</Text>
              ) : (
                <View style={styles.cdStack}>
                  {customerTimeline.map((event) => (
                    <TouchableOpacity
                      key={event.id}
                      disabled={!event.route}
                      onPress={() => event.route && router.push(event.route)}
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
              <DetailSection title="Sales return history">
                {loadingCustomer360 ? (
                  <ActivityIndicator size="small" color={colors.primary} style={styles.cdSpinner} />
                ) : customerReturns.length === 0 ? (
                  <Text style={[styles.cdEmptyText, styles.cdEmptyTextItalic]}>No sales returns found for this customer.</Text>
                ) : (
                  <View style={styles.cdStack}>
                    {customerReturns.map((row) => (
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
              {perm.can('customer:edit') && <WorkspaceButton label="Edit details" onPress={onEdit} variant="primary" icon="create-outline" />}
              {perm.can('customer:delete') && (
                <WorkspaceButton label="Delete" onPress={handleDelete} variant="danger" icon="trash-outline" />
              )}
            </View>
      </AppModal>
    {/* A second AppModal, not a nested one: the editor opens over the customer record. */}
    <CustomerPricingModal
      customerId={customer._id}
      rule={pricingEditor.rule}
      visible={pricingEditor.open}
      onClose={() => setPricingEditor({ open: false, rule: null })}
      onSaved={saved => {
        setPricingRules(rows => (rows.some(row => row._id === saved._id)
          ? rows.map(row => (row._id === saved._id ? saved : row))
          : [...rows, saved]));
        setPricingEditor({ open: false, rule: null });
        showToast(`Special price for ${saved.productId?.name || saved.rawMaterialId?.name || 'the item'} saved.`, 'success');
      }}
    />
    </>
  );
};
