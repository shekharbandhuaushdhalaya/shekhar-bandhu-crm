import { formatDate } from '../../utils/format';
import { AppModal } from '../../components/AppModal';
import { ListToolbar } from '../../components/ListToolbar';
import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { useLocalSearchParams } from 'expo-router';
import { DataTable, Column } from '../../components/DataTable';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState } from 'react';
import { View, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Spacing, getStatusTone, Typography } from '../../constants/theme';
import { api, Order } from '../../utils/api';
import { unwrapPage } from '../../utils/api/core';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { FormField } from '../../components/FormField';
import { InlineAlert } from '../../components/InlineAlert'
import { Money } from '../../components/Money';
import { messageOf } from '../../utils/errorMessage';
import { label } from '../../constants/creditControl';
import { useConfirm } from '../../utils/ConfirmContext';
import { OrderDetailDrawer } from '../../features/orders/OrderDetailDrawer';
import { createStyles } from '../../features/orders/orderStyles';
import { Screen } from '../../components/Screen';
import { usePermission } from '../../utils/permissions';
import { RowActionMenu } from '../../components/RowActionMenu';

const ORDER_FILTERS = ['all', 'pending', 'processing', 'shipped', 'delivered'] as const;
type OrderFilter = (typeof ORDER_FILTERS)[number];
const FILTER_LABELS: Record<OrderFilter, string> = {
  all: 'All Statuses', pending: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered',
};
const isOrderFilter = (value: string): value is OrderFilter => (ORDER_FILTERS as readonly string[]).includes(value);

export default function OrdersScreen() {
  const perm = usePermission();
  const [search, setSearch] = useListState('orders_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search, search, setSearch]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<OrderFilter>('orders_statusFilter', 'all');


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
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const router = useRouter();

  const handleCreateChallan = (order: Order) => {
    setSelectedOrder(null);
    // Website orders are fulfilled from the Sales Workspace. The old
    // StockMovement screen is a read-only archive and cannot create Challans.
    router.push(`/sales-workspace?tab=orders&orderId=${encodeURIComponent(order._id)}`);
  };

  // Lazy loading state

  const limit = 50;

  const list = useRetainedList<Order, { total: number }>(
    'orders',
    async (page) => {
      const res = unwrapPage(await api.getOrders(page, limit), page, limit);
      return { data: res.data, page: res.page ?? page, totalPages: res.totalPages || 1, extras: { total: res.total } };
    },
    'Unable to load orders. Please retry.',
  );
  const orders = list.rows;
  const loadError = list.error;

  useEffect(() => {
    if (list.error) showToast(`Failed to load orders: ${list.error}`, 'error');
  }, [list.error, showToast]);

  const refreshOrders = list.refresh;
  useEffect(() => {
    const sub1 = DeviceEventEmitter.addListener('new_web_order_event', () => { void refreshOrders(); });
    const sub2 = DeviceEventEmitter.addListener('inventory_updated_event', () => { void refreshOrders(); });
    const sub3 = DeviceEventEmitter.addListener('order_updated_event', () => { void refreshOrders(); });
    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
    };
  }, [refreshOrders]);

  const handleAskForRelease = (order: Order) => {
    confirm({
      title: label('confirmTitle'),
      description: label('confirmBody'),
      confirmLabel: label('confirmAction'),
      iconName: 'lock-open-outline',
      onConfirm: async () => {
        try {
          await api.requestJson(`/orders/${order._id}/credit-release`, {
            method: 'POST',
            headers: { 'Idempotency-Key': `ui-credit-release-${order._id}` },
            body: JSON.stringify({}),
          });
          showToast(label('asked'), 'success');
          setSelectedOrder(null);
          await list.refresh();
        } catch (err) {
          showToast(messageOf(err, label('failed')), 'error');
        }
      },
    });
  };

  const handleCancelOrder = (order: Order) => {
    confirm({
      title: 'Cancel this order?',
      description: `Order for ${order.name} will be marked cancelled. No stock moves — sales orders never hold inventory. An order with a posted Challan cannot be cancelled until that movement is reversed.`,
      confirmLabel: 'Cancel order',
      destructive: true,
      iconName: 'close-circle-outline',
      onConfirm: async () => {
        try {
          await api.cancelOrder(order._id);
          setSelectedOrder(null);
          await list.refresh();
          showToast('Order cancelled.', 'success');
        } catch (err) {
          showToast(messageOf(err, 'The order could not be cancelled.'), 'error');
        }
      },
    });
  };

  const handleUpdateStatus = async (id: string, newStatus: 'pending' | 'processing') => {
    setActionLoading(id);
    try {
      await api.updateOrderStatus(id, newStatus);
      await list.refresh();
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
      await list.refresh();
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
      title: 'Order & date',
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
          <Text style={styles.bodyStrong} numberOfLines={1}>{o.name}</Text>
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
          <Text style={styles.bodyStrong}>{o.items.length} {o.items.length === 1 ? 'Item' : 'Items'}</Text>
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
          <Money value={(o.totalAmount || 0)} compact style={[styles.bodyStrong, { color: colors.success, ...Typography.bodyStrong }]} />
        </View>
      )
    },
    {
      key: 'status',
      title: 'Status',
      width: 130,
      render: (o) => (
        <View style={styles.cellStart}>
          <StatusPill label={<>{o.status.charAt(0).toUpperCase() + o.status.slice(1)}</>} status={o.status} />
        </View>
      )
    },
    {
      key: 'action',
      title: 'Actions',
      width: 150,
      render: (o) => (
        <View style={styles.cellRowStart}>
          <TouchableOpacity
            style={[styles.actionPillBtn, { backgroundColor: colors.bg.secondary, borderColor: colors.primary }]}
            onPress={() => setSelectedOrder(o)}
          >
            <Ionicons name="eye-outline" size={13} color={colors.primary} />
            <Text style={[styles.actionPillText, { color: colors.primary }]}>View</Text>
          </TouchableOpacity>

          <RowActionMenu
            title={`Order #${o._id.slice(-6)}`}
            subtitle={o.name}
            accessibilityLabel={`Actions for order #${o._id.slice(-6)}`}
            actions={[
              ...(o.status === 'pending' && perm.can('order:edit')
                ? [{ key: 'process', label: 'Start processing', icon: 'cog-outline' as const, onPress: () => handleUpdateStatus(o._id, 'processing') }]
                : []),
              ...(o.hasChallan
                ? [{ key: 'challan', label: 'Challan created', hint: o.challanNo || undefined, icon: 'checkmark-done' as const, disabled: true, onPress: () => {} }]
                : perm.can('challan:create')
                  ? [{ key: 'challan', label: 'Create challan', icon: 'document-attach-outline' as const, onPress: () => handleCreateChallan(o) }]
                  : []),
            ]}
          />
        </View>
      )
    }
  ];

  return (
    <Screen>

      {/* Integrated Search & Filter Header */}
      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        itemCount={filteredOrders ? filteredOrders.length : 0}
        totalCount={list.hasMore ? list.extras.total : undefined}
        searchPlaceholder="Search orders by customer, tracking, address..."
        renderFilters={() => (
          <>
            <View style={styles.width160}>
              <ResponsiveSelect
                value={activeTab}
                onChange={val => { if (isOrderFilter(val)) setActiveTab(val); }}
                options={filterOptions}
                style={styles.inputShell38}
              />
            </View>
          </>
        )}
      />

      <View style={styles.screenBody}>
        {loadError ? <InlineAlert message={loadError} onRetry={list.refresh} /> : null}
        <DataTable
          data={filteredOrders || []}
          columns={columns}
          keyExtractor={(item, index) => item._id || String(index)}
          minWidth={1100}
          containerStyle={{ flex: 1 }}
          onRowPress={o => setSelectedOrder(o)}
          rowStyle={o => {
            const tone = getStatusTone(o.status);
            const color = tone === 'neutral' ? colors.text.secondary : colors[tone];
            return {
              backgroundColor: colors.bg.secondary,
              borderWidth: 1,
              borderColor: color,
            };
          }}
          isRefreshing={list.refreshing}
          isLoading={list.loading}
          onRefresh={list.refresh}
          onLoadMore={list.loadMore}
          hasMore={list.hasMore}
          isLoadingMore={list.loadingMore}
          ListEmptyComponent={
            <EmptyState 
              title={search ? <>No orders found for "{search}"</> : <>No orders found</>} 
              message={!search ? <>{activeTab === 'all' ? 'No B2B orders have been placed yet.' : `No orders with status "${activeTab}" found.`}</> : undefined}
              actionLabel={search ? 'Clear search' : undefined}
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
          onAskForRelease={handleAskForRelease}
          onCancelOrder={handleCancelOrder}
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
          { label: 'Save changes', onPress: handleSaveEdit, variant: 'primary', loading: savingEdit },
        ]}
      >
        <View>
            <Text style={styles.sectionHeaderTitle}>Customer contact info</Text>

            <View style={styles.formGroup}>
              <FormField label="Customer name">
                <TextInput
                  value={editName}
                  onChangeText={setEditName}
                  placeholder="Customer name"
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Phone number">
                <TextInput
                  value={editPhone}
                  onChangeText={setEditPhone}
                  placeholder="Phone number"
                  placeholderTextColor={colors.text.muted}
                  keyboardType="phone-pad"
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Email address">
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
              <FormField label="Shipping address">
                <TextInput
                  style={styles.notesArea}                  value={editAddress}
                  onChangeText={setEditAddress}
                  placeholder="Shipping address"
                  placeholderTextColor={colors.text.muted}
                  multiline
                />
              </FormField>
            </View>

            <Text style={[styles.sectionHeaderTitle, { marginTop: Spacing.md }]}>Courier &amp; Delivery Tracking</Text>

            <View style={styles.formGroup}>
              <FormField label="Courier service name">
                <TextInput
                  value={editCourierName}
                  onChangeText={setEditCourierName}
                  placeholder="e.g. BlueDart, Delhivery, DTDC"
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Tracking ID / AWB number">
                <TextInput
                  value={editTrackingId}
                  onChangeText={setEditTrackingId}
                  placeholder="AWB tracking number"
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
            </View>

            <View style={styles.formGroup}>
              <FormField label="Courier tracking URL link">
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
              <FormField label="Internal admin notes">
                <TextInput
                  style={styles.notesArea}                  value={editAdminNotes}
                  onChangeText={setEditAdminNotes}
                  placeholder="Admin comments/delivery details..."
                  placeholderTextColor={colors.text.muted}
                  multiline
                />
              </FormField>
            </View>
        </View>
      </AppModal>
    </Screen>
  );
}
