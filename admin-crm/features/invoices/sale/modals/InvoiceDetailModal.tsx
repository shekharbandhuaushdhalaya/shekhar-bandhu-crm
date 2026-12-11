import { formatDate, formatNumber } from '../../../../utils/format';
import { AppModal } from '../../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import { View, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Invoice } from '../../../../utils/api';
import { getStateStrWithCode } from '../../../../utils/gst';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { printInvoice } from '../../../../utils/printInvoiceTemplate';
import { useToast } from '../../../../utils/ToastContext';
import { useConfirm } from '../../../../utils/ConfirmContext';
import { createStyles } from '../saleStyles';

export default function InvoiceDetailModal({ invoice, visible, onClose, onDeleted, onEdit }: { invoice: Invoice | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: (invoice: Invoice) => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const perm = usePermission();
  const { confirm } = useConfirm();

  if (!invoice) return null;

  const handleUploadInvoiceDoc = async () => {
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,application/pdf';
      input.onchange = async (e: any) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const dataUrl = reader.result as string;
              const uploadRes = await api.uploadFile(dataUrl, file.name);
              await api.addDocument('invoice', invoice._id, {
                name: uploadRes.name,
                url: uploadRes.url
              });
              onDeleted();
              onClose();
            } catch (err: any) {
              showToast(err.message || 'Failed to upload document', 'error');
            }
          };
          reader.readAsDataURL(file);
        } catch (err: any) {
          showToast('Failed to read file', 'error');
        }
      };
      input.click();
    } else {
      Alert.prompt(
        'Attach Document',
        'Enter document or receiving copy URL:',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Attach',
            onPress: async (url?: string) => {
              if (!url) return;
              try {
                await api.addDocument('invoice', invoice._id, { name: 'Attached Receiving Copy', url });
                onDeleted();
                onClose();
              } catch (err: any) {
                showToast(err.message || 'Failed to attach document', 'error');
              }
            }
          }
        ]
      );
    }
  };

  const handleDeleteInvoiceDoc = (url: string) => {
    confirm({
      title: 'Delete Document',
      description: 'Are you sure you want to delete this document?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteDocument('invoice', invoice._id, url);
          onDeleted();
          onClose();
        } catch (err: any) {
          showToast(err.message || 'Failed to delete document', 'error');
        }
      }
    });
  };

  const handleDelete = () => {
    confirm({
      title: 'Delete Invoice',
      description: 'Are you sure you want to delete this invoice?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          const success = await api.deleteSaleInvoice(invoice._id);
          if (success) {
            onDeleted();
            onClose();
          }
        } catch (err: any) {
          showToast(err.message || 'Failed to delete invoice', 'error');
        }
      }
    });
  };

  const isOutstanding = invoice.status !== 'paid';

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Sale Invoice"
      subtitle={invoice.invoiceNo}
      size="full"
      bodyStyle={{ padding: Spacing.lg }}
    >
      <View style={styles.profileHeader}>
        <View style={styles.profileAvatar}>
          <Ionicons name="receipt" size={36} color={colors.primary} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, justifyContent: 'center', marginVertical: Spacing.xs }}>
          <Text style={styles.profileName}>{invoice.invoiceNo}</Text>
          <TouchableOpacity
            style={{
              backgroundColor: colors.success + '15',
              paddingHorizontal: Spacing.sm,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.sm,
              borderWidth: 1,
              borderColor: colors.success,
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs
            }}
            onPress={handleUploadInvoiceDoc}
          >
            <Ionicons name="cloud-upload-outline" size={13} color={colors.success} />
            <Text style={{ ...Typography.eyebrow, color: colors.success, fontWeight: '600' }}>Upload POD / Rec Copy</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.profileCustomer}>{invoice.customerName}</Text>
      </View>

      <View style={styles.infoGrid}>
        <View style={styles.infoItem}>
          <View style={[styles.infoIcon, { backgroundColor: colors.successLight }]}>
            <Ionicons name="pricetag" size={16} color={colors.success} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Billing Mode</Text>
            <Text style={[styles.infoValue, { color: colors.success }]}>
              INVOICE
            </Text>
          </View>
        </View>
        <View style={styles.infoItem}>
          <View style={[styles.infoIcon, { backgroundColor: colors.successLight }]}>
            <Ionicons name="cash" size={16} color={colors.success} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Total Amount</Text>
            <Text style={styles.infoValue}>₹{formatNumber(invoice.amount, { minDecimals: 2, maxDecimals: 2 })}</Text>
          </View>
        </View>

        {invoice.mode === 'regular' && (
          <>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="calculator-outline" size={16} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.infoLabel}>GST Breakdown</Text>
                <Text style={styles.infoValue}>
                  Base: ₹{formatNumber(invoice.baseAmount, { minDecimals: 2, maxDecimals: 2 }) || '0.00'} | Rate: {invoice.gstRate || 0}%
                </Text>
                {invoice.igst && invoice.igst > 0 ? (
                  <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                    IGST: ₹{formatNumber(invoice.igst, { minDecimals: 2, maxDecimals: 2 })} (Inter-state)
                  </Text>
                ) : (
                  <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                    CGST: ₹{formatNumber((invoice.cgst || 0), { minDecimals: 2, maxDecimals: 2 })} | SGST: ₹{formatNumber((invoice.sgst || 0), { minDecimals: 2, maxDecimals: 2 })} (Intra-state)
                  </Text>
                )}
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.infoLight }]}>
                <Ionicons name="map-outline" size={16} color={colors.info} />
              </View>
              <View>
                <Text style={styles.infoLabel}>State of Supply & Party GSTIN</Text>
                <Text style={styles.infoValue}>
                  State: {getStateStrWithCode(invoice.stateOfSupply)} | GSTIN: {invoice.gstin || 'None'}
                </Text>
              </View>
            </View>
          </>
        )}
        <View style={styles.infoItem}>
          <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="calendar" size={16} color={colors.primary} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Invoice Date</Text>
            <Text style={styles.infoValue}>{formatDate(invoice.date)} {formatDate(invoice.date, 'time')}</Text>
          </View>
        </View>
        <View style={styles.infoItem}>
          <View style={[styles.infoIcon, { backgroundColor: isOutstanding ? colors.warningLight : colors.successLight }]}>
            <Ionicons name="shield-checkmark" size={16} color={isOutstanding ? colors.warning : colors.success} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Payment Status</Text>
            <Text style={[styles.infoValue, { color: isOutstanding ? colors.warning : colors.success }]}>
              {invoice.status.toUpperCase()}
            </Text>
          </View>
        </View>
        {invoice.internalFreightExpense && invoice.internalFreightExpense > 0 ? (
          <View style={styles.infoItem}>
            <View style={[styles.infoIcon, { backgroundColor: colors.warningLight }]}>
              <Ionicons name="cube-outline" size={16} color={colors.warning} />
            </View>
            <View>
              <Text style={styles.infoLabel}>Internal Freight Exp.</Text>
              <Text style={styles.infoValue}>₹{formatNumber(invoice.internalFreightExpense, { minDecimals: 2, maxDecimals: 2 })}</Text>
            </View>
          </View>
        ) : null}
        <View style={styles.infoItem}>
          <View style={[styles.infoIcon, { backgroundColor: invoice.isFinalized ? colors.successLight : colors.warningLight }]}>
            <Ionicons name={invoice.isFinalized ? "lock-closed" : "document-text"} size={16} color={invoice.isFinalized ? colors.success : colors.warning} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Document Status</Text>
            <Text style={[styles.infoValue, { color: invoice.isFinalized ? colors.success : colors.warning }]}>
              {invoice.isFinalized ? 'FINALIZED' : 'DRAFT'}
            </Text>
          </View>
        </View>

        {/* Dispatch Record Reference Info */}
        {(invoice as any).dispatch && (
          <View style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.compact, marginTop: Spacing.xs, borderWidth: 1, borderColor: colors.border, width: '100%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.tight }}>
              <Ionicons name="bus-outline" size={16} color={colors.primary} />
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}> DISPATCH & COURIER INFORMATION</Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.compact, rowGap: 6 }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Dispatch No: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.dispatchNo}</Text></Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Status: <Text style={{ fontWeight: '600', color: colors.success }}>{(invoice as any).dispatch.status.toUpperCase()}</Text></Text>

              {((invoice as any).dispatch.transporter || (invoice as any).dispatch.courierName) ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Carrier: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.transporter || (invoice as any).dispatch.courierName}</Text></Text>
              ) : null}

              {(invoice as any).dispatch.lrNo ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>LR/GR No: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.lrNo}</Text></Text>
              ) : null}

              {(invoice as any).dispatch.vehicleNo ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Vehicle: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.vehicleNo}</Text></Text>
              ) : null}

              {(invoice as any).dispatch.trackingId ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Tracking ID: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.trackingId}</Text></Text>
              ) : null}

              {(invoice as any).dispatch.totalBoxes ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Boxes: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.totalBoxes}</Text></Text>
              ) : null}

              {(invoice as any).dispatch.totalWeight ? (
                <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Weight: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{(invoice as any).dispatch.totalWeight}</Text></Text>
              ) : null}
            </View>

            {Platform.OS === 'web' && (invoice as any).dispatch.trackingUrl ? (
              <TouchableOpacity
                onPress={() => window.open((invoice as any).dispatch.trackingUrl, '_blank')}
                style={{ marginTop: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, alignSelf: 'flex-start' }}
              >
                <Ionicons name="open-outline" size={13} color={colors.primary} />
                <Text style={{ ...Typography.caption, color: colors.primary, fontWeight: '600', textDecorationLine: 'underline' }}>Track shipment online</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </View>

      <Text style={styles.sectionTitle}>Items Details</Text>
      <View style={styles.itemsCard}>
        {(invoice.items || []).map((it, idx) => {
          const rate = it.rate || 0;
          const packing = it.packing || 1;
          const sub = it.qty * rate * packing;
          return (
            <View key={idx} style={[styles.itemRowDetail, idx < (invoice.items || []).length - 1 && styles.itemRowBorder]}>
              <View style={{ flex: 2 }}>
                <Text style={styles.itemNameText}>{it.name}</Text>
                <Text style={styles.itemSubTextDetail}>
                  {it.hsnCode ? `HSN: ${it.hsnCode} | ` : ''}{it.discountPercent && it.discountPercent > 0 ? `MRP: ₹${(it.mrp || rate).toFixed(2)} (Disc: ${it.discountPercent}%) | Net: ` : ''}Rate: ₹{rate.toFixed(2)}/pc | Qty: {it.qty} boxes {it.packing !== undefined && it.packing > 1 ? `(${it.packing} pcs/box)` : ''}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 3 }}>
                  {(it as any).batchNo ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                      <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                      <Text style={{ ...Typography.eyebrow, color: colors.primary }}>
                        Batch: {(it as any).batchNo}
                      </Text>
                    </View>
                  ) : null}
                  {(it as any).expiryDate ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                      <Ionicons name="calendar-outline" size={11} color={colors.danger} />
                      <Text style={{ ...Typography.eyebrow, color: colors.danger }}>
                        Exp: {formatDate(((it as any).expiryDate))}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={{ flex: 1, alignItems: 'flex-end', justifyContent: 'center' }}>
                <Text style={styles.itemQtyText}>₹{formatNumber(sub, { minDecimals: 2, maxDecimals: 2 })}</Text>
              </View>
            </View>
          );
        })}

        {invoice.mode === 'regular' && ((invoice.cgst || 0) > 0 || (invoice.sgst || 0) > 0 || (invoice.igst || 0) > 0) ? (
          <View style={{ borderTopWidth: 2, borderTopColor: colors.border, paddingTop: Spacing.snug, marginTop: Spacing.xs, gap: Spacing.tight, paddingBottom: Spacing.snug }}>
            {(invoice.totalMrp || 0) > 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[styles.itemNameText, { ...Typography.bodySm, color: colors.text.muted }]}>Total Item MRP</Text>
                <Text style={[styles.itemQtyText, { ...Typography.bodySm, color: colors.text.muted }]}>
                  ₹{formatNumber((invoice.totalMrp || 0), { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            )}
            {(invoice.totalDiscount || 0) > 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[styles.itemNameText, { ...Typography.bodySm, fontWeight: '600', color: colors.success }]}>Total Discount Saved</Text>
                <Text style={[styles.itemQtyText, { ...Typography.bodySm, fontWeight: '600', color: colors.success }]}>
                  - ₹{formatNumber((invoice.totalDiscount || 0), { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[styles.itemNameText, { ...Typography.bodySm, color: colors.text.secondary }]}>Taxable Base Amount</Text>
              <Text style={[styles.itemQtyText, { ...Typography.bodySm, color: colors.text.secondary }]}>
                ₹{formatNumber((invoice.baseAmount || 0), { minDecimals: 2, maxDecimals: 2 })}
              </Text>
            </View>
            {(invoice.cgst || 0) > 0 || (invoice.sgst || 0) > 0 ? (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[styles.itemNameText, { ...Typography.caption, color: colors.text.muted }]}>CGST</Text>
                  <Text style={[styles.itemQtyText, { ...Typography.caption, color: colors.text.muted }]}>
                    ₹{formatNumber((invoice.cgst || 0), { minDecimals: 2, maxDecimals: 2 })}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[styles.itemNameText, { ...Typography.caption, color: colors.text.muted }]}>SGST</Text>
                  <Text style={[styles.itemQtyText, { ...Typography.caption, color: colors.text.muted }]}>
                    ₹{formatNumber((invoice.sgst || 0), { minDecimals: 2, maxDecimals: 2 })}
                  </Text>
                </View>
              </>
            ) : (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[styles.itemNameText, { ...Typography.caption, color: colors.text.muted }]}>IGST</Text>
                <Text style={[styles.itemQtyText, { ...Typography.caption, color: colors.text.muted }]}>
                  ₹{formatNumber((invoice.igst || 0), { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, marginTop: Spacing.xs }}>
              <Text style={[styles.itemNameText, { ...Typography.body, fontWeight: '600' }]}>Nett Total</Text>
              <Text style={[styles.itemQtyText, { ...Typography.h3, color: colors.success }]}>
                ₹{formatNumber((invoice.amount || 0), { minDecimals: 2, maxDecimals: 2 })}
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.itemRowDetail, { borderTopWidth: 2, borderTopColor: colors.border, paddingVertical: Spacing.airy, marginTop: Spacing.xs }]}>
            <Text style={[styles.itemNameText, { ...Typography.body, fontWeight: '600' }]}>Grand Total</Text>
            <Text style={[styles.itemQtyText, { ...Typography.h3, color: colors.success }]}>
              ₹{formatNumber((invoice.amount || invoice.baseAmount || (invoice.items || []).reduce((acc, it) => acc + (it.qty * (it.rate || 0) * (it.packing || 1)), 0)), { minDecimals: 2, maxDecimals: 2 })}
            </Text>
          </View>
        )}
      </View>

      {/* Action Buttons Row (Single row layout for Desktop) */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.snug, marginTop: Spacing.loose, marginBottom: Spacing.md }}>
        {/* Finalize Button */}
        {!invoice.isFinalized && (
          <TouchableOpacity
            style={[styles.printBtn, { flex: 1, minWidth: 140, marginTop: 0, backgroundColor: colors.success }]}
            onPress={async () => {
              try {
                const val = invoice.amount || invoice.baseAmount || 0;
                if (val > 49999 && !invoice.ewayBillNo) {
                  showToast('GST Compliance Error: E-Way Bill No. is mandatory for invoices exceeding ₹49,999.', 'error');
                  return;
                }
                await api.finalizeSaleInvoice(invoice._id);
                onDeleted(); // Reload parent
                onClose();
              } catch (err: any) {
                showToast(err.message || 'Failed to finalize invoice', 'error');
              }
            }}
          >
            <Ionicons name="checkmark-done-circle" size={18} color={colors.onPrimary} />
            <Text style={styles.printBtnText}>Finalize Invoice</Text>
          </TouchableOpacity>
        )}

        {/* Edit Button */}
        {!invoice.isFinalized && (
          <TouchableOpacity
            style={[styles.printBtn, { flex: 1, minWidth: 140, marginTop: 0, backgroundColor: colors.info }]}
            onPress={() => {
              onClose();
              onEdit(invoice);
            }}
          >
            <Ionicons name="create-outline" size={18} color={colors.onPrimary} />
            <Text style={styles.printBtnText}>Edit Draft</Text>
          </TouchableOpacity>
        )}

        {/* Payments must be recorded through the Payments workflow so invoice and customer ledgers remain consistent. */}
        {invoice.isFinalized && invoice.status?.toLowerCase() !== 'paid' && (
          <>
            <TouchableOpacity
              style={[styles.printBtn, { flex: 1, minWidth: 140, marginTop: 0, backgroundColor: colors.success }]}
              onPress={() => { onClose(); router.push('/payments'); }}
            >
              <Ionicons name="cash-outline" size={18} color={colors.onPrimary} />
              <Text style={styles.printBtnText}>Record Payment</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.printBtn, { flex: 1, minWidth: 140, marginTop: 0, backgroundColor: colors.primary }]}
              onPress={async () => {
                try {
                  const orderData = await api.createPaymentOrder(invoice._id);
                  if (Platform.OS === 'web' && typeof window !== 'undefined') {
                    const script = document.createElement('script');
                    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
                    script.onload = () => {
                      const options = {
                        key: orderData.keyId, amount: orderData.amount, currency: orderData.currency,
                        name: 'Shekhar Bandhu Aushadhalaya', description: `Invoice ${orderData.invoiceNo}`, order_id: orderData.orderId,
                        prefill: { name: orderData.customerName, email: orderData.customerEmail, contact: orderData.customerPhone },
                        handler: async (response: any) => {
                          const verify = await api.verifyPayment({
                            razorpay_order_id: response.razorpay_order_id, razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature, invoiceId: invoice._id,
                          });
                          if (verify.success) { showToast('Payment recorded successfully.', 'success'); onDeleted(); onClose(); }
                        },
                        modal: { ondismiss: () => { } },
                      };
                      const rzp = new (window as any).Razorpay(options);
                      rzp.open();
                    };
                    document.body.appendChild(script);
                  } else {
                    showToast('Online payment is available on web. Use Record Payment for manual receipts.', 'info');
                  }
                } catch (err: any) { showToast(err.message || 'Failed to initiate payment', 'error'); }
              }}
            >
              <Ionicons name="globe-outline" size={18} color={colors.onPrimary} />
              <Text style={styles.printBtnText}>Pay Online</Text>
            </TouchableOpacity>
          </>
        )}

        <TouchableOpacity
          style={[styles.printBtn, { flex: 1, minWidth: 140, marginTop: 0, backgroundColor: colors.primary }]}
          onPress={() => printInvoice(invoice)}
        >
          <Ionicons name="print-outline" size={18} color={colors.onPrimary} />
          <Text style={styles.printBtnText}>Print Invoice</Text>
        </TouchableOpacity>

        {perm.can('invoice:delete') && invoice.status !== 'Cancelled' && (
          <TouchableOpacity style={[styles.deleteBtn, { flex: 1, minWidth: 140, marginTop: 0, marginBottom: 0 }]} onPress={handleDelete}>
            <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
            <Text style={styles.deleteBtnText}>Delete</Text>
          </TouchableOpacity>
        )}
      </View>
    </AppModal>
  );
}
