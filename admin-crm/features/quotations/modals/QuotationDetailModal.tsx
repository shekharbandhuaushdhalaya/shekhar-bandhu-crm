import { formatDate, formatMoney, formatNumber } from '../../../utils/format';
import { AppModal } from '../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import { Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Typography } from '../../../constants/theme';
import { api, Quotation } from '../../../utils/api';
import { useAuth } from '../../../utils/auth';
import { usePermission } from '../../../utils/permissions';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../quotationStyles';

export default function QuotationDetailModal({ invoice, visible, onClose, onDeleted, onEdit }: { invoice: Quotation | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: (invoice: Quotation) => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const perm = usePermission();

  if (!invoice) return null;

  const handleDelete = async () => {
    try {
      const success = await api.deleteQuotation(invoice._id);
      if (success) {
        onDeleted();
        onClose();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to delete invoice', 'error');
    }
  };

  const handlePrintQuotation = () => {
    // Open synchronously inside the button gesture so the browser does not block the print tab.
    const printWindow = Platform.OS === 'web'
      ? window.open('', '_blank', 'width=800,height=900')
      : null;

    if (Platform.OS === 'web' && !printWindow) {
      showToast('Allow pop-ups for this site to print the quotation.', 'error');
      return;
    }

    void import('../printQuotation')
      .then(({ printQuotation }) => {
        printQuotation(invoice, message => showToast(message, 'info'), printWindow);
      })
      .catch(() => {
        printWindow?.close();
        showToast('Unable to load the quotation print service. Please try again.', 'error');
      });
  };

  const isOutstanding = invoice.status !== 'paid';

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Sale Quotation"
      size="full"
      bodyStyle={{ padding: Spacing.lg }}
      footer={[
        { label: 'Close', variant: 'secondary', onPress: onClose },
        { label: 'Print quotation', primary: true, onPress: handlePrintQuotation },
      ]}
    >
          <View style={styles.profileHeader}>
            <View style={styles.profileAvatar}>
              <Ionicons name="receipt" size={36} color={colors.primary} />
            </View>
            <Text style={styles.profileName}>{invoice.quotationNo}</Text>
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
                <Text style={styles.infoValue}>₹{formatNumber(invoice.amount)}</Text>
              </View>
            </View>

            {invoice.mode === 'pakka' && (
              <>
                <View style={styles.infoItem}>
                  <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="calculator-outline" size={16} color={colors.primary} />
                  </View>
                  <View>
                    <Text style={styles.infoLabel}>GST Breakdown</Text>
                    <Text style={styles.infoValue}>
                      Base: ₹{formatNumber(invoice.baseAmount) || '0'} | Rate: {invoice.gstRate || 0}%
                    </Text>
                    {invoice.igst && invoice.igst > 0 ? (
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                        IGST: ₹{formatNumber(invoice.igst)} (Inter-state)
                      </Text>
                    ) : (
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                        CGST: ₹{formatNumber((invoice.cgst || 0))} | SGST: ₹{formatNumber((invoice.sgst || 0))} (Intra-state)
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
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="calendar" size={16} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Quotation Date</Text>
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
                  {invoice.status.charAt(0).toUpperCase() + invoice.status.slice(1)}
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
                      {it.hsnCode ? `HSN: ${it.hsnCode} | ` : ''}Rate: {formatMoney(rate)}/pc | Qty: {it.qty} boxes {it.packing !== undefined && it.packing > 1 ? `(${it.packing} pcs/box)` : ''}
                    </Text>
                    {(it as any).batchNo ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: 3 }}>
                        <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                        <Text style={{ ...Typography.eyebrow, color: colors.primary }}>
                          Batch: {(it as any).batchNo}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flex: 1, alignItems: 'flex-end', justifyContent: 'center' }}>
                    <Text style={styles.itemQtyText}>₹{formatNumber(sub, { minDecimals: 2, maxDecimals: 2 })}</Text>
                  </View>
                </View>
              );
            })}

            {invoice.mode === 'pakka' && ((invoice.cgst || 0) > 0 || (invoice.sgst || 0) > 0 || (invoice.igst || 0) > 0) ? (
              <View style={{ borderTopWidth: 2, borderTopColor: colors.border, paddingTop: Spacing.snug, marginTop: Spacing.xs, gap: Spacing.tight, paddingBottom: Spacing.snug }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[styles.itemNameText, { ...Typography.bodySm, color: colors.text.secondary }]}>Base Amount</Text>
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

          {/* Finalize Button */}
          {!invoice.isFinalized && (
            <TouchableOpacity
              style={[styles.printBtn, { marginTop: Spacing.loose, backgroundColor: colors.success }]}
              onPress={async () => {
                try {
                  await api.updateQuotation(invoice._id);
                  onDeleted(); // Reload parent
                  onClose();
                } catch (err: any) {
                  showToast(err.message || 'Failed to finalize invoice', 'error');
                }
              }}
            >
              <Ionicons name="checkmark-done-circle" size={18} color={colors.onPrimary} />
              <Text style={styles.printBtnText}>Finalize Quotation</Text>
            </TouchableOpacity>
          )}

          {/* Edit Button */}
          {!invoice.isFinalized && (
            <TouchableOpacity
              style={[styles.printBtn, { marginTop: Spacing.snug, backgroundColor: colors.info }]}
              onPress={() => {
                onClose();
                onEdit(invoice);
              }}
            >
              <Ionicons name="create-outline" size={18} color={colors.onPrimary} />
              <Text style={styles.printBtnText}>Edit Draft Details</Text>
            </TouchableOpacity>
          )}

          {/* Convert through the authoritative Sales Order → Sale Challan flow */}
          {!(invoice as any).convertedToChallan && (
            <TouchableOpacity
              style={[styles.printBtn, { marginTop: Spacing.snug, backgroundColor: colors.purple }]}
              onPress={async () => {
                try {
                  const res = await api.convertQuotationToChallan(invoice._id);
                  showToast(`Sales Order ${res.order?.orderNo || ''} and draft Sale Challan ${res.challan?.challanNo || ''} created successfully!`, 'error');
                  onDeleted();
                  onClose();
                } catch (err: any) {
                  showToast(err.message || 'Failed to convert quotation to a Sales Order and Sale Challan', 'error');
                }
              }}
            >
              <Ionicons name="cart-outline" size={18} color={colors.onPrimary} />
              <Text style={styles.printBtnText}>Create Sales Order & Sale Challan</Text>
            </TouchableOpacity>
          )}

          {perm.can('quotation:delete') && (
            <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
              <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
              <Text style={styles.deleteBtnText}>Delete Quotation</Text>
            </TouchableOpacity>
          )}
    </AppModal>
  );
}
