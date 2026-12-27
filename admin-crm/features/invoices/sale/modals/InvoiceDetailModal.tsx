import { formatDate, formatMoney } from '../../../../utils/format';
import { AppModal, type AppModalAction } from '../../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import { View, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Spacing, Typography } from '../../../../constants/theme';
import { api, Invoice } from '../../../../utils/api';
import { getStateStrWithCode } from '../../../../utils/gst';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { printInvoice } from '../../../../utils/printInvoiceTemplate';
import { useToast } from '../../../../utils/ToastContext';
import { useInvoiceDocumentActions } from '../../useInvoiceDocumentActions';
import { createStyles } from '../saleStyles';
import { DetailItem } from '../../../../components/DetailItem';
import { Money } from '../../../../components/Money';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { rowKey } from '../../../../utils/listKey';
import { messageOf } from '../../../../utils/errorMessage';
import { razorpayCheckout, type RazorpayCheckoutOptions } from '../../../../utils/razorpay';
import { EntityHeader } from '../../../../components/EntityHeader';

export default function InvoiceDetailModal({ invoice, visible, onClose, onDeleted, onEdit }: { invoice: Invoice | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: (invoice: Invoice) => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { attachDocument, deleteInvoice } = useInvoiceDocumentActions({
    invoice, kind: 'sale', onDeleted, onClose
  });

  if (!invoice) return null;

  const canFinalize = !invoice.isFinalized && perm.can('invoice:finalize');

  const finalizeInvoice = async () => {
    try {
      const value = invoice.amount || invoice.baseAmount || 0;
      if (value > 49999 && !invoice.ewayBillNo) {
        showToast(`GST Compliance Error: E-Way Bill No. is mandatory for invoices exceeding ${formatMoney(49999, { minDecimals: 0 })}.`, 'error');
        return;
      }
      await api.finalizeSaleInvoice(invoice._id);
      onDeleted();
      onClose();
    } catch (err) {
      showToast(messageOf(err, 'Failed to finalize invoice'), 'error');
    }
  };

  const payOnline = async () => {
    try {
      const orderData = await api.createPaymentOrder(invoice._id);
      if (Platform.OS !== 'web' || typeof window === 'undefined') {
        showToast('Online payment is available on web. Use Record payment for manual receipts.', 'info');
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => {
        const options: RazorpayCheckoutOptions = {
          key: orderData.keyId, amount: orderData.amount, currency: orderData.currency,
          name: 'Shekhar Bandhu Aushadhalaya', description: `Invoice ${orderData.invoiceNo}`, order_id: orderData.orderId,
          prefill: { name: orderData.customerName, email: orderData.customerEmail, contact: orderData.customerPhone },
          handler: async (response) => {
            const verify = await api.verifyPayment({
              razorpay_order_id: response.razorpay_order_id, razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature, invoiceId: invoice._id,
            });
            if (verify.success) { showToast('Payment recorded successfully.', 'success'); onDeleted(); onClose(); }
          },
          modal: { ondismiss: () => { } },
        };
        const checkout = new (razorpayCheckout())(options);
        checkout.open();
      };
      document.body.appendChild(script);
    } catch (err) {
      showToast(messageOf(err, 'Failed to initiate payment'), 'error');
    }
  };

  const footer: AppModalAction[] = [
    ...(canFinalize ? [{ key: 'finalize', label: 'Finalize invoice', icon: 'checkmark-done-circle' as const, onPress: finalizeInvoice, primary: true }] : []),
    ...(!invoice.isFinalized && perm.can('invoice:edit')
      ? [{ key: 'edit', label: 'Edit draft', icon: 'create-outline' as const, onPress: () => { onClose(); onEdit(invoice); } }]
      : []),
    ...(invoice.isFinalized && invoice.status?.toLowerCase() !== 'paid'
      ? [
          { key: 'record-payment', label: 'Record payment', icon: 'cash-outline' as const, onPress: () => { onClose(); router.push('/payments'); } },
          { key: 'pay-online', label: 'Pay online', icon: 'globe-outline' as const, onPress: payOnline },
        ]
      : []),
    { key: 'print', label: 'Print invoice', icon: 'print-outline' as const, onPress: () => printInvoice(invoice), primary: !canFinalize },
    ...(perm.can('invoice:delete') && invoice.status !== 'Cancelled'
      ? [{ key: 'delete', label: 'Delete', icon: 'trash-outline' as const, onPress: deleteInvoice, variant: 'danger' as const }]
      : []),
  ];

  const isOutstanding = invoice.status !== 'paid';
  const dispatch = invoice.dispatch;

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Sale invoice"
      subtitle={invoice.invoiceNo}
      size="full"
      bodyPadding="normal"
      footer={footer}
    >
      <EntityHeader
        icon="receipt"
        title={invoice.invoiceNo}
        subtitle={invoice.customerName}
        titleAdornment={(
          <TouchableOpacity style={styles.uploadButton} onPress={attachDocument}>
            <Ionicons name="cloud-upload-outline" size={13} color={colors.success} />
            <Text style={styles.paidEyebrow}>Upload POD / Rec Copy</Text>
          </TouchableOpacity>
        )}
      />

      <View style={styles.infoGrid}>
        <DetailItem icon="pricetag" label="Billing mode">INVOICE</DetailItem>
        <DetailItem icon="cash" label="Total amount"><Money value={invoice.amount} /></DetailItem>

        {invoice.mode === 'regular' && (
          <>
            <DetailItem
              icon="calculator-outline"
              label="GST breakdown"
              caption={invoice.igst && invoice.igst > 0
                ? `IGST: ${formatMoney(invoice.igst)} (Inter-state)`
                : `CGST: ${formatMoney((invoice.cgst || 0))} | SGST: ${formatMoney((invoice.sgst || 0))} (Intra-state)`}
            >
              Base: <Money value={invoice.baseAmount || 0} /> | Rate: {invoice.gstRate || 0}%
            </DetailItem>
            <DetailItem icon="map-outline" label="State of supply & party GSTIN">State: {getStateStrWithCode(invoice.stateOfSupply)} | GSTIN: {invoice.gstin || 'None'}</DetailItem>
          </>
        )}
        <DetailItem icon="calendar" label="Invoice date">{formatDate(invoice.date)} {formatDate(invoice.date, 'time')}</DetailItem>
        <DetailItem icon="shield-checkmark" valueTone={isOutstanding ? 'warning' : 'success'} label="Payment status">{invoice.status.toUpperCase()}</DetailItem>
        {invoice.internalFreightExpense && invoice.internalFreightExpense > 0 ? (
          <DetailItem icon="cube-outline" label="Internal freight exp."><Money value={invoice.internalFreightExpense} /></DetailItem>
        ) : null}
        <DetailItem icon={invoice.isFinalized ? "lock-closed" : "document-text"} valueTone={invoice.isFinalized ? 'success' : 'warning'} label="Document status">{invoice.isFinalized ? 'FINALIZED' : 'DRAFT'}</DetailItem>

        {/* Dispatch Record Reference Info */}
        {dispatch && (
          <View style={styles.dispatchPanel}>
            <View style={styles.dispatchHeader}>
              <Ionicons name="bus-outline" size={16} color={colors.primary} />
              <Text style={styles.dispatchTitle}> DISPATCH & COURIER INFORMATION</Text>
            </View>

            <View style={styles.dispatchFacts}>
              <Text style={styles.factLabel}>Dispatch No: <Text style={styles.factValue}>{dispatch.dispatchNo}</Text></Text>
              <Text style={styles.factLabel}>Status: <Text style={styles.factValueSuccess}>{dispatch.status.toUpperCase()}</Text></Text>

              {(dispatch.transporter || dispatch.courierName) ? (
                <Text style={styles.factLabel}>Carrier: <Text style={styles.factValue}>{dispatch.transporter || dispatch.courierName}</Text></Text>
              ) : null}

              {dispatch.lrNo ? (
                <Text style={styles.factLabel}>LR/GR No: <Text style={styles.factValue}>{dispatch.lrNo}</Text></Text>
              ) : null}

              {dispatch.vehicleNo ? (
                <Text style={styles.factLabel}>Vehicle: <Text style={styles.factValue}>{dispatch.vehicleNo}</Text></Text>
              ) : null}

              {dispatch.trackingId ? (
                <Text style={styles.factLabel}>Tracking ID: <Text style={styles.factValue}>{dispatch.trackingId}</Text></Text>
              ) : null}

              {dispatch.totalBoxes ? (
                <Text style={styles.factLabel}>Boxes: <Text style={styles.factValue}>{dispatch.totalBoxes}</Text></Text>
              ) : null}

              {dispatch.totalWeight ? (
                <Text style={styles.factLabel}>Weight: <Text style={styles.factValue}>{dispatch.totalWeight}</Text></Text>
              ) : null}
            </View>

            {Platform.OS === 'web' && dispatch.trackingUrl ? (
              <WorkspaceButton label="Track shipment online" onPress={() => window.open(dispatch.trackingUrl, '_blank')} variant="secondary" icon="open-outline" />
            ) : null}
          </View>
        )}
      </View>

      <Text style={styles.sectionTitle}>Items details</Text>
      <View style={styles.itemsCard}>
        {(invoice.items || []).map((it, idx) => {
          const rate = it.rate || 0;
          const packing = it.packing || 1;
          const sub = it.qty * rate * packing;
          return (
            <View key={rowKey(it, idx)} style={[styles.itemRowDetail, idx < (invoice.items || []).length - 1 && styles.itemRowBorder]}>
              <View style={styles.itemMainColumn}>
                <Text style={styles.itemNameText}>{it.name}</Text>
                <Text style={styles.captionMutedTop}>
                  {it.hsnCode ? `HSN: ${it.hsnCode} | ` : ''}{it.discountPercent && it.discountPercent > 0 ? `MRP: ${formatMoney(it.mrp || rate)} (Disc: ${it.discountPercent}%) | Net: ` : ''}Rate: <Money value={rate} />/pc | Qty: {it.qty} boxes {it.packing !== undefined && it.packing > 1 ? `(${it.packing} pcs/box)` : ''}
                </Text>
                <View style={styles.itemBadgesRow}>
                  {it.batchNo ? (
                    <View style={styles.badgeRow}>
                      <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                      <Text style={styles.captionPrimary}>
                        Batch: {it.batchNo}
                      </Text>
                    </View>
                  ) : null}
                  {it.expiryDate ? (
                    <View style={styles.badgeRow}>
                      <Ionicons name="calendar-outline" size={11} color={colors.danger} />
                      <Text style={styles.dangerEyebrow}>
                        Exp: {formatDate(it.expiryDate)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={styles.itemAmountColumn}>
                <Money value={sub} style={styles.itemQtyText} />
              </View>
            </View>
          );
        })}

        {invoice.mode === 'regular' && ((invoice.cgst || 0) > 0 || (invoice.sgst || 0) > 0 || (invoice.igst || 0) > 0) ? (
          <View style={styles.totalsBlock}>
            {(invoice.totalMrp || 0) > 0 && (
              <View style={styles.totalRow}>
                <Text style={[styles.itemNameText, { ...Typography.body, color: colors.text.muted }]}>Total item MRP</Text>
                <Text style={[styles.itemQtyText, { ...Typography.body, color: colors.text.muted }]}>
                  <Money value={(invoice.totalMrp || 0)} />
                </Text>
              </View>
            )}
            {(invoice.totalDiscount || 0) > 0 && (
              <View style={styles.totalRowCentered}>
                <Text style={[styles.itemNameText, { ...Typography.body, ...Typography.bodyStrong, color: colors.success }]}>Total discount saved</Text>
                <Text style={[styles.itemQtyText, { ...Typography.body, ...Typography.bodyStrong, color: colors.success }]}>
                  - <Money value={(invoice.totalDiscount || 0)} />
                </Text>
              </View>
            )}
            <View style={styles.totalRow}>
              <Text style={[styles.itemNameText, { ...Typography.body, color: colors.text.secondary }]}>Taxable base amount</Text>
              <Text style={[styles.itemQtyText, { ...Typography.body, color: colors.text.secondary }]}>
                <Money value={(invoice.baseAmount || 0)} />
              </Text>
            </View>
            {(invoice.cgst || 0) > 0 || (invoice.sgst || 0) > 0 ? (
              <>
                <View style={styles.totalRow}>
                  <Text style={[styles.itemNameText, { ...Typography.caption, color: colors.text.muted }]}>CGST</Text>
                  <Text style={[styles.itemQtyText, { ...Typography.caption, color: colors.text.muted }]}>
                    <Money value={(invoice.cgst || 0)} />
                  </Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={[styles.itemNameText, { ...Typography.caption, color: colors.text.muted }]}>SGST</Text>
                  <Text style={[styles.itemQtyText, { ...Typography.caption, color: colors.text.muted }]}>
                    <Money value={(invoice.sgst || 0)} />
                  </Text>
                </View>
              </>
            ) : (
              <View style={styles.totalRow}>
                <Text style={[styles.itemNameText, { ...Typography.caption, color: colors.text.muted }]}>IGST</Text>
                <Text style={[styles.itemQtyText, { ...Typography.caption, color: colors.text.muted }]}>
                  <Money value={(invoice.igst || 0)} />
                </Text>
              </View>
            )}
            <View style={styles.nettTotalRow}>
              <Text style={[styles.itemNameText, { ...Typography.bodyStrong }]}>Nett total</Text>
              <Text style={[styles.itemQtyText, { ...Typography.h3, color: colors.success }]}>
                <Money value={(invoice.amount || 0)} />
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.itemRowDetail, { borderTopWidth: 2, borderTopColor: colors.border, paddingVertical: Spacing.lg, marginTop: Spacing.xs }]}>
            <Text style={[styles.itemNameText, { ...Typography.bodyStrong }]}>Grand total</Text>
            <Text style={[styles.itemQtyText, { ...Typography.h3, color: colors.success }]}>
              <Money value={(invoice.amount || invoice.baseAmount || (invoice.items || []).reduce((acc, it) => acc + (it.qty * (it.rate || 0) * (it.packing || 1)), 0))} />
            </Text>
          </View>
        )}
      </View>

      {/* Action Buttons Row (Single row layout for Desktop) */}
    </AppModal>
  );
}
