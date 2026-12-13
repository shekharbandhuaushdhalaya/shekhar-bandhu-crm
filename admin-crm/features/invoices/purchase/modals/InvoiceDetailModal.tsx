import { formatDate, formatMoney } from '../../../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import { View, Platform, Linking, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Typography } from '../../../../constants/theme';
import { api, Invoice, RawMaterial } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { useConfirm } from '../../../../utils/ConfirmContext';
import { createStyles } from '../purchaseStyles';
import { DetailItem } from '../../../../components/DetailItem';
import { Money } from '../../../../components/Money';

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
      bodyStyle={{ padding: Spacing.xxl }}
    >
      <View style={styles.profileHeader}>
        <View style={styles.profileAvatar}>
          <Ionicons name="receipt" size={36} color={colors.purple} />
        </View>
        <View style={styles.rowCenterGapSmCenterMarginVerticalXs}>
          <Text style={styles.profileName}>{invoice.invoiceNo}</Text>
          <TouchableOpacity
            style={styles.backgroundColorSuccess15PaddingHorizontalSmPaddingVerticalXsBorderRadiusSmBorderWidth1BorderColorSuccessRowCenterGapXs}
            onPress={handleUploadInvoiceDoc}
          >
            <Ionicons name="cloud-upload-outline" size={13} color={colors.success} />
            <Text style={styles.eyebrowColorSuccessFontWeight600}>Upload Receipt</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.profileSupplier}>{invoice.supplierName}</Text>
      </View>

      <View style={styles.infoGrid}>
        <DetailItem icon="pricetag" tone="success" valueTone="success" label="Billing Mode">INVOICE</DetailItem>
        <DetailItem icon="cash" tone="warning" label="Outstanding Balance"><Money value={invoice.amount} /></DetailItem>

        {((invoice.gstRate || 0) > 0 || invoice.mode === 'regular' || (invoice.mode as string) === 'pakka') && (
          <>
            <DetailItem
              icon="calculator-outline"
              tone="primary"
              label="GST Breakdown"
              caption={invoice.igst && invoice.igst > 0
                ? `IGST: ${formatMoney(invoice.igst)} (Inter-state)`
                : `CGST: ${formatMoney((invoice.cgst || 0))} | SGST: ${formatMoney((invoice.sgst || 0))} (Intra-state)`}
            >
              Base: {formatMoney(invoice.baseAmount) || '0.00'} | Rate: {invoice.gstRate || 0}%
            </DetailItem>
            <DetailItem icon="map-outline" tone="info" label="State of Supply & Party GSTIN">State: {invoice.stateOfSupply || 'Uttar Pradesh'} | GSTIN: {invoice.gstin || 'None'}</DetailItem>
          </>
        )}

        {invoice.warehouseName ? (
          <DetailItem icon="business" tone="info" label="Destination Warehouse">{invoice.warehouseName}</DetailItem>
        ) : null}

        {((invoice.freightAmount || 0) > 0 || (invoice.cartageAmount || 0) > 0) && (
          <DetailItem icon="car-outline" tone="info" label="Bill Freight & Cartage">
            {(invoice.freightAmount || 0) > 0 ? `Freight: ${formatMoney((invoice.freightAmount || 0))}` : ''}
            {(invoice.freightAmount || 0) > 0 && (invoice.cartageAmount || 0) > 0 ? ' | ' : ''}
            {(invoice.cartageAmount || 0) > 0 ? `Cartage: ${formatMoney((invoice.cartageAmount || 0))}` : ''}
          </DetailItem>
        )}

        {(invoice.internalFreightExpense || 0) > 0 && (
          <DetailItem icon="bus-outline" tone="warning" label="Internal Freight Expense (Paid by Us)"><Money value={invoice.internalFreightExpense || 0} /></DetailItem>
        )}

        {(invoice.transport || invoice.vehicleNo || invoice.ewayBillNo) && (
          <DetailItem icon="document-text-outline" tone="primary" label="Transport & E-way Bill Details">
            {invoice.transport ? `Transporter: ${invoice.transport}` : ''}
            {invoice.transport && (invoice.vehicleNo || invoice.ewayBillNo) ? ' | ' : ''}
            {invoice.vehicleNo ? `Vehicle: ${invoice.vehicleNo}` : ''}
            {invoice.vehicleNo && invoice.ewayBillNo ? ' | ' : ''}
            {invoice.ewayBillNo ? `GR/E-way No: ${invoice.ewayBillNo}` : ''}
          </DetailItem>
        )}

        <DetailItem icon="calendar" tone="primary" label="Invoice Date">{formatDate(invoice.date)} {formatDate(invoice.date, 'time')}</DetailItem>
        <DetailItem icon="shield-checkmark" tone={isPending ? 'warning' : 'success'} valueTone={isPending ? 'warning' : 'success'} label="Payment Status">{invoice.status.toUpperCase()}</DetailItem>
        <DetailItem icon={invoice.isFinalized ? "lock-closed" : "document-text"} tone={invoice.isFinalized ? 'success' : 'warning'} valueTone={invoice.isFinalized ? 'success' : 'warning'} label="Document Status">{invoice.isFinalized ? 'FINALIZED' : 'DRAFT'}</DetailItem>
      </View>

      {invoice.items && invoice.items.length > 0 && (
        <View style={styles.mtComfortable}>
          <Text style={[styles.groupLabel, { ...Typography.body, marginBottom: Spacing.sm, color: colors.text.primary }]}>Invoice Items</Text>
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
                  <View style={styles.flex35}>
                    <Text style={[styles.detailTableCell, { fontWeight: '600', paddingRight: Spacing.xs }]} numberOfLines={2}>{item.name}</Text>
                    {(item.batchNo || item.expiryDate) ? (
                      <Text style={styles.eyebrowColorSecondaryMarginTopXxs}>
                        {item.batchNo ? `Batch: ${item.batchNo}` : ''}
                        {item.batchNo && item.expiryDate ? ' | ' : ''}
                        {item.expiryDate ? `Exp: ${formatDate(item.expiryDate)}` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.detailTableCell, { flex: 1.2, textAlign: 'center' }]}>{qty} {unitDisplay}</Text>
                  <Money value={rate} style={[styles.detailTableCell, { flex: 1.0, textAlign: 'right' }]} />
                  <Text style={[styles.detailTableCell, { flex: 0.8, textAlign: 'center' }]}>{item.gstRate || 0}%</Text>
                  <Money value={itemTotal} style={[styles.detailTableCell, { flex: 1.0, textAlign: 'right', fontWeight: '600' }]} />
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Supporting Documents Vault */}
      <View style={styles.sectionDivider}>
        <Text style={styles.bodySmStrong2}> Supporting Documents & Scanned Receipts:</Text>

        {invoice.supportingDocuments && invoice.supportingDocuments.length > 0 ? (
          <View style={styles.gapTightMarginTopXs}>
            {invoice.supportingDocuments.map((doc: any, docIdx: number) => (
              <View key={docIdx} style={styles.metaBar}>
                <TouchableOpacity onPress={() => Platform.OS === 'web' ? window.open(doc.url, '_blank') : Linking.openURL(doc.url).catch(() => showToast('Unable to open the supporting document.', 'error'))} style={styles.rowCenterGapTightFillMarginRightSm}>
                  <Ionicons name="document-attach" size={15} color={colors.primary} />
                  <Text style={styles.bodySmPrimaryStrong} numberOfLines={1}>{doc.name}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteInvoiceDoc(doc.url)} style={styles.paddingXs}>
                  <Ionicons name="trash-outline" size={14} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.captionColorMutedFontStyleItalicMarginTopXxs}>No supporting documents uploaded.</Text>
        )}
      </View>

      {/* Action Buttons Row (Single row layout for Desktop) */}
      <View style={styles.rowFlexWrapWrapGapSnugMarginTopLooseMarginBottomMd}>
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
          <Text style={styles.captionColorSecondaryAlignSelfCenterPaddingHorizontalSm}>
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
