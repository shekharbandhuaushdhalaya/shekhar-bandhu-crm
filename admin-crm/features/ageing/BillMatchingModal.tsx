import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { EmptyState } from '../../components/WorkspacePrimitives';
import { Money } from '../../components/Money';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { formatDate, formatMoney, formatMoneyAuto } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { api, Payment } from '../../utils/api';
import { createStyles } from './billMatchingStyles';

export type AgeingInvoiceRow = {
  _id: string;
  invoiceNo?: string;
  outstanding?: number;
  daysOld?: number;
};

export type AgeingCustomerRow = {
  customerName: string;
  invoices: AgeingInvoiceRow[];
};

/** Payments arrive as the full record; only these fields are read here. */
type ReceiptRow = Pick<Payment, '_id' | 'amount' | 'date'> & {
  referenceNo?: string;
  partyName?: string;
  partyType?: string;
  type?: string;
};

type BillMatchingProps = {
  customer: AgeingCustomerRow | null;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
};

// A body per customer: opening the dialog for another customer starts from their
// receipts instead of the previous customer's selections.
export function BillMatchingModal(props: BillMatchingProps) {
  if (!props.visible || !props.customer) return null;
  return <BillMatchingBody key={props.customer.customerName} {...props} customer={props.customer} />;
}

function BillMatchingBody({
  customer,
  visible,
  onClose,
  onSaved,
}: BillMatchingProps & { customer: AgeingCustomerRow }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();

  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRow | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!visible) return;
    const requestId = ++requestRef.current;
    (async () => {
      try {
        const all = await api.getPayments();
        if (requestId !== requestRef.current) return;
        const name = customer.customerName.toLowerCase();
        setReceipts((all as ReceiptRow[]).filter(payment =>
          payment.partyType === 'Customer' &&
          payment.type === 'receive' &&
          payment.partyName?.toLowerCase() === name
        ));
      } catch (err) {
        if (requestId === requestRef.current) {
          showToast((err as Error)?.message || 'Unable to fetch customer payments. Please retry.', 'error');
        }
      }
    })();
    return () => { requestRef.current += 1; };
  }, [visible, customer, showToast]);

  const autoDistribute = useCallback(() => {
    if (!selectedReceipt || !customer) return;
    let remaining = Number(selectedReceipt.amount) || 0;
    const next: Record<string, string> = {};
    const oldestFirst = [...customer.invoices].sort((a, b) => (b.daysOld || 0) - (a.daysOld || 0));
    for (const invoice of oldestFirst) {
      if (remaining <= 0) break;
      const outstanding = Math.max(0, Number(invoice.outstanding) || 0);
      const amount = Math.min(remaining, outstanding);
      next[invoice._id] = amount.toFixed(2);
      remaining -= amount;
    }
    setAmounts(next);
  }, [selectedReceipt, customer]);

  const handleSave = async () => {
    if (!selectedReceipt) {
      showToast('Please select a payment receipt first.', 'error');
      return;
    }
    if (saving) return;

    const invoiceById = new Map((customer?.invoices || []).map(invoice => [invoice._id, invoice]));
    const allocations: { invoiceId: string; amount: number }[] = [];
    for (const [invoiceId, amountText] of Object.entries(amounts)) {
      const raw = amountText.trim();
      if (!raw) continue;
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount < 0) {
        showToast('Enter a valid, non-negative amount for each invoice.', 'error');
        return;
      }
      if (amount === 0) continue;
      const invoice = invoiceById.get(invoiceId);
      if (!invoice) {
        showToast('One of the selected invoices is no longer available. Please reopen bill matching.', 'error');
        return;
      }
      const outstanding = Number(invoice.outstanding) || 0;
      if (amount > outstanding + 0.005) {
        showToast(`Allocation for ${invoice.invoiceNo || 'an invoice'} exceeds its outstanding balance (${formatMoney(outstanding)}).`, 'error');
        return;
      }
      allocations.push({ invoiceId, amount: Math.round(amount * 100) / 100 });
    }

    if (allocations.length === 0) {
      showToast('Please allocate a non-zero amount to at least one invoice.', 'error');
      return;
    }

    const totalAllocated = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
    const receiptAmount = Number(selectedReceipt.amount) || 0;
    if (!Number.isFinite(receiptAmount) || receiptAmount <= 0 || totalAllocated > receiptAmount + 0.005) {
      showToast(`Allocated total (${formatMoney(totalAllocated)}) exceeds payment receipt amount (${formatMoney(receiptAmount)}).`, 'error');
      return;
    }

    setSaving(true);
    try {
      await api.allocatePayment(selectedReceipt._id, allocations);
      onSaved();
    } catch (err) {
      showToast((err as Error)?.message || 'Unable to allocate payment. Please retry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Bill-Wise Matching"
      size="md"
      loading={saving}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save Allocation', variant: 'primary', onPress: handleSave, loading: saving },
      ]}
    >
      <View style={styles.allocationBody}>
        <Text style={styles.fieldLabel}>Customer</Text>
        <Text style={styles.customerHeading}>{customer?.customerName}</Text>

        <Text style={styles.stepHeading}>1. Select Customer Payment Receipt Record</Text>
        {receipts.length > 0 ? (
          <View style={styles.paymentList}>
            {receipts.map(receipt => (
              <TouchableOpacity
                key={receipt._id}
                style={[styles.paymentSelectCard, selectedReceipt?._id === receipt._id && { borderColor: colors.primary, backgroundColor: colors.bg.secondary }]}
                onPress={() => setSelectedReceipt(receipt)}
              >
                <View style={styles.paymentRow}>
                  <Text style={styles.strongBodySm}>Receipt No: {receipt.referenceNo || receipt._id.slice(-6).toUpperCase()}</Text>
                  <Money value={receipt.amount} compact style={styles.successAmount} />
                </View>
                <Text style={styles.paymentMeta}>Received Date: {formatDate(receipt.date)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <EmptyState compact icon="receipt-outline" title="No unallocated receipts" message="Record a payment receipt to match it against this customer's bills." />
        )}

        {selectedReceipt && (
          <>
            <View style={styles.stepHeaderRow}>
              <Text style={styles.strongBodySm}>2. Distribute Receipt Amount</Text>
              <TouchableOpacity style={styles.autoBtn} onPress={autoDistribute}>
                <Ionicons name="flash-outline" size={12} color={colors.primary} />
                <Text style={styles.primaryEyebrow}>Auto-Distribute (FIFO)</Text>
              </TouchableOpacity>
            </View>

            {customer?.invoices.map(invoice => {
              const allocated = parseFloat(amounts[invoice._id] || '0') || 0;
              return (
                <View key={invoice._id} style={styles.allocRow}>
                  <View style={styles.flexTwo}>
                    <Text style={styles.strongBodySm}>{invoice.invoiceNo}</Text>
                    <Text style={styles.mutedEyebrow}>Outstanding: {formatMoneyAuto(Math.round(Number(invoice.outstanding) || 0))}</Text>
                  </View>
                  <View style={styles.flexFill}>
                    <WorkspaceButton
                      label="Match Full"
                      onPress={() => setAmounts(prev => ({ ...prev, [invoice._id]: String(invoice.outstanding ?? 0) }))}
                      variant="secondary"
                      size="sm"
                    />
                  </View>
                  <View style={styles.flexOneHalfEnd}>
                    <Money value={allocated} style={styles.allocatedAmount} />
                  </View>
                </View>
              );
            })}
          </>
        )}
      </View>
    </AppModal>
  );
}
