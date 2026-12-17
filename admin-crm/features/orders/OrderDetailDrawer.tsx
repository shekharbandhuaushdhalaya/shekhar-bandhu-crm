import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Spacing } from '../../constants/theme';
import { Order } from '../../utils/api';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { label } from '../../constants/creditControl';
import { rowKey } from '../../utils/listKey';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from './orderStyles';

export function OrderDetailDrawer({
  order,
  onClose,
  onEdit,
  onCreateChallan,
  onUpdateStatus,
  onCreateInvoice,
  onAskForRelease,
}: {
  order: Order;
  onClose: () => void;
  onEdit: (order: Order) => void;
  onCreateChallan: (order: Order) => void;
  onUpdateStatus: (orderId: string, status: 'pending' | 'processing') => void;
  onCreateInvoice: () => void;
  onAskForRelease: (order: Order) => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const itemCount = order.items.length;

  return (
    <AppModal
      visible
      onClose={onClose}
      title={`Order details #${order._id}`}
      subtitle={`Placed on ${formatDate(order.createdAt, 'dateTime')}`}
      size="md"
    >
      <View style={styles.gapCompact}>
        <View style={styles.summaryBar}>
          <View>
            <Text style={styles.labelSecondary}>Order status</Text>
            <Text style={styles.eyebrowColorPrimaryFontWeight600}>
              {itemCount} {itemCount === 1 ? 'item' : 'items'} · {formatMoneyAuto(order.totalAmount)}
            </Text>
          </View>
          <StatusPill
            label={order.status.charAt(0).toUpperCase() + order.status.slice(1)}
            status={order.status}
          />
        </View>

        <View style={styles.customerBox}>
          <View style={styles.orderRowBetween}>
            <Text style={styles.boxTitle}>Customer contact details</Text>
            <WorkspaceButton label="Edit" onPress={() => onEdit(order)} variant="secondary" icon="pencil-outline" />
          </View>
          <Text style={styles.customerName}>{order.name}</Text>
          <Text style={styles.customerContact}>Phone: {order.phone}  |  Email: {order.email}</Text>
          <Text style={styles.customerAddress}>Address: {order.shippingAddress}</Text>
        </View>

        {(order.courierName || order.trackingId || order.adminNotes) ? (
          <View style={styles.courierBox}>
            <Text style={styles.boxTitle}>Courier &amp; Delivery Tracking Details</Text>
            {order.courierName ? <Text style={styles.courierInfoText}>Courier Service: <Text style={styles.fontWeight600}>{order.courierName}</Text></Text> : null}
            {order.trackingId ? <Text style={styles.courierInfoText}>Tracking / AWB No: <Text style={styles.fontWeight600FontFamilyMonospace}>{order.trackingId}</Text></Text> : null}
            {order.courierLink ? <Text style={[styles.courierInfoText, { color: colors.primary }]} numberOfLines={1}>Link: {order.courierLink}</Text> : null}
            {order.adminNotes ? <Text style={[styles.courierInfoText, { fontStyle: 'italic', color: colors.text.secondary, marginTop: Spacing.xs }]}>Notes: {order.adminNotes}</Text> : null}
          </View>
        ) : null}

        <View style={styles.itemsBox}>
          <Text style={styles.boxTitle}>Ordered items breakdown</Text>
          {order.items.map((item, index) => (
            <View key={rowKey(item, index)} style={styles.itemRow}>
              <Text style={styles.itemNameText}>• {item.name} ({item.size})</Text>
              <Text style={styles.itemQtyPriceText}>x{item.qty}  @  {formatMoneyAuto(item.price)}</Text>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Payment Amount:</Text>
            <Money value={order.totalAmount || 0} compact style={styles.totalValue} />
          </View>
        </View>

        <View style={styles.chipRowTight}>
          {order.hasChallan ? (
            <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}>
              <Ionicons name="checkmark-done" size={14} color={colors.text.muted} />
              <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Challan Created ({order.challanNo})</Text>
            </View>
          ) : (
            <WorkspaceButton label="Create challan" onPress={() => onCreateChallan(order)} variant="primary" color={colors.info} icon="document-attach-outline" />
          )}

          {order.hasInvoice ? (
            <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}>
              <Ionicons name="checkmark-done" size={14} color={colors.text.muted} />
              <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Invoice Created ({order.invoiceNo})</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: colors.info, flex: 1 }]}
              onPress={() => { onClose(); onCreateInvoice(); router.push('/sales-workspace?tab=challans'); }}
            >
              <Ionicons name="document-text-outline" size={14} color={colors.onPrimary} />
              <Text style={styles.primaryActionBtnText}>{order.hasChallan ? 'Create Invoice from Challan' : 'Invoice follows Challan'}</Text>
            </TouchableOpacity>
          )}

          {!['fulfilled', 'cancelled', 'delivered'].includes(order.status) && (
            <WorkspaceButton
              label={label('askToRelease')}
              onPress={() => onAskForRelease(order)}
              variant="secondary"
              icon="lock-open-outline"
            />
          )}
          {order.status === 'pending' && (
            <WorkspaceButton label="Start processing" onPress={() => onUpdateStatus(order._id, 'processing')} variant="primary" color={colors.warning} icon="cog-outline" />
          )}
          {order.status === 'processing' && (
            <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}>
              <Ionicons name="airplane-outline" size={14} color={colors.text.muted} />
              <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Shipment status is controlled by Dispatch</Text>
            </View>
          )}
          {order.status === 'shipped' && (
            <View style={[styles.primaryActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]}>
              <Ionicons name="checkmark-done-circle-outline" size={14} color={colors.text.muted} />
              <Text style={[styles.primaryActionBtnText, { color: colors.text.muted }]}>Delivery status is controlled by Dispatch</Text>
            </View>
          )}
        </View>
      </View>
    </AppModal>
  );
}
