import { formatDate, formatNumber } from '../../../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Vendor } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { useRouter } from 'expo-router';
import { createStyles } from '../vendorStyles';

export default function VendorDetailModal({ vendor, visible, onClose, onDeleted, onEdit }: { vendor: Vendor | null; visible: boolean; onClose: () => void; onDeleted: () => void; onEdit: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const { user } = useAuth();
  const perm = usePermission();
  const canAccessCash = user?.canAccessCash ?? false;
  const [scorecard, setScorecard] = useState<any>(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecardError, setScorecardError] = useState('');
  const [supplierLedger, setSupplierLedger] = useState<any>(null);
  const [supplierLedgerLoading, setSupplierLedgerLoading] = useState(false);
  const [supplierLedgerError, setSupplierLedgerError] = useState('');
  const [supplierActivity, setSupplierActivity] = useState<any[]>([]);
  const [supplierActivityLoading, setSupplierActivityLoading] = useState(false);
  const [supplierActivityError, setSupplierActivityError] = useState('');
  const [supplierActivityRetry, setSupplierActivityRetry] = useState(0);
  const canViewSupplierLedger = perm.can('payment:view');
  const canViewSupplierActivity = perm.can('vendor:view');

  useEffect(() => {
    if (!visible || !vendor?._id) return;
    let active = true;
    setScorecardLoading(true);
    setScorecardError('');
    api.getSupplierScorecard(vendor._id).then((result: any) => {
      if (active) setScorecard(result?.scorecard || null);
    }).catch((error: any) => {
      if (active) setScorecardError(error?.message || 'Unable to load supplier performance evidence');
    }).finally(() => {
      if (active) setScorecardLoading(false);
    });
    return () => { active = false; };
  }, [visible, vendor?._id]);

  useEffect(() => {
    if (!visible || !vendor?._id || !canViewSupplierLedger) {
      setSupplierLedger(null);
      setSupplierLedgerError('');
      setSupplierLedgerLoading(false);
      return;
    }
    let active = true;
    setSupplierLedgerLoading(true);
    setSupplierLedgerError('');
    api.requestJson(`/payments/ledger/Vendor/${encodeURIComponent(vendor._id)}?page=1&limit=20`)
      .then((result: any) => { if (active) setSupplierLedger(result); })
      .catch(() => { if (active) setSupplierLedgerError('Supplier financial activity could not be loaded.'); })
      .finally(() => { if (active) setSupplierLedgerLoading(false); });
    return () => { active = false; };
  }, [visible, vendor?._id, canViewSupplierLedger]);

  useEffect(() => {
    if (!visible || !vendor?._id || !canViewSupplierActivity) {
      setSupplierActivity([]);
      setSupplierActivityError('');
      setSupplierActivityLoading(false);
      return;
    }
    let active = true;
    setSupplierActivityLoading(true);
    setSupplierActivityError('');
    api.getVendorActivityTimeline(vendor._id)
      .then((result: any) => { if (active) setSupplierActivity(result?.events || []); })
      .catch(() => { if (active) setSupplierActivityError('Supplier procurement history could not be loaded.'); })
      .finally(() => { if (active) setSupplierActivityLoading(false); });
    return () => { active = false; };
  }, [visible, vendor?._id, canViewSupplierActivity, supplierActivityRetry]);

  if (!vendor) return null;

  const handleDelete = async () => {
    try {
      const success = await api.deleteVendor(vendor._id);
      if (success) {
        onDeleted();
        onClose();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to delete vendor', 'error');
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Vendor Details"
      subtitle={vendor.displayName || vendor.name || undefined}
      size="lg"
      bodyStyle={{ padding: Spacing.lg }}
    >
          <View style={styles.profileHeader}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>{(vendor.displayName || vendor.name || 'V').charAt(0)}</Text>
            </View>
            <Text style={styles.profileName}>{vendor.displayName || vendor.name || 'N/A'}</Text>
            <Text style={styles.profileCompany}>{vendor.registeredName || vendor.company || 'N/A'}</Text>
          </View>

          <View style={styles.infoGrid}>
            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>General Profile</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="person" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Contact Person</Text>
                <Text style={styles.infoValue}>{vendor.contactPerson || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="call" size={16} color={colors.success} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Phone Number</Text>
                <Text style={styles.infoValue}>{vendor.phone || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="mail" size={16} color={colors.info} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Email</Text>
                <Text style={styles.infoValue}>{vendor.email || 'N/A'}</Text>
              </View>
            </View>

            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Tax & Statutory Information</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="finger-print" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>GSTIN</Text>
                <Text style={styles.infoValue}>{vendor.gstin || 'Not Provided'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="card" size={16} color={colors.warning} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>PAN (Extracted)</Text>
                <Text style={styles.infoValue}>{vendor.pan || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="ribbon" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Manufacturing License (GMP)</Text>
                <Text style={styles.infoValue}>{vendor.manufacturingLicenseNo || 'N/A'}</Text>
              </View>
            </View>
            {(vendor as any).manufacturingLicenseExpiry ? (
              <View style={styles.infoItem}>
                <Ionicons name="calendar" size={16} color={colors.danger} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>License Expiry Date</Text>
                  <Text style={styles.infoValue}>{formatDate(((vendor as any).manufacturingLicenseExpiry), 'dayNumeric')}</Text>
                </View>
              </View>
            ) : null}
            <View style={styles.infoItem}>
              <Ionicons name="map" size={16} color={colors.info} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>State / UT (From PIN)</Text>
                <Text style={styles.infoValue}>{vendor.state || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="location" size={16} color={colors.text.muted} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>City & PIN</Text>
                <Text style={styles.infoValue}>{vendor.addressCity ? `${vendor.addressCity} - ` : ''}{vendor.addressPin || 'N/A'}</Text>
              </View>
            </View>

            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Bank Settlement Details</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="business" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Bank Account Number</Text>
                <Text style={styles.infoValue}>{vendor.bankAccountNumber || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="ribbon" size={16} color={colors.success} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>IFSC Code</Text>
                <Text style={styles.infoValue}>{vendor.bankIfsc || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="wallet" size={16} color={colors.info} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Bank Name & Branch</Text>
                <Text style={styles.infoValue}>
                  {vendor.bankName ? `${vendor.bankName} (${vendor.bankBranch || 'N/A'})` : 'N/A'}
                </Text>
              </View>
            </View>

            <View style={styles.infoSectionHeader}>
              <Text style={styles.infoSectionTitle}>Outstanding Balances & Terms</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="cash" size={16} color={colors.success} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Invoice Balance (GST) {(vendor as any).recordTracking !== 'cash_ledger' ? '⭐ (Active Ledger)' : ''}</Text>
                <Text style={[styles.infoValue, { color: vendor.regularBalance > 0 ? colors.success : colors.text.muted }]}>
                  ₹{formatNumber(vendor.regularBalance, { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            </View>

            <View style={styles.infoItem}>
              <Ionicons name="wallet-outline" size={16} color={colors.warning} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Challan Balance (Cash/No GST) {(vendor as any).recordTracking === 'cash_ledger' ? '⭐ (Active Ledger)' : ''}</Text>
                <Text style={[styles.infoValue, { color: (vendor.cashBalance || 0) > 0 ? colors.warning : colors.text.muted }]}>
                  ₹{formatNumber((vendor.cashBalance || 0), { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            </View>

            <View style={styles.infoItem}>
              <Ionicons name="time" size={16} color={colors.primary} style={styles.infoIcon} />
              <View>
                <Text style={styles.infoLabel}>Payment Terms & Category</Text>
                <Text style={styles.infoValue}>{vendor.paymentTerms} | {vendor.productCategory}</Text>
              </View>
            </View>
          </View>

          <View style={styles.infoSectionHeader}>
            <Text style={styles.infoSectionTitle}>Supplier Performance — Last 12 Months</Text>
          </View>
          {scorecardLoading ? (
            <View style={{ paddingVertical: Spacing.airy, alignItems: 'center' }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.infoLabel}>Loading verified PO, GRN, return and qualification metrics…</Text>
            </View>
          ) : scorecardError ? (
            <Text style={styles.infoValue}>{scorecardError}</Text>
          ) : scorecard ? (
            <View style={{ gap: Spacing.snug, marginTop: Spacing.sm }}>
              <View style={styles.infoItem}>
                <Ionicons name="cart-outline" size={16} color={colors.primary} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>Purchase orders / value</Text>
                  <Text style={styles.infoValue}>{scorecard.purchaseOrderCount} orders · ₹{formatNumber(Number(scorecard.totalPurchaseOrderValue || 0), { maxDecimals: 2 })}</Text>
                </View>
              </View>
              <View style={styles.infoItem}>
                <Ionicons name="time-outline" size={16} color={colors.info} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>On-time delivery (fully accepted orders with promised dates)</Text>
                  <Text style={styles.infoValue}>{scorecard.onTimeDeliveryRate == null ? 'Insufficient verified history' : scorecard.onTimeDeliveryRate + '%'} · {scorecard.onTimeDeliveryCount} on time / {scorecard.lateDeliveryCount} late</Text>
                </View>
              </View>
              <View style={styles.infoItem}>
                <Ionicons name="flask-outline" size={16} color={colors.success} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>GRN acceptance rate</Text>
                  <Text style={styles.infoValue}>{scorecard.acceptanceRate == null ? 'No receipt data' : scorecard.acceptanceRate + '%'} · Accepted {scorecard.acceptedQuantity} / Received {scorecard.receivedQuantity}</Text>
                </View>
              </View>
              <View style={styles.infoItem}>
                <Ionicons name="alert-circle-outline" size={16} color={colors.warning} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>Rejected quantity / supplier returns</Text>
                  <Text style={styles.infoValue}>Rejected {scorecard.rejectedQuantity} · Returned {scorecard.supplierReturnQuantity} ({scorecard.supplierReturnRate == null ? 'n/a' : scorecard.supplierReturnRate + '%'} of received)</Text>
                </View>
              </View>
              <View style={styles.infoItem}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} style={styles.infoIcon} />
                <View>
                  <Text style={styles.infoLabel}>Current raw-material qualification coverage</Text>
                  <Text style={styles.infoValue}>{scorecard.currentQualificationCoverage == null ? 'No raw-material qualification basis' : scorecard.currentQualificationCoverage + '%'} · {scorecard.currentlyQualifiedRawMaterials} / {scorecard.rawMaterialsOnPurchaseOrders} materials</Text>
                </View>
              </View>
              <Text style={styles.infoLabel}>Evidence-based indicators only. No composite supplier rating is inferred from missing or incomplete records.</Text>
            </View>
          ) : (
            <Text style={styles.infoLabel}>Supplier performance data is not available.</Text>
          )}

          {canViewSupplierActivity ? (
            <View style={{ marginTop: Spacing.comfortable }}>
              <View style={styles.infoSectionHeader}>
                <Text style={styles.infoSectionTitle}>Procurement & Receipt Timeline</Text>
              </View>
              {supplierActivityLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: Spacing.compact }} />
              ) : supplierActivityError ? (
                <View style={{ gap: Spacing.sm }}>
                  <Text style={styles.infoValue}>{supplierActivityError}</Text>
                  <TouchableOpacity
                    onPress={() => setSupplierActivityRetry(value => value + 1)}
                    accessibilityRole="button"
                    accessibilityLabel="Retry supplier procurement history"
                    style={{ alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.compact, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}
                  >
                    <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry procurement history</Text>
                  </TouchableOpacity>
                </View>
              ) : supplierActivity.length === 0 ? (
                <Text style={styles.infoLabel}>No purchase orders, goods receipts or supplier returns are recorded for this vendor.</Text>
              ) : (
                <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
                  {supplierActivity.slice(0, 15).map((event: any) => (
                    <TouchableOpacity
                      key={`${event.type}-${event.id}`}
                      disabled={!event.sourceRoute}
                      onPress={() => event.sourceRoute && router.push(event.sourceRoute as any)}
                      accessibilityRole={event.sourceRoute ? 'button' : undefined}
                      accessibilityLabel={event.sourceRoute ? `Open source record for ${event.reference}` : undefined}
                      style={{ flexDirection: 'row', gap: Spacing.snug, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.infoValue}>{event.type} · {event.reference || 'Reference unavailable'}</Text>
                        <Text style={styles.infoLabel}>{event.detail || 'Status unavailable'} · {event.date ? formatDate(event.date) : 'Date unavailable'}</Text>
                        {event.sourceRoute ? <Text style={{ ...Typography.caption, color: colors.primary, marginTop: 3 }}>Open source GRN →</Text> : null}
                      </View>
                      {event.amount != null ? (
                        <Text style={[styles.infoValue, { textAlign: 'right' }]}>₹{formatNumber(Number(event.amount), { maxDecimals: 2 })}</Text>
                      ) : null}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {canViewSupplierLedger ? (
            <View style={{ marginTop: Spacing.comfortable }}>
              <View style={styles.infoSectionHeader}>
                <Text style={styles.infoSectionTitle}>Recent Financial Activity</Text>
              </View>
              {supplierLedgerLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: Spacing.compact }} />
              ) : supplierLedgerError ? (
                <Text style={styles.infoValue}>{supplierLedgerError}</Text>
              ) : (supplierLedger?.entries || []).length === 0 ? (
                <Text style={styles.infoLabel}>No posted supplier ledger activity is available.</Text>
              ) : (
                <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
                  {(supplierLedger.entries || []).slice(0, 10).map((entry: any) => (
                    <TouchableOpacity key={entry.id} onPress={() => {
                      if (entry.sourceType === 'payment') router.push(`/payments?paymentId=${encodeURIComponent(entry.id)}`);
                      else if (entry.sourceType === 'credit-note' || entry.sourceType === 'debit-note') router.push(`/credit-notes?noteId=${encodeURIComponent(entry.id)}`);
                      else if (entry.sourceType === 'invoice' && entry.documentNo) router.push(`/invoices/purchase?search=${encodeURIComponent(entry.documentNo)}`);
                    }} style={{ flexDirection: 'row', gap: Spacing.snug, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.infoValue}>{entry.documentType || 'Ledger entry'} · {entry.documentNo || 'Reference unavailable'}</Text>
                        <Text style={styles.infoLabel}>{entry.date ? formatDate(entry.date) : 'Date unavailable'} · View source</Text>
                      </View>
                      <Text style={[styles.infoValue, { textAlign: 'right' }]}>
                        {entry.debit > 0 ? `Debit ₹${formatNumber(Number(entry.debit))}` : `Credit ₹${formatNumber(Number(entry.credit || 0))}`}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.loose, marginBottom: Spacing.md }}>
            <TouchableOpacity style={styles.editBtn} onPress={onEdit}>
              <Ionicons name="create-outline" size={16} color={colors.onPrimary} />
              <Text style={styles.editBtnText}>Edit Details</Text>
            </TouchableOpacity>
            {perm.can('vendor:delete') && (
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            )}
          </View>
    </AppModal>
  );
}
