import { formatDate, formatNumber } from '../../../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import { View, Platform, Linking, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Invoice, RawMaterial } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { useConfirm } from '../../../../utils/ConfirmContext';
import { createStyles } from '../purchaseStyles';

export default function InvoiceDetailModal({ invoice, visible, onClose, onDeleted, onEdit, rawMaterials = [] }: { invoice: Invoice | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: (invoice: Invoice) => void; rawMaterials?: RawMaterial[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const perm = usePermission();
  const { confirm } = useConfirm();
  const { showToast } = useToast();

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
        'Enter document or receipt URL:',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Attach',
            onPress: async (url?: string) => {
              if (!url) return;
              try {
                await api.addDocument('invoice', invoice._id, { name: 'Attached Purchase Receipt', url });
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
      description: 'Are you sure you want to delete this purchase invoice?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          const success = await api.deletePurchaseInvoice(invoice._id);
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

  const isPending = invoice.status === 'pending';

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Purchase Invoice"
      subtitle={invoice.invoiceNo}
      size="full"
      bodyStyle={{ padding: Spacing.lg }}
    >
      <View style={styles.profileHeader}>
        <View style={styles.profileAvatar}>
          <Ionicons name="receipt" size={36} color={colors.purple} />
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
            <Text style={{ ...Typography.eyebrow, color: colors.success, fontWeight: '600' }}>Upload Receipt</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.profileSupplier}>{invoice.supplierName}</Text>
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
          <View style={[styles.infoIcon, { backgroundColor: colors.warningLight }]}>
            <Ionicons name="cash" size={16} color={colors.warning} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Outstanding Balance</Text>
            <Text style={styles.infoValue}>₹{formatNumber(invoice.amount, { minDecimals: 2, maxDecimals: 2 })}</Text>
          </View>
        </View>

        {((invoice.gstRate || 0) > 0 || invoice.mode === 'regular' || (invoice.mode as string) === 'pakka') && (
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
                  State: {invoice.stateOfSupply || 'Uttar Pradesh'} | GSTIN: {invoice.gstin || 'None'}
                </Text>
              </View>
            </View>
          </>
        )}

        {invoice.warehouseName ? (
          <View style={styles.infoItem}>
            <View style={[styles.infoIcon, { backgroundColor: colors.infoLight }]}>
              <Ionicons name="business" size={16} color={colors.info} />
            </View>
            <View>
              <Text style={styles.infoLabel}>Destination Warehouse</Text>
              <Text style={styles.infoValue}>{invoice.warehouseName}</Text>
            </View>
          </View>
        ) : null}

        {((invoice.freightAmount || 0) > 0 || (invoice.cartageAmount || 0) > 0) && (
          <View style={styles.infoItem}>
            <View style={[styles.infoIcon, { backgroundColor: colors.infoLight }]}>
              <Ionicons name="car-outline" size={16} color={colors.info} />
            </View>
            <View>
              <Text style={styles.infoLabel}>Bill Freight & Cartage</Text>
              <Text style={styles.infoValue}>
                {(invoice.freightAmount || 0) > 0 ? `Freight: ₹${formatNumber((invoice.freightAmount || 0), { minDecimals: 2, maxDecimals: 2 })}` : ''}
                {(invoice.freightAmount || 0) > 0 && (invoice.cartageAmount || 0) > 0 ? ' | ' : ''}
                {(invoice.cartageAmount || 0) > 0 ? `Cartage: ₹${formatNumber((invoice.cartageAmount || 0), { minDecimals: 2, maxDecimals: 2 })}` : ''}
              </Text>
            </View>
          </View>
        )}

        {(invoice.internalFreightExpense || 0) > 0 && (
          <View style={styles.infoItem}>
            <View style={[styles.infoIcon, { backgroundColor: colors.warningLight }]}>
              <Ionicons name="bus-outline" size={16} color={colors.warning} />
            </View>
            <View>
              <Text style={styles.infoLabel}>Internal Freight Expense (Paid by Us)</Text>
              <Text style={styles.infoValue}>
                ₹{formatNumber((invoice.internalFreightExpense || 0), { minDecimals: 2, maxDecimals: 2 })}
              </Text>
            </View>
          </View>
        )}

        {(invoice.transport || invoice.vehicleNo || invoice.ewayBillNo) && (
          <View style={styles.infoItem}>
            <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="document-text-outline" size={16} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.infoLabel}>Transport & E-way Bill Details</Text>
              <Text style={styles.infoValue}>
                {invoice.transport ? `Transporter: ${invoice.transport}` : ''}
                {invoice.transport && (invoice.vehicleNo || invoice.ewayBillNo) ? ' | ' : ''}
                {invoice.vehicleNo ? `Vehicle: ${invoice.vehicleNo}` : ''}
                {invoice.vehicleNo && invoice.ewayBillNo ? ' | ' : ''}
                {invoice.ewayBillNo ? `GR/E-way No: ${invoice.ewayBillNo}` : ''}
              </Text>
            </View>
          </View>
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
          <View style={[styles.infoIcon, { backgroundColor: isPending ? colors.warningLight : colors.successLight }]}>
            <Ionicons name="shield-checkmark" size={16} color={isPending ? colors.warning : colors.success} />
          </View>
          <View>
            <Text style={styles.infoLabel}>Payment Status</Text>
            <Text style={[styles.infoValue, { color: isPending ? colors.warning : colors.success }]}>
              {invoice.status.toUpperCase()}
            </Text>
          </View>
        </View>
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
      </View>

      {invoice.items && invoice.items.length > 0 && (
        <View style={{ marginTop: Spacing.comfortable }}>
          <Text style={[styles.formLabel, { ...Typography.body, marginBottom: Spacing.sm, color: colors.text.primary }]}>Invoice Items</Text>
          <View style={styles.detailTable}>
            {/* Table Header */}
            <View style={styles.detailTableHeader}>
              <Text style={[styles.detailTableHeaderCell, { flex: 3.5 }]}>Raw Material</Text>
              <Text style={[styles.detailTableHeaderCell, { flex: 1.2, textAlign: 'center' }]}>Qty / Unit</Text>
              <Text style={[styles.detailTableHeaderCell, { flex: 1.0, textAlign: 'right' }]}>Rate (₹)</Text>
              <Text style={[styles.detailTableHeaderCell, { flex: 0.8, textAlign: 'center' }]}>GST</Text>
              <Text style={[styles.detailTableHeaderCell, { flex: 1.0, textAlign: 'right' }]}>Subtotal</Text>
            </View>

            {/* Table Body */}
            {invoice.items.map((item, idx) => {
              const qty = item.qty !== undefined ? item.qty : (item.boxes || 0);
              const rate = item.rate || 0;
              const itemSubtotal = qty * rate;
              const gstVal = (itemSubtotal * (item.gstRate || 0)) / 100;
              const itemTotal = itemSubtotal + gstVal;

              // Look up unit dynamically from raw materials if missing on invoice item
              const matchedRawMat = rawMaterials.find(rm => rm.name.toLowerCase() === item.name.toLowerCase() || rm._id === item.rawMaterialId);
              const unitDisplay = item.unit || matchedRawMat?.unit || 'units';

              return (
                <View key={idx} style={[styles.detailTableRow, { flexDirection: 'row', alignItems: 'center' }]}>
                  <View style={{ flex: 3.5 }}>
                    <Text style={[styles.detailTableCell, { fontWeight: '600', paddingRight: Spacing.xs }]} numberOfLines={2}>{item.name}</Text>
                    {(item.batchNo || item.expiryDate) ? (
                      <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginTop: Spacing.xxs }}>
                        {item.batchNo ? `Batch: ${item.batchNo}` : ''}
                        {item.batchNo && item.expiryDate ? ' | ' : ''}
                        {item.expiryDate ? `Exp: ${formatDate(item.expiryDate)}` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.detailTableCell, { flex: 1.2, textAlign: 'center' }]}>{qty} {unitDisplay}</Text>
                  <Text style={[styles.detailTableCell, { flex: 1.0, textAlign: 'right' }]}>₹{formatNumber(rate, { minDecimals: 2, maxDecimals: 2 })}</Text>
                  <Text style={[styles.detailTableCell, { flex: 0.8, textAlign: 'center' }]}>{item.gstRate || 0}%</Text>
                  <Text style={[styles.detailTableCell, { flex: 1.0, textAlign: 'right', fontWeight: '600' }]}>₹{formatNumber(itemTotal, { minDecimals: 2, maxDecimals: 2 })}</Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Supporting Documents Vault */}
      <View style={{ gap: Spacing.tight, marginVertical: Spacing.airy, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.airy }}>
        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}> Supporting Documents & Scanned Receipts:</Text>

        {invoice.supportingDocuments && invoice.supportingDocuments.length > 0 ? (
          <View style={{ gap: Spacing.tight, marginTop: Spacing.xs }}>
            {invoice.supportingDocuments.map((doc: any, docIdx: number) => (
              <View key={docIdx} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.snug, paddingVertical: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                <TouchableOpacity onPress={() => Platform.OS === 'web' ? window.open(doc.url, '_blank') : Linking.openURL(doc.url).catch(() => showToast('Unable to open the supporting document.', 'error'))} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, flex: 1, marginRight: Spacing.sm }}>
                  <Ionicons name="document-attach" size={15} color={colors.primary} />
                  <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{doc.name}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteInvoiceDoc(doc.url)} style={{ padding: Spacing.xs }}>
                  <Ionicons name="trash-outline" size={14} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : (
          <Text style={{ ...Typography.caption, color: colors.text.muted, fontStyle: 'italic', marginTop: Spacing.xxs }}>No supporting documents uploaded.</Text>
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
                await api.finalizePurchaseInvoice(invoice._id);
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

        {/* Payment status is driven by recorded payment allocations, not manual invoice edits. */}
        {invoice.isFinalized && invoice.status?.toLowerCase() !== 'paid' && (
          <Text style={{ ...Typography.caption, color: colors.text.secondary, alignSelf: 'center', paddingHorizontal: Spacing.sm }}>
            Record supplier payments in the Payments module; the invoice balance updates from payment allocations.
          </Text>
        )}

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
