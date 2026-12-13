import { formatDate, formatMoneyAuto } from '../../utils/format';
import { AppModal } from '../../components/AppModal';
import { ListToolbar } from '../../components/ListToolbar';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { DataTable, Column } from '../../components/DataTable';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, DeviceEventEmitter, Platform, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Spacing, Radius, LightColors, Shadows, Typography, getStatusTone, withAlpha } from '../../constants/theme';
import { api, Order } from '../../utils/api';
import { unwrapPage } from '../../utils/api/core';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { FormField } from '../../components/FormField';
import { InlineAlert } from '../../components/InlineAlert'
import { webFieldStyle } from '../../utils/webStyles';
import { Money } from '../../components/Money';

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [search, setSearch] = useListState('orders_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'all' | 'pending' | 'processing' | 'shipped' | 'delivered'>('orders_statusFilter', 'all');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [page, setPage] = useListState('orders_page', 1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const loadRequestRef = useRef(0);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Detail Modal State
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Edit Order States
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCourierName, setEditCourierName] = useState('');
  const [editTrackingId, setEditTrackingId] = useState('');
  const [editCourierLink, setEditCourierLink] = useState('');
  const [editAdminNotes, setEditAdminNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const { showToast } = useToast();
  const router = useRouter();

  const handleCreateChallan = (order: Order) => {
    setSelectedOrder(null);
    // Website orders are fulfilled from the Sales Workspace. The old
    // StockMovement screen is a read-only archive and cannot create Challans.
    router.push(`/sales-workspace?tab=orders&orderId=${encodeURIComponent(order._id)}`);
  };

  // Lazy loading state

  const [totalPages, setTotalPages] = useState(1);
  const limit = 50;

  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    if (page === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const res = unwrapPage(await api.getOrders(page, limit), page, limit);
      if (requestId !== loadRequestRef.current) return;
      {
        if (page === 1) {
          setOrders(res.data);
        } else {
          setOrders(prev => {
            const existingIds = new Set(prev.map(o => o._id));
            const newOrders = res.data.filter((o: Order) => !existingIds.has(o._id));
            return [...prev, ...newOrders];
          });
        }
        setTotalPages(res.totalPages || 1);
      }
      {
        setOrders(Array.isArray(res) ? res : []);
        setTotalPages(1);
      }
      setLoadError('');
    } catch (err: any) {
      if (requestId === loadRequestRef.current) {
        setLoadError(err.message || 'Unable to load orders. Please retry.');
        console.error(err);
        showToast('Failed to load orders: ' + err.message, 'error');
      }
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [page, showToast]);

  useEffect(() => {
    load();
    const sub1 = DeviceEventEmitter.addListener('new_web_order_event', () => load());
    const sub2 = DeviceEventEmitter.addListener('inventory_updated_event', () => load());
    const sub3 = DeviceEventEmitter.addListener('order_updated_event', () => load());
    return () => {
      loadRequestRef.current += 1;
      sub1.remove();
      sub2.remove();
      sub3.remove();
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const handleUpdateStatus = async (id: string, newStatus: 'pending' | 'processing') => {
    setActionLoading(id);
    try {
      await api.updateOrderStatus(id, newStatus);
      await load();
      if (selectedOrder && selectedOrder._id === id) {
        setSelectedOrder(prev => prev ? { ...prev, status: newStatus } : null);
      }
      showToast(`Order status updated to ${newStatus.toUpperCase()}`, 'success');
    } catch (err: any) {
      showToast('Failed to update order status: ' + err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleOpenEdit = (order: Order) => {
    setEditingOrder(order);
    setEditName(order.name);
    setEditEmail(order.email);
    setEditPhone(order.phone);
    setEditAddress(order.shippingAddress);
    setEditCourierName((order as any).courierName || '');
    setEditTrackingId((order as any).trackingId || '');
    setEditCourierLink((order as any).courierLink || '');
    setEditAdminNotes((order as any).adminNotes || '');
  };

  const handleSaveEdit = async () => {
    if (!editingOrder) return;
    if (!editName.trim() || !editEmail.trim() || !editPhone.trim() || !editAddress.trim()) {
      showToast('All customer detail fields are required.', 'error');
      return;
    }

    setSavingEdit(true);
    try {
      await (api as any).updateOrderDetails(editingOrder._id, {
        name: editName,
        email: editEmail,
        phone: editPhone,
        shippingAddress: editAddress,
        courierName: editCourierName,
        trackingId: editTrackingId,
        courierLink: editCourierLink,
        adminNotes: editAdminNotes
      });
      setEditingOrder(null);
      await load();
      if (selectedOrder && selectedOrder._id === editingOrder._id) {
        setSelectedOrder(prev => prev ? {
          ...prev,
          name: editName,
          email: editEmail,
          phone: editPhone,
          shippingAddress: editAddress,
          courierName: editCourierName,
          trackingId: editTrackingId,
          courierLink: editCourierLink,
          adminNotes: editAdminNotes
        } as any : null);
      }
      showToast('Order details updated successfully.', 'success');
    } catch (err: any) {
      showToast('Failed to save order details: ' + err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const filteredOrders = orders.filter(o => {
    const matchesTab = activeTab === 'all' || o.status === activeTab;
    if (!matchesTab) return false;
    if (!debouncedSearch) return true;
    const lower = debouncedSearch.toLowerCase();
    return (
      o.name.toLowerCase().includes(lower) ||
      o.email.toLowerCase().includes(lower) ||
      o.phone.toLowerCase().includes(lower) ||
      o.shippingAddress.toLowerCase().includes(lower) ||
      ((o as any).courierName && (o as any).courierName.toLowerCase().includes(lower)) ||
      ((o as any).trackingId && (o as any).trackingId.toLowerCase().includes(lower)) ||
      o._id.toLowerCase().includes(lower)
    );
  });

  const columns: Column<Order>[] = [
    {
      key: 'orderId',
      title: 'Order & Date',
      width: 140,
      render: (o) => (
        <View style={styles.cellCenterTight}>
          <Text style={styles.orderIdText} numberOfLines={1}>#{o._id.slice(-6)}</Text>
          <Text style={styles.orderDate}>{formatDate(o.createdAt)}</Text>
        </View>
      )
    },
    {
      key: 'customer',
      title: 'Customer',
      flex: 2,
      render: (o) => (
        <View style={styles.cellCenterTight}>
          <Text style={styles.primaryText} numberOfLines={1}>{o.name}</Text>
          <Text style={styles.subText} numberOfLines={1}>Phone: {o.phone}</Text>
        </View>
      )
    },
    {
      key: 'items',
      priority: 'secondary',
      title: 'Items',
      flex: 1.2,
      hideOnMobile: true,
      render: (o) => (
        <View style={styles.cellCenterTight}>
          <Text style={styles.primaryText}>{o.items.length} {o.items.length === 1 ? 'Item' : 'Items'}</Text>
          <Text style={styles.subText} numberOfLines={1}>{o.items.map(i => i.name).join(', ')}</Text>
        </View>
      )
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 120,
      render: (o) => (
        <View style={styles.cellCenterTight}>
          <Money value={(o.totalAmount || 0)} compact style={[styles.primaryText, { color: colors.success, fontWeight: '600' }]} />
        </View>
      )
    },
    {
      key: 'status',
      title: 'Status',
      width: 130,
      render: (o) => (
        <View style={styles.fillPaddingVerticalTightCenterStart}>
          <StatusPill label={<>{o.status.charAt(0).toUpperCase() + o.status.slice(1)}</>} status={o.status} />
        </View>
      )
    },
    {
      key: 'action',
      title: 'Action',
      width: 200,
      render: (o) => (
        <View style={styles.fillPaddingVerticalTightRowGapTightCenterStart}>
          <TouchableOpacity
            style={[styles.actionPillBtn, { backgroundColor: withAlpha(colors.primary, 0.082), borderColor: colors.primary }]}
            onPress={() => setSelectedOrder(o)}
          >
            <Ionicons name="eye-outline" size={13} color={colors.primary} />
            <Text style={[styles.actionPillText, { color: colors.primary }]}>View</Text>
          </TouchableOpacity>

          {o.status === 'pending' && (
            <TouchableOpacity
              style={[styles.actionPillBtn, { backgroundColor: withAlpha(colors.warning, 0.082), borderColor: colors.warning }]}
              onPress={() => handleUpdateStatus(o._id, 'processing')}
            >
              <Ionicons name="cog-outline" size={13} color={colors.warning} />
              <Text style={[styles.actionPillText, { color: colors.warning }]}>Process</Text>
            </TouchableOpacity>
          )}

          {o.hasChallan ? (
            <View style={[styles.actionPillBtn, { backgroundColor: colors.bg.secondary, borderColor: colors.border, maxWidth: 110 }]}>
              <Ionicons name="checkmark-done" size={13} color={colors.text.muted} />
              <Text style={[styles.actionPillText, { color: colors.text.muted, flexShrink: 1 }]} numberOfLines={1} ellipsizeMode="tail">{o.challanNo || 'Challan'}</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.actionPillBtn, { backgroundColor: colors.infoLight, borderColor: colors.info }]}
              onPress={() => handleCreateChallan(o)}
            >
              <Ionicons name="document-attach-outline" size={13} color={colors.info} />
              <Text style={[styles.actionPillText, { color: colors.info }]}>Challan</Text>
            </TouchableOpacity>
          )}
        </View>
      )
    }
  ];

  return (
    <View style={styles.screen}>

      {/* Integrated Search & Filter Header */}
      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        itemCount={filteredOrders ? filteredOrders.length : 0}
        totalCount={orders ? orders.length : 0}
        searchPlaceholder="Search orders by customer, tracking, address..."
        renderFilters={() => (
          <>
            {Platform.OS === 'web' ? (
              <select
                value={activeTab}
                onChange={(e: any) => setActiveTab(e.target.value)}
                style={webFieldStyle(colors, { background: colors.bg.secondary, fontWeight: 600, minHeight: 38, height: 38, cursor: 'pointer' }, { padding: '6px 12px' })}
              >
                <option value="all">All Statuses ({orders.length})</option>
                <option value="pending">Pending ({orders.filter(o => o.status === 'pending').length})</option>
                <option value="processing">Processing ({orders.filter(o => o.status === 'processing').length})</option>
                <option value="shipped">Shipped ({orders.filter(o => o.status === 'shipped').length})</option>
                <option value="delivered">Delivered ({orders.filter(o => o.status === 'delivered').length})</option>
              </select>
            ) : (
              <View style={styles.width160}>
                <ResponsiveSelect
                  value={activeTab}
                  onChange={(val) => setActiveTab(val as any)}
                  options={[
                    { label: `All Statuses (${orders.length})`, value: 'all' },
                    { label: `Pending (${orders.filter(o => o.status === 'pending').length})`, value: 'pending' },
                    { label: `Processing (${orders.filter(o => o.status === 'processing').length})`, value: 'processing' },
                    { label: `Shipped (${orders.filter(o => o.status === 'shipped').length})`, value: 'shipped' },
                    { label: `Delivered (${orders.filter(o => o.status === 'delivered').length})`, value: 'delivered' },
                  ]}
                  style={styles.backgroundColorSecondaryBorderColorBorderBorderRadiusSmHeight38PaddingHorizontalSnug}
                />
              </View>
            )}
          </>
        )}
      />

      <View style={styles.fillPaddingLgPaddingBottomXl}>
        {loadError ? <InlineAlert message={loadError} onRetry={load} /> : null}
        <DataTable
          data={filteredOrders || []}
          columns={columns}
          keyExtractor={(item: any, index: number) => item._id || String(index)}
          minWidth={1100}
          embedded
          containerStyle={{ flex: 1, height: '100%' }}
          onRowPress={(o: any) => setSelectedOrder(o)}
          rowStyle={(o: any) => {
            const tone = getStatusTone(o.status);
            const color = tone === 'neutral' ? colors.text.secondary : colors[tone];
            return {
              backgroundColor: withAlpha(color, 0.039),
              borderColor: color,
            };
          }}
          isRefreshing={refreshing}
          isLoading={loading}
          onRefresh={onRefresh}
          onLoadMore={page < totalPages ? () => {
            if (!loading && !loadingMore) setPage(p => p + 1);
          } : undefined}
          hasMore={page < totalPages}
          isLoadingMore={loadingMore}
          ListEmptyComponent={
            <EmptyState 
              title={search ? <>No orders found for "{search}"</> : <>No orders found</>} 
              message={!search ? <>{activeTab === 'all' ? 'No B2B orders have been placed yet.' : `No orders with status "${activeTab}" found.`}</> : undefined}
              actionLabel={search ? 'Clear Search' : undefined}
              onAction={search ? () => setSearch('') : undefined}
            />
          }
        />
      </View>

      {/* Order Detail Modal Drawer */}
      {selectedOrder && (
        <AppModal
          visible={selectedOrder !== null}
          onClose={() => setSelectedOrder(null)}
          title={`Order details #${selectedOrder._id}`}
          subtitle={`Placed on ${formatDate(selectedOrder.createdAt, 'dateTime')}`}
          size="md"
        >
          <View style={styles.gapCompact}>
              {/* Status Bar */}
              <View style={styles.summaryBar}>
                <View>
                  <Text style={styles.bodySmFontWeight600ColorSecondary}>Order status</Text>
                  <View style={styles.rowCenterGap5MarginTopXxs}>
                    <Ionicons name="business-outline" size={13} color={colors.primary} />
                    <Text style={styles.eyebrowColorPrimaryFontWeight600}>
                      Routed to: {(selectedOrder as any).paymentMethod === 'COD' ? 'Courier COD Clearing' : 'Razorpay Online Clearing'}
                    </Text>
                  </View>
                </View>
                <StatusPill  label={<>
                    {selectedOrder.status.charAt(0).toUpperCase() + selectedOrder.status.slice(1)}
                  </>} status={selectedOrder.status} />
              </View>

              {/* Customer Details Card */}
              <View style={styles.customerBox}>
                <View style={styles.rowBetweenCenterMarginBottomTight}>
                  <Text style={styles.boxTitle}>Customer Contact Details</Text>
                  <TouchableOpacity style={styles.editBtn} onPress={() => { handleOpenEdit(selectedOrder); }}>
                    <Ionicons name="pencil-outline" size={13} color={colors.primary} />
                    <Text style={styles.editBtnText}>Edit</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.customerName}>{selectedOrder.name}</Text>
                <Text style={styles.customerContact}>Phone: {selectedOrder.phone}  |  Email: {selectedOrder.email}</Text>
                <Text style={styles.customerAddress}>Address: {selectedOrder.shippingAddress}</Text>
              </View>

              {/* Logistics & Tracking */}
              {((selectedOrder as any).courierName || (selectedOrder as any).trackingId || (selectedOrder as any).adminNotes) ? (
                <View style={styles.courierBox}>
                  <Text style={styles.boxTitle}>Courier &amp; Delivery Tracking Details</Text>
                  {(selectedOrder as any).courierName ? <Text style={styles.courierInfoText}>Courier Service: <Text style={styles.fontWeight600}>{(selectedOrder as any).courierName}</Text></Text> : null}
                  {(selectedOrder as any).trackingId ? <Text style={styles.courierInfoText}>Tracking / AWB No: <Text style={styles.fontWeight600FontFamilyMonospace}>{(selectedOrder as any).trackingId}</Text></Text> : null}
                  {(selectedOrder as any).courierLink ? <Text style={[styles.courierInfoText, { color: colors.primary }]} numberOfLines={1}>Link: {(selectedOrder as any).courierLink}</Text> : null}
                  {(selectedOrder as any).adminNotes ? <Text style={[styles.courierInfoText, { fontStyle: 'italic', color: colors.text.secondary, marginTop: Spacing.xs }]}>Notes: {(selectedOrder as any).adminNotes}</Text> : null}
                </View>
              ) : null}

              {/* Items Breakdown */}
              <View style={styles.itemsBox}>
                <Text style={styles.boxTitle}>Ordered Items Breakdown</Text>
                {selectedOrder.items.map((item, index) => (
                  <View key={index} style={styles.itemRow}>
                    <Text style={styles.itemNameText}>• {item.name} ({item.size})</Text>
                    <Text style={styles.itemQtyPriceText}>x{item.qty}  @  {formatMoneyAuto(item.price)}</Text>
                  </View>
                ))}
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Total Payment Amount:</Text>
                  <Money value={(selectedOrder.totalAmount || 0)} compact style={styles.totalValue} />
                </View>
              </View>

              {/* Quick Process Actions */}
              <View style={styles.rowGapSmFlexWrapWrapMarginTopTight}>
                {selectedOrder.hasChallan ? (
                  <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}>
                    <Ionicons name="checkmark-done" size={14} color={colors.text.muted} />
                    <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Challan Created ({selectedOrder.challanNo})</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.primaryActionBtn, { backgroundColor: colors.info, flex: 1 }]}
                    onPress={() => handleCreateChallan(selectedOrder)}
                  >
                    <Ionicons name="document-attach-outline" size={14} color={colors.onPrimary} />
                    <Text style={styles.primaryActionBtnText}>Create Challan</Text>
                  </TouchableOpacity>
                )}

                {selectedOrder.hasInvoice ? (
                  <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}>
                    <Ionicons name="checkmark-done" size={14} color={colors.text.muted} />
                    <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Invoice Created ({selectedOrder.invoiceNo})</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.primaryActionBtn, { backgroundColor: colors.info, flex: 1 }]}
                    onPress={() => { setSelectedOrder(null); router.push('/sales-workspace?tab=challans'); }}
                  >
                    <Ionicons name="document-text-outline" size={14} color={colors.onPrimary} />
                    <Text style={styles.primaryActionBtnText}>{selectedOrder.hasChallan ? 'Create Invoice from Challan' : 'Invoice follows Challan'}</Text>
                  </TouchableOpacity>
                )}

                {selectedOrder.status === 'pending' && (
                  <TouchableOpacity
                    style={[styles.primaryActionBtn, { backgroundColor: colors.warning, flex: 1 }]}
                    onPress={() => handleUpdateStatus(selectedOrder._id, 'processing')}
                  >
                    <Ionicons name="cog-outline" size={14} color={colors.onPrimary} />
                    <Text style={styles.primaryActionBtnText}>Start Processing</Text>
                  </TouchableOpacity>
                )}
                {selectedOrder.status === 'processing' && (
                  <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}> 
                    <Ionicons name="airplane-outline" size={14} color={colors.text.muted} />
                    <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Shipment status is controlled by Dispatch</Text>
                  </View>
                )}
                {selectedOrder.status === 'shipped' && (
                  <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}> 
                    <Ionicons name="checkmark-done-circle-outline" size={14} color={colors.text.muted} />
                    <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Delivery status is controlled by Dispatch</Text>
                  </View>
                )}
              </View>
          </View>
        </AppModal>
      )}

      {/* Edit Details Modal */}
      <AppModal
        visible={editingOrder !== null}
        onClose={() => setEditingOrder(null)}
        title="Update order details"
        size="md"
        footer={<>    <TouchableOpacity
      style={[styles.modalBtn, styles.cancelBtn]}
      onPress={() => setEditingOrder(null)}
    >
      <Text style={styles.cancelBtnText}>Cancel</Text>
    </TouchableOpacity>
    <TouchableOpacity
      style={[styles.modalBtn, styles.saveBtn]}
      onPress={handleSaveEdit}
      disabled={savingEdit}
    >
      {savingEdit ? (
        <ActivityIndicator size="small" color={colors.onPrimary} />
      ) : (
        <Text style={styles.saveBtnText}>Save Changes</Text>
      )}
    </TouchableOpacity></>}
      >
        <View>
            <Text style={styles.sectionHeaderTitle}>Customer Contact Info</Text>

            <View style={styles.formGroup}>
              <FormField label="Customer Name">
                <TextInput
                  value={editName}
                  onChangeText={setEditName}
                  placeholder="Customer Name"
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Phone Number">
                <TextInput
                  value={editPhone}
                  onChangeText={setEditPhone}
                  placeholder="Phone Number"
                  placeholderTextColor={colors.text.muted}
                  keyboardType="phone-pad"
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Email Address">
                <TextInput
                  value={editEmail}
                  onChangeText={setEditEmail}
                  placeholder="Email"
                  placeholderTextColor={colors.text.muted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Shipping Address">
                <TextInput
                  style={styles.height60TextAlignVerticalTopPaddingTopSnug}                  value={editAddress}
                  onChangeText={setEditAddress}
                  placeholder="Shipping Address"
                  placeholderTextColor={colors.text.muted}
                  multiline
                />
              </FormField>
            </View>

            <Text style={[styles.sectionHeaderTitle, { marginTop: Spacing.md }]}>Courier &amp; Delivery Tracking</Text>

            <View style={styles.formGroup}>
              <FormField label="Courier Service Name">
                <TextInput
                  value={editCourierName}
                  onChangeText={setEditCourierName}
                  placeholder="e.g. BlueDart, Delhivery, DTDC"
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Tracking ID / AWB Number">
                <TextInput
                  value={editTrackingId}
                  onChangeText={setEditTrackingId}
                  placeholder="AWB Tracking Number"
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Courier Tracking URL Link">
                <TextInput
                  value={editCourierLink}
                  onChangeText={setEditCourierLink}
                  placeholder="e.g. https://track.delhivery.com/..."
                  placeholderTextColor={colors.text.muted}
                  keyboardType="url"
                  autoCapitalize="none"
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Internal Admin Notes">
                <TextInput
                  style={styles.height60TextAlignVerticalTopPaddingTopSnug}                  value={editAdminNotes}
                  onChangeText={setEditAdminNotes}
                  placeholder="Admin comments/delivery details..."
                  placeholderTextColor={colors.text.muted}
                  multiline
                />
              </FormField>
            </View>
        </View>
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },

  // Table styles
  table: { flex: 1, width: '100%', backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  subText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  orderIdText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  orderDate: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  statusBadge: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 3, alignItems: 'center' },
  statusBadgeText: { ...Typography.eyebrow },
  
  actionPillBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1 },
  actionPillText: { ...Typography.caption },

  customerBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  boxTitle: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  editBtnText: { ...Typography.caption, color: colors.primary },
  customerName: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  customerContact: { ...Typography.bodySm, color: colors.text.secondary, marginVertical: 3 },
  customerAddress: { ...Typography.bodySm, color: colors.text.secondary },

  courierBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs, borderWidth: 1, borderColor: withAlpha(colors.warning, 0.2) },
  courierInfoText: { ...Typography.bodySm, color: colors.text.primary, marginVertical: Spacing.xs },

  itemsBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs },
  itemNameText: { ...Typography.bodySm, color: colors.text.primary, flex: 1 },
  itemQtyPriceText: { ...Typography.bodySm, color: colors.text.secondary, marginLeft: Spacing.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, marginTop: Spacing.sm, paddingTop: Spacing.sm },
  totalLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  totalValue: { ...Typography.body, fontWeight: '600', color: colors.primary },
  
  primaryActionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  primaryActionBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },

  emptyContainer: { alignItems: 'center', paddingVertical: Spacing.huge, gap: Spacing.md },
  emptyTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  emptySubtitle: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', paddingHorizontal: Spacing.xl },

  // Edit Modal Styles
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xxl },
  modalOverlayMobile: { justifyContent: 'flex-end', alignItems: 'stretch', padding: 0 },
  modalContent: { backgroundColor: colors.bg.card, width: '100%', maxWidth: 500, maxHeight: '90%', borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', ...Shadows.hover },
  modalContentMobile: { maxWidth: '100%', maxHeight: '85%', borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  modalTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  modalBody: { padding: Spacing.xxl, gap: Spacing.lg },
  sectionHeaderTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.primary, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.xs },
  formGroup: { gap: Spacing.xs },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.card },
  modalBtn: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  cancelBtnText: { ...Typography.bodySm, color: colors.text.secondary, fontWeight: '600' },
  saveBtn: { backgroundColor: colors.primary },
  saveBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  cellCenterTight: { flex: 1, paddingVertical: Spacing.sm, justifyContent: 'center' },
  fillPaddingVerticalTightCenterStart: { flex: 1, paddingVertical: Spacing.sm, justifyContent: 'center', alignItems: 'flex-start' },
  fillPaddingVerticalTightRowGapTightCenterStart: { flex: 1, paddingVertical: Spacing.sm, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'flex-start' },
  width160: { width: 160 },
  backgroundColorSecondaryBorderColorBorderBorderRadiusSmHeight38PaddingHorizontalSnug: {
                    backgroundColor: colors.bg.secondary,
                    borderColor: colors.border,
                    borderRadius: Radius.sm,
                    height: 38,
                    paddingHorizontal: Spacing.md,
                  },
  fillPaddingLgPaddingBottomXl: { flex: 1, padding: Spacing.xxl, paddingBottom: Spacing.xxxl },
  gapCompact: { gap: Spacing.md },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  bodySmFontWeight600ColorSecondary: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  rowCenterGap5MarginTopXxs: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: Spacing.xs },
  eyebrowColorPrimaryFontWeight600: { ...Typography.eyebrow, color: colors.primary, fontWeight: '600' },
  rowBetweenCenterMarginBottomTight: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  fontWeight600: { fontWeight: '600' },
  fontWeight600FontFamilyMonospace: { fontWeight: '600', fontFamily: 'monospace' },
  rowGapSmFlexWrapWrapMarginTopTight: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', marginTop: Spacing.sm },
  height60TextAlignVerticalTopPaddingTopSnug: { height: 60, textAlignVertical: 'top', paddingTop: Spacing.md }
});
