import React, { useEffect, useState, useRef, useCallback } from 'react';
import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { View, ScrollView, Platform } from 'react-native';
import { api, Payment, Customer, Vendor } from '../../utils/api';
import { formatDate, formatNumber } from '../../utils/format';
import { useAuth } from '../../utils/auth';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from './paymentStyles';

export const GATEWAY_CLEARING_ACCOUNTS = [
  { _id: 'clearing_razorpay', name: 'Razorpay Online Gateway Clearing Account', code: 'RAZORPAY', type: 'online_gateway' },
  { _id: 'clearing_cod_courier', name: 'Courier COD Clearing Account (Delhivery/Shiprocket)', code: 'COD_COURIER', type: 'cod_courier' },
  { _id: 'clearing_cash_box', name: 'Store Counter Cash Box Clearing Account', code: 'CASH_BOX', type: 'counter_cash' },
];

export function AddPaymentModal({ visible, onClose, onSaved, initialType, fixedPartyId, fixedPartyName }: { visible: boolean, onClose: () => void, onSaved: () => void, initialType: 'receive' | 'make', fixedPartyId?: string, fixedPartyName?: string }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const getLocalDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [type, setType] = useState<'receive' | 'make'>(initialType);
  const [partyType, setPartyType] = useState<'Customer' | 'Vendor' | 'Gateway Clearing'>(initialType === 'receive' ? 'Customer' : 'Vendor');
  const [parties, setParties] = useState<any[]>([]);
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);
  const partyInputRef = useRef<any>(null);
  const [dropdownLayout, setDropdownLayout] = useState<{ x: number; y: number; width: number } | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalDateString());
  const [mode, setMode] = useState<'regular' | 'cash'>('regular');
  const [method, setMethod] = useState<'Cash' | 'Bank Transfer' | 'Cheque' | 'UPI'>('Cash');
  const [showMethodDropdown, setShowMethodDropdown] = useState(false);
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const methods = ['Cash', 'Bank Transfer', 'Cheque', 'UPI'];

  useEffect(() => {
    if (visible) {
      setType(initialType);
      setPartyType(initialType === 'receive' ? 'Customer' : 'Vendor');
      setPartyId(fixedPartyId || '');
      setPartyName(fixedPartyName || '');
      setShowPartyDropdown(false);
      setAmount('');
      setDate(getLocalDateString());
      setMode('regular');
      setMethod('Cash');
      setReferenceNo('');
      setNotes('');
    }
  }, [visible, initialType]);

  useEffect(() => {
    if (visible) {
      const loadParties = async () => {
        try {
          let res: any[] = [];
          if (partyType === 'Customer') {
            res = await api.getCustomers();
          } else if (partyType === 'Vendor') {
            res = await api.getVendors();
          } else {
            res = GATEWAY_CLEARING_ACCOUNTS;
          }
          setParties(res);

          // Auto-populate partyName if fixedPartyId was passed without name
          if (fixedPartyId && !partyName) {
            const found = res.find((p: any) => p._id === fixedPartyId);
            if (found) setPartyName(found.company || found.name);
          }
        } catch (err) {
          console.error(err);
        }
      };
      loadParties();
    }
  }, [visible, partyType, fixedPartyId]);

  const filteredParties = partyName
    ? parties.filter(p => (p.company || p.name).toLowerCase().includes(partyName.toLowerCase()))
    : parties;

  const handleSelectParty = (p: any) => {
    setPartyId(p._id);
    setPartyName(p.company || p.name);
    setShowPartyDropdown(false);
    setDropdownLayout(null);
  };

  const measureInput = useCallback(() => {
    if (partyInputRef.current && !fixedPartyId) {
      partyInputRef.current.measureInWindow((x: number, y: number, width: number, height: number) => {
        setDropdownLayout({ x, y: y + height + 4, width });
      });
    }
  }, [fixedPartyId]);

  const handleSave = async () => {
    if (!partyId || !amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      showToast('Please select a party and enter a valid amount.', 'error');
      return;
    }

    const parsedDate = date ? new Date(date) : new Date();
    if (isNaN(parsedDate.getTime())) {
      showToast('Please enter a valid date (YYYY-MM-DD).', 'error');
      return;
    }

    try {
      await api.createPayment({
        type,
        partyType: partyType as any,
        partyId,
        partyName,
        amount: Number(amount),
        mode,
        paymentMethod: method,
        referenceNo: referenceNo.trim(),
        notes: notes.trim(),
        date: parsedDate.toISOString(),
      });
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save payment.', 'error');
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={type === 'receive' ? 'Receive Payment' : 'Make Payment'}
      size="md"
      keyboardAvoiding
      scrollable={false}
      bodyStyle={{ padding: 0 }}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save payment', primary: true, onPress: handleSave, disabled: !(partyId && amount) },
      ]}
    >
      {/* Party Selection — outside ScrollView so dropdown can render below without being clipped by ScrollView */}
      <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm, zIndex: 100 } as any}>
        <Text style={styles.label}>{partyType} *</Text>
        {/* Inner wrapper is the positioning anchor — dropdown left:0/right:0 matches input width */}
        <View style={{ position: 'relative' }}>
          <TextInput
            style={[styles.input, fixedPartyId && { backgroundColor: colors.bg.secondary, color: colors.text.muted }]}
            placeholder={`Search ${type === 'receive' ? 'customer' : 'vendor'}...`}
            placeholderTextColor={colors.text.muted}
            value={partyName}
            onChangeText={(txt) => {
              setPartyName(txt);
              const exact = parties.find(p => (p.company || p.name).toLowerCase() === txt.trim().toLowerCase());
              if (exact) { setPartyId(exact._id); } else { setPartyId(''); }
              setShowPartyDropdown(true);
            }}
            onFocus={() => { if (!fixedPartyId) setShowPartyDropdown(true); }}
            editable={!fixedPartyId}
          />
          {showPartyDropdown && filteredParties.length > 0 && (
            <View style={[styles.dropdownList, { maxHeight: 220 }]}>
              <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                {filteredParties.slice(0, 8).map((p) => (
                  <TouchableOpacity
                    key={p._id}
                    style={styles.dropdownItem}
                    onPress={() => handleSelectParty(p)}
                  >
                    <Text style={styles.dropdownItemText}>{p.company || p.name}</Text>
                    <Text style={styles.dropdownItemSub}>
                      GST Bal: ₹{formatNumber((p.regularBalance || 0))}
                      {canAccessCash && ` | Cash Bal: ₹${formatNumber((p.cashBalance || 0))}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </View>


      <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Selected Party Balance Preview & Quick Fill */}
        {partyId && (
          <View style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.snug, marginBottom: Spacing.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Current due balance</Text>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xxs }}>
                GST: ₹{formatNumber(((parties.find(p => p._id === partyId)?.regularBalance) || 0))}
                {canAccessCash && ` | Cash: ₹${formatNumber((parties.find(p => p._id === partyId)?.cashBalance) || 0)}`}
              </Text>
            </View>
            <TouchableOpacity
              style={{ backgroundColor: colors.primary + '15', borderColor: colors.primary + '40', borderWidth: 1, paddingHorizontal: Spacing.snug, paddingVertical: 5, borderRadius: Radius.xs }}
              onPress={() => {
                const selParty = parties.find(p => p._id === partyId);
                if (selParty) {
                  const bal = mode === 'cash' ? (selParty.cashBalance || 0) : (selParty.regularBalance || 0);
                  if (bal > 0) setAmount(bal.toString());
                }
              }}
            >
              <Text style={{ ...Typography.caption, color: colors.primary }}>Fill Due</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Amount */}
        <View style={{ marginBottom: Spacing.md }}>
          <Text style={styles.label}>Amount *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0 }]}>
            <Text style={{ paddingLeft: Spacing.compact, paddingRight: Spacing.xs, color: colors.text.secondary, fontWeight: '600' }}>₹</Text>
            <TextInput
              style={{ ...Typography.body, flex: 1, height: '100%', color: colors.text.primary }}
              placeholder="0.00"
              placeholderTextColor={colors.text.muted}
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
            />
          </View>
        </View>

        {/* Date */}
        <View style={{ marginBottom: Spacing.md }}>
          <Text style={styles.label}>Date *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.compact }]}>
            <Ionicons name="calendar-outline" size={16} color={colors.text.muted} />
            {Platform.OS === 'web' ? React.createElement('input', {
              type: 'date',
              value: date,
              onChange: (e: any) => setDate(e.target.value),
              style: { ...Typography.body, flex: 1, height: '100%', border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
            }) : (
              <TextInput
                style={{ ...Typography.body, flex: 1, height: '100%', color: colors.text.primary }}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.text.muted}
                value={date}
                onChangeText={setDate}
              />
            )}
          </View>
        </View>

        {/* Mode & Method row */}
        {canAccessCash && (
          <View style={[styles.row, { zIndex: 1000, position: 'relative' }]}>
            <View style={{ flex: 1, zIndex: 1000 }}>
              <Text style={styles.label}>Mode</Text>
              <View style={styles.toggleGroup}>
                <TouchableOpacity
                  style={[styles.toggleBtn, mode === 'regular' && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  onPress={() => setMode('regular')}
                >
                  <Text style={[styles.toggleText, mode === 'regular' && { color: colors.onPrimary }]}>GST (Regular)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.toggleBtn, mode === 'cash' && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  onPress={() => setMode('cash')}
                >
                  <Text style={[styles.toggleText, mode === 'cash' && { color: colors.onPrimary }]}>Cash</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
          
          <View style={{ marginBottom: Spacing.md }}>
            <Text style={styles.label}>Payment Method</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: Spacing.xs }}>
              {methods.map(m => (
                <TouchableOpacity
                  key={m}
                  style={[
                    styles.toggleBtn, 
                    { marginRight: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: 9999 },
                    method === m && { backgroundColor: colors.primary, borderColor: colors.primary }
                  ]}
                  onPress={() => setMethod(m as any)}
                >
                  <Text style={[styles.toggleText, method === m && { color: colors.onPrimary }]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

        {/* Reference */}
        <View style={{ marginBottom: Spacing.md, zIndex: 500, position: 'relative' }}>
          <FormField label="Reference No. (Cheque / UTR)">
            <TextInput
              placeholder="Optional"
              placeholderTextColor={colors.text.muted}
              value={referenceNo}
              onChangeText={setReferenceNo}
            />
          </FormField>
        </View>

        {/* Notes */}
        <View style={{ marginBottom: Spacing.md, zIndex: 100, position: 'relative' }}>
          <FormField label="Notes">
            <TextInput
              style={{ height: 80, paddingTop: Spacing.snug }}                placeholder="Remarks..."
              placeholderTextColor={colors.text.muted}
              value={notes}
              onChangeText={setNotes}
              multiline
              textAlignVertical="top"
            />
          </FormField>
        </View>
  </ScrollView>
    </AppModal>
  );
}

export function PaymentDetailModal({ visible, payment, onClose }: { visible: boolean, payment: Payment | null, onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  if (!payment) return null;

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Payment Details"
      size="sm"
      bodyStyle={{ padding: Spacing.lg }}
      footer={[{ label: 'Close', onPress: onClose }]}
    >
            <View style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Party</Text>
              <Text style={{ ...Typography.h3, color: colors.text.primary, fontWeight: '600' }}>{payment.partyName} <Text style={{ ...Typography.bodySm, fontWeight: '400', color: colors.text.muted }}>({payment.partyType})</Text></Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.md }}>
              <View>
                <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Date</Text>
                <Text style={{ ...Typography.body, color: colors.text.primary }}>{formatDate(payment.date)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Amount</Text>
                <Text style={{ ...Typography.h3, fontWeight: '600', color: payment.type === 'receive' ? colors.success : colors.danger }}>
                  {payment.type === 'receive' ? '+ ' : '- '}₹{formatNumber(payment.amount, { minDecimals: 2 })}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.md }}>
              <View>
                <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Mode & Method</Text>
                <Text style={{ ...Typography.body, color: colors.text.primary }}>{payment.mode === 'regular' ? 'GST (Regular)' : 'Cash'} - {payment.paymentMethod}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Reference No</Text>
                <Text style={{ ...Typography.body, color: colors.text.primary }}>{payment.referenceNo || 'N/A'}</Text>
              </View>
            </View>
            <View style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Approving Authority</Text>
              <Text style={{ ...Typography.body, color: colors.text.primary }}>{payment.approvedByName || payment.createdByName || 'Not recorded (legacy payment)'}</Text>
              {payment.approvedAt ? <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>Recorded {formatDate(payment.approvedAt, 'dateTime')}</Text> : null}
            </View>
            <View style={{ marginBottom: Spacing.md }}>
        <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>Notes</Text>
        <Text style={{ ...Typography.body, color: colors.text.primary }}>{payment.notes || 'None'}</Text>
      </View>
    </AppModal>
  );
}

export function SettleGatewayModal({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; onSaved: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);

  const [selectedGateway, setSelectedGateway] = useState('clearing_razorpay');
  const [grossAmount, setGrossAmount] = useState('');
  const [feeAmount, setFeeAmount] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().substring(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const gatewayAccount = GATEWAY_CLEARING_ACCOUNTS.find(g => g._id === selectedGateway) || GATEWAY_CLEARING_ACCOUNTS[0];
  const netDeposited = Math.max(0, (Number(grossAmount) || 0) - (Number(feeAmount) || 0));

  const handleSettle = async () => {
    if (submitting) return;
    const gross = Number(grossAmount);
    const fee = feeAmount.trim() ? Number(feeAmount) : 0;
    const settlementDate = new Date(date);
    if (!Number.isFinite(gross) || gross <= 0) {
      showToast('Please enter a valid gross payout amount.', 'error');
      return;
    }
    if (!Number.isFinite(fee) || fee < 0 || fee >= gross) {
      showToast('Gateway/courier fee must be a valid amount less than the gross payout.', 'error');
      return;
    }
    if (isNaN(settlementDate.getTime())) {
      showToast('Please enter a valid settlement date.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.createPayment({
        type: 'receive',
        partyType: 'Customer',
        partyId: gatewayAccount._id,
        partyName: gatewayAccount.name,
        amount: gross - fee,
        mode: 'regular',
        paymentMethod: 'Bank Transfer',
        referenceNo: referenceNo.trim() || `SETTLE-${gatewayAccount.code}-${Date.now().toString().slice(-6)}`,
        notes: `Gateway Settlement Payout (${gatewayAccount.name}). Gross: ₹${grossAmount}, Gateway/Courier Fee Deducted: ₹${feeAmount || 0}. ${notes.trim()}`,
        date: settlementDate.toISOString(),
      });

      showToast(`Gateway payout settled. Net ₹${formatNumber(netDeposited)} deposited to Bank Account.`, 'success');
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Settlement failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Lump-Sum Gateway Settlement"
      subtitle="Reconcile bulk payouts from Razorpay or courier COD remittance"
      size="md"
      keyboardAvoiding
      bodyStyle={{ padding: Spacing.lg }}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Reconcile settlement', primary: true, onPress: handleSettle, loading: submitting, disabled: submitting },
      ]}
    >
      <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
        <Text style={{ ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.airy }}>
          Reconcile bulk payouts received from Razorpay online gateway or Courier COD remittance directly into your Bank Account.
        </Text>

        <Text style={styles.label}>Select Gateway / Clearing Account *</Text>
        <View style={{ gap: Spacing.sm, marginBottom: Spacing.airy }}>
          {GATEWAY_CLEARING_ACCOUNTS.map(g => (
            <TouchableOpacity
              key={g._id}
              style={{
                padding: Spacing.snug,
                borderRadius: Radius.md,
                borderWidth: 1,
                borderColor: selectedGateway === g._id ? colors.primary : colors.border,
                backgroundColor: selectedGateway === g._id ? colors.primary + '10' : colors.bg.primary,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
              onPress={() => setSelectedGateway(g._id)}
            >
              <Text style={{ ...Typography.bodySm, fontWeight: selectedGateway === g._id ? '700' : '500', color: selectedGateway === g._id ? colors.primary : colors.text.primary }}>
                {g.name}
              </Text>
              {selectedGateway === g._id && <Ionicons name="checkmark-circle" size={16} color={colors.primary} />}
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: Spacing.compact, marginBottom: Spacing.compact }}>
          <View style={{ flex: 1 }}>
            <FormField label="Gross Payout Amount" required>
              <TextInput
                placeholder="e.g. 50000"
                placeholderTextColor={colors.text.muted}
                value={grossAmount}
                onChangeText={setGrossAmount}
                keyboardType="numeric"
              />
            </FormField>
          </View>

          <View style={{ flex: 1 }}>
            <FormField label="Gateway / COD Fee">
              <TextInput
                placeholder="e.g. 1000"
                placeholderTextColor={colors.text.muted}
                value={feeAmount}
                onChangeText={setFeeAmount}
                keyboardType="numeric"
              />
            </FormField>
          </View>
        </View>

        <View style={{ backgroundColor: colors.success + '12', borderRadius: Radius.md, padding: Spacing.compact, marginBottom: Spacing.airy, borderWidth: 1, borderColor: colors.success + '30' }}>
          <Text style={{ ...Typography.eyebrow, color: colors.success }}>Net Bank Deposit</Text>
          <Text style={{ ...Typography.h2, fontWeight: '600', color: colors.success, marginTop: Spacing.xxs }}>
            ₹{formatNumber(netDeposited)}
          </Text>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs }}>
            (Gross ₹{formatNumber(Number(grossAmount || 0))} − Fee ₹{formatNumber(Number(feeAmount || 0))})
          </Text>
        </View>

        <View style={{ marginBottom: Spacing.compact }}>
          <FormField label="Settlement Reference / UTR No.">
            <TextInput
              placeholder="e.g. UTR123456789 or Razorpay Payout ID"
              placeholderTextColor={colors.text.muted}
              value={referenceNo}
              onChangeText={setReferenceNo}
            />
          </FormField>
        </View>

        <View style={{ marginBottom: Spacing.compact }}>
          <FormField label="Settlement Date">
            <TextInput
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.text.muted}
              value={date}
              onChangeText={setDate}
            />
          </FormField>
        </View>
      </ScrollView>
    </AppModal>
  );
}

