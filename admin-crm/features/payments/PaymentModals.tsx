import React, { useEffect, useState } from 'react';
import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { SearchableSelect } from '../../components/SearchableSelect';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Radius, Spacing } from '../../constants/theme';
import { View, ScrollView, Platform } from 'react-native';
import { api, Customer, Payment } from '../../utils/api';
import { formatDate, formatMoneyAuto, formatMoneyCompact } from '../../utils/format';
import { useAuth } from '../../utils/auth';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from './paymentStyles';
import { unwrapList } from '../../utils/api/core';
import { messageOf } from '../../utils/errorMessage';
import { useLatestRef } from '../../utils/useLatestRef';
import { WebDateInput } from '../../components/WebDateInput';
import { logger } from '../../utils/logger';

/** The picker draws from customers, vendors and these fixed clearing accounts; it reads only
 *  these fields, so the three sources meet on this shape. */
type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Cheque' | 'UPI';

type PaymentParty = Pick<Customer, '_id' | 'name'> & {
  company?: string;
  /** Clearing accounts carry no ledger balance, so both are read as `?? 0`. */
  regularBalance?: number;
  cashBalance?: number;
};

const PARTY_PAGE_SIZE = 50;

const GATEWAY_CLEARING_ACCOUNTS = [
  { _id: 'clearing_razorpay', name: 'Razorpay Online Gateway Clearing Account', code: 'RAZORPAY', type: 'online_gateway' },
  { _id: 'clearing_cod_courier', name: 'Courier COD Clearing Account (Delhivery/Shiprocket)', code: 'COD_COURIER', type: 'cod_courier' },
  { _id: 'clearing_cash_box', name: 'Store Counter Cash Box Clearing Account', code: 'CASH_BOX', type: 'counter_cash' },
];

type AddPaymentProps = { visible: boolean, onClose: () => void, onSaved: () => void, initialType: 'receive' | 'make', fixedPartyId?: string, fixedPartyName?: string };

// The key is what the dialog opens for, so a caller re-render does not reset a
// half-typed receipt while a different party or direction starts clean.
export function AddPaymentModal(props: AddPaymentProps) {
  if (!props.visible) return null;
  return <AddPaymentBody key={`${props.initialType}:${props.fixedPartyId ?? ''}`} {...props} />;
}

function AddPaymentBody({ visible, onClose, onSaved, initialType, fixedPartyId, fixedPartyName }: AddPaymentProps) {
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

  const [type] = useState<'receive' | 'make'>(initialType);
  const [partyType] = useState<'Customer' | 'Vendor' | 'Clearing'>(initialType === 'receive' ? 'Customer' : 'Vendor');
  const [parties, setParties] = useState<PaymentParty[]>([]);
  const [partyId, setPartyId] = useState(fixedPartyId || '');
  const [partyName, setPartyName] = useState(fixedPartyName || '');
  const partyNameRef = useLatestRef(partyName);
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalDateString());
  const [mode, setMode] = useState<'regular' | 'cash'>('regular');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const methods: PaymentMethod[] = ['Cash', 'Bank Transfer', 'Cheque', 'UPI'];

  // The picker shows eight rows. Loading every customer and vendor to fill it put the whole
  // party master on the wire for a list nobody reads past, so the server is asked for a page and
  // the typed name travels with the request instead of filtering a copy of the master here.
  const [partySearch, setPartySearch] = useState('');
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setPartySearch(partyName.trim()), 250);
    return () => clearTimeout(timer);
  }, [visible, partyName]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const loadParties = async () => {
      try {
        let res: PaymentParty[] = [];
        if (partyType === 'Customer') {
          res = unwrapList(await api.getCustomers(partySearch, 'all', 1, PARTY_PAGE_SIZE));
        } else if (partyType === 'Vendor') {
          res = unwrapList(await api.getVendors(partySearch, 1, PARTY_PAGE_SIZE));
        } else {
          res = GATEWAY_CLEARING_ACCOUNTS;
        }
        if (cancelled) return;

        // A fixed party is known by id, not by name: if the page did not bring it back, read
        // that one record rather than widening the page.
        if (fixedPartyId && !res.some(p => p._id === fixedPartyId)) {
          try {
            const party = await api.requestJson<PaymentParty>(`/${partyType === 'Customer' ? 'customers' : 'vendors'}/${encodeURIComponent(fixedPartyId)}`);
            if (party) res = [party, ...res];
          } catch {
            // The page still works without the pinned row; the user can type the name.
          }
        }
        if (cancelled) return;
        setParties(res);

        if (fixedPartyId && !partyNameRef.current) {
          const found = res.find(p => p._id === fixedPartyId);
          if (found) setPartyName(found.company || found.name);
        }
      } catch (err) {
        logger.error(err);
      }
    };
    loadParties();
    return () => { cancelled = true; };
  }, [visible, partyType, fixedPartyId, partyNameRef, partySearch]);

  const filteredParties = partyName
    ? parties.filter(p => (p.company || p.name).toLowerCase().includes(partyName.toLowerCase()))
    : parties;

  const handleSelectParty = (p: PaymentParty) => {
    setPartyId(p._id);
    setPartyName(p.company || p.name);
    setShowPartyDropdown(false);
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
      title={type === 'receive' ? 'Receive payment' : 'Make payment'}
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
        <View style={styles.fieldShell}>
          <SearchableSelect
            options={filteredParties.slice(0, 8).map(p => ({
              value: p._id,
              label: p.company || p.name,
              sublabel: `GST balance: ${formatMoneyCompact(p.regularBalance || 0)}${canAccessCash ? ` · Cash balance: ${formatMoneyCompact(p.cashBalance || 0)}` : ''}`,
            }))}
            query={partyName}
            onQueryChange={txt => {
              setPartyName(txt);
              const exact = parties.find(p => (p.company || p.name).toLowerCase() === txt.trim().toLowerCase());
              setPartyId(exact ? exact._id : '');
              setShowPartyDropdown(true);
            }}
            onSelect={option => {
              const chosen = parties.find(p => p._id === option.value);
              if (chosen) handleSelectParty(chosen);
            }}
            open={showPartyDropdown}
            onToggleOpen={setShowPartyDropdown}
            placeholder={`Search ${type === 'receive' ? 'customer' : 'vendor'}`}
            accessibilityLabel={`Search ${type === 'receive' ? 'customer' : 'vendor'} by name`}
            disabled={!!fixedPartyId}
            maxHeight={220}
          />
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
              <Text style={styles.fillBalanceText}>Fill due</Text>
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
            {Platform.OS === 'web' ? <WebDateInput
              value={date}
              onChange={setDate}
              accessibilityLabel="Payment date"
              style={styles.dateInput}
            /> : (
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
            <Text style={styles.label}>Payment method</Text>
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
          <FormField label="Reference No. (cheque / UTR)">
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
      title="Payment details"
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
                <Text style={styles.detailLabel}>Reference no</Text>
                <Text style={styles.detailValue}>{payment.referenceNo || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.fieldBlock}>
              <Text style={styles.detailLabel}>Approving authority</Text>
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
      title="Lump-Sum gateway settlement"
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
            <FormField label="Gross payout amount" required>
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
            <FormField label="Gateway / COD fee">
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
          <Text style={styles.netDepositLabel}>Net bank deposit</Text>
          <Money value={netDeposited} compact style={styles.netDepositValue} />
          <Text style={styles.netDepositMeta}>
            (Gross <Money value={Number(grossAmount || 0)} compact /> − Fee <Money value={Number(feeAmount || 0)} compact />)
          </Text>
        </View>

        <View style={styles.fieldBlockTight}>
          <FormField label="Settlement reference / UTR No.">
            <TextInput
              placeholder="e.g. UTR123456789 or Razorpay Payout ID"
              placeholderTextColor={colors.text.muted}
              value={referenceNo}
              onChangeText={setReferenceNo}
            />
          </FormField>
        </View>

        <View style={styles.fieldBlockTight}>
          <FormField label="Settlement date">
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

