import React, { useEffect, useState } from 'react';
import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Radius, Spacing, Typography } from '../../constants/theme';
import { View, ScrollView, Platform } from 'react-native';
import { api, Customer, Payment } from '../../utils/api';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { useAuth } from '../../utils/auth';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from './paymentStyles';
import { unwrapList } from '../../utils/api/core';
import { messageOf } from '../../utils/errorMessage';
import { useLatestRef } from '../../utils/useLatestRef';

/** The picker draws from customers, vendors and these fixed clearing accounts; it reads only
 *  these fields, so the three sources meet on this shape. */
type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Cheque' | 'UPI';

type PaymentParty = Pick<Customer, '_id' | 'name'> & {
  company?: string;
  /** Clearing accounts carry no ledger balance, so both are read as `?? 0`. */
  regularBalance?: number;
  cashBalance?: number;
};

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
  const [partyType, setPartyType] = useState<'Customer' | 'Vendor' | 'Clearing'>(initialType === 'receive' ? 'Customer' : 'Vendor');
  const [parties, setParties] = useState<PaymentParty[]>([]);
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  // Seeded once when the modal opens; a caller re-render must not reset the form.
  const fixedPartyIdRef = useLatestRef(fixedPartyId);
  const fixedPartyNameRef = useLatestRef(fixedPartyName);
  const partyNameRef = useLatestRef(partyName);
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);
  const [, setDropdownLayout] = useState<{ x: number; y: number; width: number } | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalDateString());
  const [mode, setMode] = useState<'regular' | 'cash'>('regular');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const methods: PaymentMethod[] = ['Cash', 'Bank Transfer', 'Cheque', 'UPI'];

  useEffect(() => {
    if (visible) {
      setType(initialType);
      setPartyType(initialType === 'receive' ? 'Customer' : 'Vendor');
      setPartyId(fixedPartyIdRef.current || '');
      setPartyName(fixedPartyNameRef.current || '');
      setShowPartyDropdown(false);
      setAmount('');
      setDate(getLocalDateString());
      setMode('regular');
      setMethod('Cash');
      setReferenceNo('');
      setNotes('');
    }
  }, [visible, initialType, fixedPartyIdRef, fixedPartyNameRef]);

  useEffect(() => {
    if (visible) {
      const loadParties = async () => {
        try {
          let res: PaymentParty[] = [];
          if (partyType === 'Customer') {
            res = unwrapList(await api.getCustomers());
          } else if (partyType === 'Vendor') {
            res = unwrapList(await api.getVendors());
          } else {
            res = GATEWAY_CLEARING_ACCOUNTS;
          }
          setParties(res);

          // Auto-populate partyName if fixedPartyId was passed without name
          if (fixedPartyId && !partyNameRef.current) {
            const found = res.find(p => p._id === fixedPartyId);
            if (found) setPartyName(found.company || found.name);
          }
        } catch (err) {
          console.error(err);
        }
      };
      loadParties();
    }
  }, [visible, partyType, fixedPartyId, partyNameRef]);

  const filteredParties = partyName
    ? parties.filter(p => (p.company || p.name).toLowerCase().includes(partyName.toLowerCase()))
    : parties;

  const handleSelectParty = (p: PaymentParty) => {
    setPartyId(p._id);
    setPartyName(p.company || p.name);
    setShowPartyDropdown(false);
    setDropdownLayout(null);
  };

  const handleSave = async () => {
    if ((partyType !== 'Clearing' && !partyId) || !amount || isNaN(Number(amount)) || Number(amount) <= 0) {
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
        partyType,
        partyId: partyType === 'Clearing' ? '' : partyId,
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
    } catch (err) {
      showToast(messageOf(err, 'Unable to save payment.'), 'error');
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
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save payment', primary: true, onPress: handleSave, disabled: !(partyId && amount) },
      ]}
    >
      {/* Party Selection — outside ScrollView so dropdown can render below without being clipped by ScrollView */}
      <View style={styles.sheetHeader}>
        <Text style={styles.label}>{partyType} *</Text>
        {/* Inner wrapper is the positioning anchor — dropdown left:0/right:0 matches input width */}
        <View style={styles.fieldShell}>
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
                      GST Bal: <Money value={p.regularBalance || 0} compact />
                      {canAccessCash ? <> | Cash Bal: <Money value={p.cashBalance || 0} compact /></> : null}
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
          <View style={styles.balancePreview}>
            <View>
              <Text style={styles.balanceLabel}>Current due balance</Text>
              <Text style={styles.balanceValue}>
                GST: <Money value={parties.find(p => p._id === partyId)?.regularBalance || 0} compact />
                {canAccessCash ? <> | Cash: <Money value={parties.find(p => p._id === partyId)?.cashBalance || 0} compact /></> : null}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.fillBalanceButton}
              onPress={() => {
                const selParty = parties.find(p => p._id === partyId);
                if (selParty) {
                  const bal = mode === 'cash' ? (selParty.cashBalance || 0) : (selParty.regularBalance || 0);
                  if (bal > 0) setAmount(bal.toString());
                }
              }}
            >
              <Text style={styles.fillBalanceText}>Fill Due</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Amount */}
        <View style={styles.fieldBlock}>
          <Text style={styles.label}>Amount *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0 }]}>
            <Text style={styles.currencyPrefix}>₹</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={colors.text.muted}
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
            />
          </View>
        </View>

        {/* Date */}
        <View style={styles.fieldBlock}>
          <Text style={styles.label}>Date *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md }]}>
            <Ionicons name="calendar-outline" size={16} color={colors.text.muted} />
            {Platform.OS === 'web' ? React.createElement('input', {
              type: 'date',
              value: date,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDate(e.target.value),
              style: { ...Typography.body, flex: 1, height: '100%', border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
            }) : (
              <TextInput
                style={styles.amountInput}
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
            <View style={styles.fill}>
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
          
          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Payment Method</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.methodStrip}>
              {methods.map(m => (
                <TouchableOpacity
                  key={m}
                  style={[
                    styles.toggleBtn, 
                    { marginRight: Spacing.sm, paddingHorizontal: Spacing.lg, borderRadius: Radius.pill },
                    method === m && { backgroundColor: colors.primary, borderColor: colors.primary }
                  ]}
                  onPress={() => setMethod(m)}
                >
                  <Text style={[styles.toggleText, method === m && { color: colors.onPrimary }]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

        {/* Reference */}
        <View style={styles.referenceField}>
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
        <View style={styles.notesField}>
          <FormField label="Notes">
            <TextInput
              style={styles.notesInput}                placeholder="Remarks..."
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
  const styles = useStyles(createStyles);

  if (!payment) return null;

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Payment Details"
      size="sm"
      bodyPadding="normal"
      footer={[{ label: 'Close', onPress: onClose }]}
    >
            <View style={styles.fieldBlock}>
              <Text style={styles.detailLabel}>Party</Text>
              <Text style={styles.detailParty}>{payment.partyName} <Text style={styles.detailPartyType}>({payment.partyType})</Text></Text>
            </View>
            <View style={styles.detailRow}>
              <View>
                <Text style={styles.detailLabel}>Date</Text>
                <Text style={styles.detailValue}>{formatDate(payment.date)}</Text>
              </View>
              <View style={styles.alignEnd}>
                <Text style={styles.detailLabel}>Amount</Text>
                <Money
                  value={payment.type === 'receive' ? payment.amount : -payment.amount}
                  signed
                  style={[styles.sheetAmount, payment.type === 'receive' ? styles.sheetAmountIn : styles.sheetAmountOut]}
                />
              </View>
            </View>
            <View style={styles.detailRow}>
              <View>
                <Text style={styles.detailLabel}>Mode & Method</Text>
                <Text style={styles.detailValue}>{payment.mode === 'regular' ? 'GST (Regular)' : 'Cash'} - {payment.paymentMethod}</Text>
              </View>
              <View style={styles.alignEnd}>
                <Text style={styles.detailLabel}>Reference No</Text>
                <Text style={styles.detailValue}>{payment.referenceNo || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.fieldBlock}>
              <Text style={styles.detailLabel}>Approving Authority</Text>
              <Text style={styles.detailValue}>{payment.approvedByName || payment.createdByName || 'Not recorded (legacy payment)'}</Text>
              {payment.approvedAt ? <Text style={styles.detailMeta}>Recorded {formatDate(payment.approvedAt, 'dateTime')}</Text> : null}
            </View>
            <View style={styles.fieldBlock}>
        <Text style={styles.detailLabel}>Notes</Text>
        <Text style={styles.detailValue}>{payment.notes || 'None'}</Text>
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
  const [notes] = useState('');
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
        partyType: 'Clearing',
        partyId: '',
        partyName: gatewayAccount.name,
        amount: gross - fee,
        mode: 'regular',
        paymentMethod: 'Bank Transfer',
        referenceNo: referenceNo.trim() || `SETTLE-${gatewayAccount.code}-${Date.now().toString().slice(-6)}`,
        notes: `Gateway Settlement Payout (${gatewayAccount.name}). Gross: ${formatMoneyAuto(Number(grossAmount))}, Gateway/Courier Fee Deducted: ${formatMoneyAuto(Number(feeAmount || 0))}. ${notes.trim()}`,
        date: settlementDate.toISOString(),
      });

      showToast(`Gateway payout settled. Net ${formatMoneyAuto(netDeposited)} deposited to Bank Account.`, 'success');
      onSaved();
      onClose();
    } catch (err) {
      showToast(messageOf(err, 'Settlement failed.'), 'error');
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
      bodyPadding="normal"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Reconcile settlement', primary: true, onPress: handleSettle, loading: submitting, disabled: submitting },
      ]}
    >
      <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
        <Text style={styles.settleIntro}>
          Reconcile bulk payouts received from Razorpay online gateway or Courier COD remittance directly into your Bank Account.
        </Text>

        <Text style={styles.label}>Select Gateway / Clearing Account *</Text>
        <View style={styles.accountList}>
          {GATEWAY_CLEARING_ACCOUNTS.map(g => (
            <TouchableOpacity
              key={g._id}
              style={[styles.gatewayOption, selectedGateway === g._id && styles.gatewayOptionSelected]}
              onPress={() => setSelectedGateway(g._id)}
            >
              <Text style={[styles.gatewayLabel, selectedGateway === g._id && styles.gatewayLabelSelected]}>
                {g.name}
              </Text>
              {selectedGateway === g._id && <Ionicons name="checkmark-circle" size={16} color={colors.primary} />}
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.amountPair}>
          <View style={styles.flexFill}>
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

          <View style={styles.flexFill}>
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

        <View style={styles.netDepositCard}>
          <Text style={styles.netDepositLabel}>Net Bank Deposit</Text>
          <Money value={netDeposited} compact style={styles.netDepositValue} />
          <Text style={styles.netDepositMeta}>
            (Gross <Money value={Number(grossAmount || 0)} compact /> − Fee <Money value={Number(feeAmount || 0)} compact />)
          </Text>
        </View>

        <View style={styles.fieldBlockTight}>
          <FormField label="Settlement Reference / UTR No.">
            <TextInput
              placeholder="e.g. UTR123456789 or Razorpay Payout ID"
              placeholderTextColor={colors.text.muted}
              value={referenceNo}
              onChangeText={setReferenceNo}
            />
          </FormField>
        </View>

        <View style={styles.fieldBlockTight}>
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

