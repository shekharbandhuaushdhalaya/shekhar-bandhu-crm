import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import { Money } from '../../../components/Money';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { FormField } from '../../../components/FormField';
import { LightColors, NumericText, Radius, Semibold, Shadows, Spacing, Typography, withAlpha } from '../../../constants/theme';
import { api } from '../../../utils/api';
import { formatDate, formatMoneyAuto } from '../../../utils/format';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { webFieldStyle } from '../../../utils/webStyles';

type PartyOption = {
  _id?: string;
  name?: string;
  company?: string;
  displayName?: string;
  gstin?: string;
  regularBalance?: number;
};
type InvoiceOption = {
  _id?: string;
  invoiceNo?: string;
  customerName?: string;
  amount?: number;
  baseAmount?: number;
  date?: string;
};

export function CreateCreditNoteModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [type, setType] = useState<'credit_note' | 'debit_note'>('credit_note');
  const [partyType, setPartyType] = useState<'Customer' | 'Vendor'>('Customer');
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);
  const [customerInvoices, setCustomerInvoices] = useState<InvoiceOption[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const invoiceRequestRef = useRef(0);
  const partyRequestRef = useRef(0);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [reason, setReason] = useState('01 - Sales Return / Goods Rejection');
  const [totalAmount, setTotalAmount] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      invoiceRequestRef.current += 1;
      setLoadingInvoices(false);
      setType('credit_note');
      setPartyType('Customer');
      setPartyId('');
      setPartyName('');
      setInvoiceNo('');
      setCustomerInvoices([]);
      setReason('01 - Sales Return / Goods Rejection');
      setTotalAmount('');
      setGstRate('18');
      setError('');
      setShowPartyDropdown(false);
    }
  }, [visible]);

  useEffect(() => {
    const requestId = ++partyRequestRef.current;
    if (!visible) return () => { partyRequestRef.current += 1; };
    const loadParties = async () => {
      try {
        const res = partyType === 'Customer' ? await api.getCustomers() : await api.getVendors();
        if (requestId === partyRequestRef.current) setParties((res || []) as PartyOption[]);
      } catch (err) {
        if (requestId === partyRequestRef.current) console.error(err);
      }
    };
    loadParties();
    return () => { partyRequestRef.current += 1; };
  }, [visible, partyType]);

  const filteredParties = partyName
    ? parties.filter(p =>
        (p.company || '').toLowerCase().includes(partyName.toLowerCase()) ||
        (p.name || '').toLowerCase().includes(partyName.toLowerCase()) ||
        (p.displayName || '').toLowerCase().includes(partyName.toLowerCase())
      )
    : parties;

  const handleSelectParty = async (p: PartyOption) => {
    const selectedName = p.company || p.displayName || p.name || '';
    const requestId = ++invoiceRequestRef.current;
    setPartyId(p._id || '');
    setPartyName(selectedName);
    setShowPartyDropdown(false);
    setCustomerInvoices([]);
    setInvoiceNo('');
    setTotalAmount('');

    if (partyType === 'Customer') {
      setLoadingInvoices(true);
      try {
        const invs = await api.getSaleInvoices(selectedName);
        if (requestId !== invoiceRequestRef.current) return;
        const matched = ((invs || []) as InvoiceOption[]).filter((inv) =>
          (inv.customerName || '').toLowerCase().includes(selectedName.toLowerCase()) ||
          (p.company && (inv.customerName || '').toLowerCase().includes(p.company.toLowerCase())) ||
          (p.name && (inv.customerName || '').toLowerCase().includes(p.name.toLowerCase()))
        );
        setCustomerInvoices(matched);
        if (matched.length > 0) {
          setInvoiceNo(matched[0].invoiceNo || '');
          setTotalAmount((matched[0].baseAmount || matched[0].amount || 0).toString());
        }
      } catch (err) {
        if (requestId === invoiceRequestRef.current) console.error('Failed to load customer invoices:', err);
      } finally {
        if (requestId === invoiceRequestRef.current) setLoadingInvoices(false);
      }
    }
  };

  const handleSave = async () => {
    if (saving) return;
    const base = Number(totalAmount);
    const rate = Number(gstRate);
    if (!partyName.trim() || !Number.isFinite(base) || base <= 0) {
      setError('Please select a party and enter a valid base amount.');
      return;
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setError('Enter a valid GST rate between 0 and 100%.');
      return;
    }
    if (!reason.trim()) {
      setError('Please provide a reason for this note.');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const tax = (base * rate) / 100;
      const total = Math.round(base + tax);

      const targetParty = parties.find(p => p._id === partyId || (p.company || p.name || '').toLowerCase() === partyName.trim().toLowerCase());
      const gstin = targetParty?.gstin || '';
      const isIntraState = gstin ? gstin.startsWith('09') : true;

      const cgst = rate > 0 && isIntraState ? tax / 2 : 0;
      const sgst = rate > 0 && isIntraState ? tax / 2 : 0;
      const igst = rate > 0 && !isIntraState ? tax : 0;

      await api.createCreditNote({
        type,
        partyType,
        partyId: partyId || undefined,
        partyName: partyName.trim(),
        invoiceNo: invoiceNo.trim(),
        baseAmount: base,
        gstRate: rate,
        cgst,
        sgst,
        igst,
        totalAmount: total,
        reason: reason.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create note');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="New Credit / Debit Note"
      size="md"
      loading={saving}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save Note', variant: 'primary', onPress: handleSave, loading: saving, disabled: !partyName || !totalAmount },
      ]}
    >
      <View style={styles.modalBody}>
            {error ? <Text style={styles.modalError}>{error}</Text> : null}

            {/* Note Type Selector */}
            <Text style={styles.label}>Note Type *</Text>
            <View style={styles.summaryRow2}>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  type === 'credit_note' && { backgroundColor: colors.success, borderColor: colors.success }
                ]}
                onPress={() => setType('credit_note')}
              >
                <Text style={[styles.toggleText, type === 'credit_note' && { color: colors.onPrimary }]}>Credit Note (Return/Discount)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  type === 'debit_note' && { backgroundColor: colors.danger, borderColor: colors.danger }
                ]}
                onPress={() => setType('debit_note')}
              >
                <Text style={[styles.toggleText, type === 'debit_note' && { color: colors.onPrimary }]}>Debit Note (Price Adjustment)</Text>
              </TouchableOpacity>
            </View>

            {/* Party Type Selector */}
            <Text style={styles.label}>Party Type *</Text>
            <View style={styles.summaryRow2}>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  partyType === 'Customer' && { backgroundColor: colors.primary, borderColor: colors.primary }
                ]}
                onPress={() => { invoiceRequestRef.current += 1; setLoadingInvoices(false); setCustomerInvoices([]); setInvoiceNo(''); setTotalAmount(''); setPartyType('Customer'); setPartyId(''); setPartyName(''); }}
              >
                <Text style={[styles.toggleText, partyType === 'Customer' && { color: colors.onPrimary }]}>Customer</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  partyType === 'Vendor' && { backgroundColor: colors.primary, borderColor: colors.primary }
                ]}
                onPress={() => { invoiceRequestRef.current += 1; setLoadingInvoices(false); setCustomerInvoices([]); setInvoiceNo(''); setTotalAmount(''); setPartyType('Vendor'); setPartyId(''); setPartyName(''); }}
              >
                <Text style={[styles.toggleText, partyType === 'Vendor' && { color: colors.onPrimary }]}>Vendor</Text>
              </TouchableOpacity>
            </View>

            {/* Party Selection Autocomplete */}
            <View style={styles.filterBarTop}>
              <FormField label={`${partyType} Name`} required>
                <TextInput
                  placeholder={`Search ${partyType.toLowerCase()}...`}
                  placeholderTextColor={colors.text.muted}
                  value={partyName}
                  onChangeText={(txt) => {
                    setPartyName(txt);
                    const exact = parties.find(p => (p.company || p.name || '').toLowerCase() === txt.trim().toLowerCase());
                    if (exact) setPartyId(exact._id || ''); else setPartyId('');
                    setShowPartyDropdown(true);
                  }}
                  onFocus={() => setShowPartyDropdown(true)}
                />
              </FormField>
              {showPartyDropdown && filteredParties.length > 0 && (
                <View style={styles.dropdownList}>
                  {filteredParties.slice(0, 5).map((p) => (
                    <TouchableOpacity key={p._id} style={styles.dropdownItem} onPress={() => handleSelectParty(p)}>
                      <Text style={styles.dropdownItemText}>{p.company || p.name}</Text>
                      <Text style={styles.dropdownItemSub}>
                        Outstanding Balance: <Money value={p.regularBalance || 0} compact />
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            {/* GST Statutory Reason Selector */}
            <View style={styles.blockSpacing}>
              <Text style={styles.label}>GST Statutory Reason *</Text>
              {Platform.OS === 'web' ? (
                <select
                  value={reason}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setReason(e.target.value)}
                  style={webFieldStyle(colors, { background: colors.bg.primary }, { padding: '10px 12px' })}
                >
                  <option value="01 - Sales Return / Goods Rejection">01 - Sales Return / Goods Rejection</option>
                  <option value="02 - Post Sale Discount / Rate Difference">02 - Post Sale Discount / Rate Difference</option>
                  <option value="03 - Deficiency in Services / Shortage">03 - Deficiency in Services / Shortage</option>
                  <option value="04 - Correction in Invoice / Tax Rate Adjustment">04 - Correction in Invoice / Tax Rate Adjustment</option>
                  <option value="05 - Other Adjustment">05 - Other Adjustment</option>
                </select>
              ) : (
                <TextInput
                  style={styles.input}
                  placeholder="Reason for issuance..."
                  placeholderTextColor={colors.text.muted}
                  value={reason}
                  onChangeText={setReason}
                />
              )}
            </View>

            {/* Linked Invoice Reference */}
            <View style={styles.blockSpacing}>
              <Text style={styles.label}>Linked Original Invoice No. (Rule 53 Mandate)</Text>
              {loadingInvoices ? (
                <View style={styles.fieldRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.mutedBody}>Fetching customer invoices...</Text>
                </View>
              ) : (customerInvoices.length > 0 && Platform.OS === 'web') ? (
                <select
                  value={invoiceNo}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    const selInvNo = e.target.value;
                    setInvoiceNo(selInvNo);
                    const selected = customerInvoices.find(inv => inv.invoiceNo === selInvNo);
                    if (selected) {
                      setTotalAmount((selected.baseAmount || selected.amount || 0).toString());
                    }
                  }}
                  style={webFieldStyle(colors, { background: colors.bg.primary, height: 44 }, { padding: '10px 12px' })}
                >
                  <option value="">-- Select Linked Invoice --</option>
                  {customerInvoices.map((inv) => (
                    <option key={inv._id} value={inv.invoiceNo}>
                      {inv.invoiceNo} | {formatDate((inv.date || Date.now()))} | {formatMoneyAuto((inv.amount || 0))}
                    </option>
                  ))}
                </select>
              ) : (
                <TextInput
                  style={styles.input}
                  placeholder="e.g. SB-2026-001"
                  placeholderTextColor={colors.text.muted}
                  value={invoiceNo}
                  onChangeText={setInvoiceNo}
                />
              )}
            </View>

            {/* Amount & Tax Breakdown */}
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>
                 GST Tax & Value Adjustment (Rule 53)
              </Text>
              
              <View style={styles.chipRow}>
                <View style={styles.flexFill}>
                  <FormField label="Taxable Base Amount (₹)" required>
                    <TextInput
                      style={styles.cardSurface}                    placeholder="0.00"
                      placeholderTextColor={colors.text.muted}
                      value={totalAmount}
                      onChangeText={setTotalAmount}
                      keyboardType="numeric"
                    />
                  </FormField>
                </View>

                <View style={styles.flexFill}>
                  <Text style={styles.label}>GST Rate (%)</Text>
                  {Platform.OS === 'web' ? (
                    <select
                      value={gstRate}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setGstRate(e.target.value)}
                      style={webFieldStyle(colors, { background: colors.bg.card, height: 44 }, { padding: '10px 12px' })}
                    >
                      <option value="0">0% (Nil / Exempt)</option>
                      <option value="5">5% GST</option>
                      <option value="12">12% GST</option>
                      <option value="18">18% GST (Standard)</option>
                      <option value="28">28% GST</option>
                    </select>
                  ) : (
                    <TextInput
                      style={[styles.input, { backgroundColor: colors.bg.card }]}
                      placeholder="18"
                      value={gstRate}
                      onChangeText={setGstRate}
                      keyboardType="numeric"
                    />
                  )}
                </View>
              </View>

              {/* Calculated Tax Preview */}
              {(() => {
                const base = parseFloat(totalAmount) || 0;
                const rate = parseFloat(gstRate) || 0;
                const tax = (base * rate) / 100;
                const total = base + tax;
                return (
                  <View style={styles.panelFooter}>
                    <Text style={styles.mutedCaption}>
                      Tax: <Money value={tax} />
                      {rate > 0 ? <> (CGST: <Money value={tax / 2} /> | SGST: <Money value={tax / 2} />)</> : ' (Nil)'}
                    </Text>
                    <Text style={[styles.totalText, { color: type === 'credit_note' ? colors.success : colors.danger }]}>
                      Total: <Money value={total} />
                    </Text>
                  </View>
                );
              })()}
            </View>
      </View>
    </AppModal>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  blockSpacing: { marginBottom: Spacing.lg },
  cardSurface: { backgroundColor: colors.bg.card },
  chipRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.sm },
  dropdownItem: { padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemSub: { ...NumericText, ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  dropdownItemText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  dropdownList: { position: 'absolute', top: '100%', left: 0, right: 0, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, marginTop: Spacing.xs, maxHeight: 150, zIndex: 9999, ...Shadows.floating },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, height: 44 },
  filterBarTop: { zIndex: 2000, position: 'relative', marginBottom: Spacing.lg },
  input: { ...Typography.body, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, backgroundColor: colors.bg.primary, color: colors.text.primary },
  label: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm },
    modalError: { ...Typography.bodySm, padding: Spacing.md, backgroundColor: withAlpha(colors.danger, 0.082), borderRadius: Radius.sm, color: colors.danger, ...Semibold, marginBottom: Spacing.lg },
  mutedBody: { ...Typography.bodySm, color: colors.text.muted },
  mutedCaption: { ...NumericText, ...Typography.caption, color: colors.text.muted },
  panel: { backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg, borderWidth: 1, borderColor: colors.border },
  panelFooter: { marginTop: Spacing.xs, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelTitle: { ...Typography.caption, color: colors.primary, marginBottom: Spacing.sm },
  summaryRow2: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg },
  toggleBtn: { flex: 1, height: 40, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.primary, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.sm },
  toggleText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, textAlign: 'center' },
  totalText: { ...Typography.bodySm, ...Semibold },
});
