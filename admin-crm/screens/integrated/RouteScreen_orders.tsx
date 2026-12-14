import { formatDate } from '../../utils/format';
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
import { View, DeviceEventEmitter, Platform, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Spacing, getStatusTone, withAlpha, Semibold } from '../../constants/theme';
import { api, Order } from '../../utils/api';
import { unwrapPage } from '../../utils/api/core';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { FormField } from '../../components/FormField';
import { InlineAlert } from '../../components/InlineAlert'
import { webFieldStyle } from '../../utils/webStyles';
import { Money } from '../../components/Money';
import { messageOf } from '../../utils/errorMessage';
import { OrderDetailDrawer } from '../../features/orders/OrderDetailDrawer';
import { createStyles } from '../../features/orders/orderStyles';

const ORDER_FILTERS = ['all', 'pending', 'processing', 'shipped', 'delivered'] as const;
type OrderFilter = (typeof ORDER_FILTERS)[number];
const FILTER_LABELS: Record<OrderFilter, string> = {
  all: 'All Statuses', pending: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered',
};
const isOrderFilter = (value: string): value is OrderFilter => (ORDER_FILTERS as readonly string[]).includes(value);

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
  const [activeTab, setActiveTab] = useListState<OrderFilter>('orders_statusFilter', 'all');
  const [refreshing, setRefreshing] = useState(false);

  const [page, setPage] = useListState('orders_page', 1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const loadRequestRef = useRef(0);
  const [, setActionLoading] = useState<string | null>(null);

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
    } catch (err) {
      if (requestId === loadRequestRef.current) {
        setLoadError(messageOf(err, 'Unable to load orders. Please retry.'));
        console.error(err);
        showToast('Failed to load orders: ' + messageOf(err, 'unknown error'), 'error');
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
    } catch (err) {
      showToast('Failed to update order status: ' + messageOf(err, 'unknown error'), 'error');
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
    setEditCourierName(order.courierName || '');
    setEditTrackingId(order.trackingId || '');
    setEditCourierLink(order.courierLink || '');
    setEditAdminNotes(order.adminNotes || '');
  };

  const handleSaveEdit = async () => {
    if (!editingOrder) return;
    if (!editName.trim() || !editEmail.trim() || !editPhone.trim() || !editAddress.trim()) {
      showToast('All customer detail fields are required.', 'error');
      return;
    }

    setSavingEdit(true);
    try {
      await api.updateOrderDetails(editingOrder._id, {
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
        } : null);
      }
      showToast('Order details updated successfully.', 'success');
    } catch (err) {
      showToast('Failed to save order details: ' + messageOf(err, 'unknown error'), 'error');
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
      (o.courierName && o.courierName.toLowerCase().includes(lower)) ||
      (o.trackingId && o.trackingId.toLowerCase().includes(lower)) ||
      o._id.toLowerCase().includes(lower)
    );
  });

  const filterOptions = ORDER_FILTERS.map(value => ({
    value,
    label: `${FILTER_LABELS[value]} (${value === 'all' ? orders.length : orders.filter(o => o.status === value).length})`,
  }));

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
          <Money value={(o.totalAmount || 0)} compact style={[styles.primaryText, { color: colors.success, ...Semibold }]} />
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
                onChange={e => { if (isOrderFilter(e.target.value)) setActiveTab(e.target.value); }}
                style={webFieldStyle(colors, { background: colors.bg.secondary, ...Semibold, minHeight: 38, height: 38, cursor: 'pointer' }, { padding: '6px 12px' })}
              >
                {filterOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            ) : (
              <View style={styles.width160}>
                <ResponsiveSelect
                  value={activeTab}
                  onChange={val => { if (isOrderFilter(val)) setActiveTab(val); }}
                  options={filterOptions}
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
          keyExtractor={(item, index) => item._id || String(index)}
          minWidth={1100}
          embedded
          containerStyle={{ flex: 1, height: '100%' }}
          onRowPress={o => setSelectedOrder(o)}
          rowStyle={o => {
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

      {selectedOrder && (
        <OrderDetailDrawer
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onEdit={handleOpenEdit}
          onCreateChallan={handleCreateChallan}
          onUpdateStatus={handleUpdateStatus}
          onCreateInvoice={() => setSelectedOrder(null)}
        />
      )}

      {/* Edit Details Modal */}
      <AppModal
        visible={editingOrder !== null}
        onClose={() => setEditingOrder(null)}
        title="Update order details"
        size="md"
        footer={[
          { label: 'Cancel', onPress: () => setEditingOrder(null), variant: 'secondary' },
          { label: 'Save Changes', onPress: handleSaveEdit, variant: 'primary', loading: savingEdit },
        ]}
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
