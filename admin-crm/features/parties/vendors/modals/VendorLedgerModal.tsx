import { formatDate, formatMoneyAuto } from '../../../../utils/format';
import { StatusPill } from '../../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { AppText as Text } from '../../../../components/AppText';
import { Money } from '../../../../components/Money';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Typography, Bold, Regular, Semibold } from '../../../../constants/theme';
import { api, Vendor } from '../../../../utils/api';
import { unwrapList } from '../../../../utils/api/core';
import { useAuth } from '../../../../utils/auth';
import { DetailRow } from '../../../../components/DetailTable';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { FIRM_DETAILS } from '../../../../constants/firm';
import { AddPaymentModal } from '../../../payments/PaymentModals';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { createStyles } from '../vendorStyles';
import { buildPrintDocument, openPrintDocument } from '../../../../utils/printTheme';
import { messageOf } from '../../../../utils/errorMessage';
import { WebDateInput } from '../../../../components/WebDateInput';
import { logger } from '../../../../utils/logger';

// One window per ledger read; the statement banner says so when it is not the whole story.
const LEDGER_PAGE_SIZE = 200;

/** One line of the vendor ledger: a bill or a payment, signed by direction. */
type LedgerRow = {
  _id: string;
  date: string;
  no: string;
  mode: string;
  status: string;
  amount: number;
  isInvoice: boolean;
  dueDate?: string;
};

type LedgerRowWithBalance = LedgerRow & { balance: number };

type VendorLedgerModalProps = { vendor: Vendor | null; visible: boolean; onClose: () => void };

// A body per party, so switching to another ledger starts from that party's own
// tracking mode rather than the one the previous party was viewed in.
export default function VendorLedgerModal(props: VendorLedgerModalProps) {
  if (!props.visible || !props.vendor) return null;
  return <VendorLedgerModalBody key={props.vendor._id} {...props} vendor={props.vendor} />;
}

const VendorLedgerModalBody = ({ vendor, visible, onClose }: VendorLedgerModalProps & { vendor: Vendor }) => {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;
  const [rows, setRows] = useState<LedgerRowWithBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [initialBalance, setInitialBalance] = useState(0);
  const [closingBalance, setClosingBalance] = useState(0);
  const [activeLedgerMode, setActiveLedgerMode] = useState<'regular' | 'cash'>(vendor.recordTracking === 'cash_ledger' ? 'cash' : 'regular');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);
  const [statementTruncated, setStatementTruncated] = useState(false);

  // The fetch lives in the effect rather than a callback the effect calls: the rows it
  // sets arrive after the await, and a refresh is a new key rather than a direct call.
  useEffect(() => {
    (async () => {
    try {
      const name = vendor.displayName || vendor.name || vendor.company || '';

      const [invoiceResult, paymentStatement] = await Promise.all([
        api.getPurchaseInvoices(name, 'all', 1, LEDGER_PAGE_SIZE),
        // The opening balance is derived by subtracting what was loaded from the party's
        // stored balance, so a first page of 50 payments would silently misstate it.
        api.getPartyPayments(vendor._id, 'Vendor')
      ]);
      const allInvoices = Array.isArray(invoiceResult) ? invoiceResult : invoiceResult.data;
      // A truncated invoice list would misstate the balance derived from it, so the banner that
      // already exists for a truncated payment list covers both.
      const invoicesTruncated = !Array.isArray(invoiceResult) && invoiceResult.total > invoiceResult.data.length;
      const allPayments = paymentStatement.items;
      setStatementTruncated(paymentStatement.truncated || invoicesTruncated);

      const filteredInvoices = unwrapList(allInvoices).filter((i) =>
        i.isFinalized && (i.supplierName || '').toLowerCase().includes(name.toLowerCase()) && i.mode === activeLedgerMode
      );
      const filteredPayments = allPayments.filter(p =>
        ((p.partyName || '').toLowerCase().includes(name.toLowerCase()) || p.partyId === vendor._id) && p.mode === activeLedgerMode
      );

      const items: LedgerRow[] = [];

      filteredInvoices.forEach(inv => {
        items.push({
          _id: inv._id,
          date: inv.date,
          no: inv.invoiceNo,
          mode: inv.mode,
          status: inv.status,
          amount: inv.amount, // Bill increases our debt to vendor
          isInvoice: true,
          dueDate: inv.dueDate
        });
      });

      filteredPayments.forEach(p => {
        items.push({
          _id: p._id,
          date: p.date,
          no: p.referenceNo || p.paymentMethod || 'Payment',
          mode: p.mode,
          status: p.type === 'make' ? 'Paid' : 'Refund',
          amount: p.type === 'make' ? -p.amount : p.amount, // Making payment decreases debt, receiving refund increases debt
          isInvoice: false
        });
      });

      // Sort by date ascending
      items.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      // Compute Total Current Balance
      const currentTotalBalance = activeLedgerMode === 'cash' ? (vendor.cashBalance || 0) : (vendor.regularBalance || 0);

      // Calculate Initial Balance
      const totalAmountChange = items.reduce((sum, item) => sum + item.amount, 0);
      const startBalance = currentTotalBalance - totalAmountChange;

      // Compute running balances
      let running = startBalance;
      const allRows = items.map(item => {
        running += item.amount;
        return { ...item, balance: running };
      });

      // Filter by date range
      let finalRows = allRows;
      let periodInitialBalance = startBalance;
      let periodClosingBalance = running;

      if (startDate) {
        const startTimestamp = new Date(startDate).getTime();
        finalRows = finalRows.filter(r => new Date(r.date).getTime() >= startTimestamp);
        const priorRows = allRows.filter(r => new Date(r.date).getTime() < startTimestamp);
        if (priorRows.length > 0) {
          periodInitialBalance = priorRows[priorRows.length - 1].balance;
        }
      }

      if (endDate) {
        const endTimestamp = new Date(endDate);
        endTimestamp.setHours(23, 59, 59, 999);
        finalRows = finalRows.filter(r => new Date(r.date).getTime() <= endTimestamp.getTime());
      }

      if (finalRows.length > 0) {
        periodClosingBalance = finalRows[finalRows.length - 1].balance;
      } else {
        periodClosingBalance = periodInitialBalance;
      }

      setRows([...finalRows].reverse());
      setInitialBalance(periodInitialBalance);
      setClosingBalance(periodClosingBalance);
    } catch (err) {
      logger.error("Error loading vendor ledger:", err);
      setRows([]);
      showToast(messageOf(err, 'Failed to load vendor ledger. Please retry.'), 'error');
    } finally {
      setLoading(false);
    }
    })();
  }, [vendor, activeLedgerMode, startDate, endDate, showToast, refreshKey]);


  if (!vendor) return null;

  const printLedger = () => {
    if (Platform.OS !== 'web') {
      showToast('Print is available on web only.', 'error');
      return;
    }

    const fmt = (n: number) => formatMoneyAuto(Math.abs(n));
    const bDC = (n: number) => n > 0 ? 'CR' : n < 0 ? 'DR' : '';

    let periodStr = 'All Time';
    if (startDate && endDate) {
      periodStr = `From ${startDate} to ${endDate}`;
    } else if (startDate) {
      periodStr = `From ${startDate}`;
    } else if (endDate) {
      periodStr = `Up to ${endDate}`;
    }

    const tableRows = rows.map(r => {
      const d = formatDate(r.date, 'day');
      const cr = r.amount > 0 ? fmt(r.amount) : '';
      const dr = r.amount < 0 ? fmt(-r.amount) : '';
      const balStr = `${bDC(r.balance)} ${fmt(r.balance)}`;

      return `
        <tr>
          <td>${d}</td>
          <td>${r.no}</td>
          <td>${r.mode === 'regular' ? 'GST' : 'Cash'}</td>
          <td style="color:${r.amount < 0 ? 'green' : 'red'}">${dr}</td>
          <td style="color:${r.amount > 0 ? 'red' : 'green'}">${cr}</td>
          <td><strong>${balStr}</strong></td>
        </tr>
      `;
    }).join('');

    const html = buildPrintDocument({
      title: `Statement - ${vendor.company || vendor.displayName || vendor.name}`,
      css: `
    body { padding: 20px; font-size: 12px; color: var(--ink-muted); }
    .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid var(--rule); padding-bottom: 10px; }
    .header h1 { font-size: 20px; margin-bottom: 5px; color: var(--ink); }
    .header p { margin-bottom: 2px; }
    .details { display: flex; justify-content: space-between; margin-bottom: 20px; }
    .details div { width: 48%; }
    h2 { font-size: 16px; margin-bottom: 10px; border-bottom: 1px solid var(--rule); padding-bottom: 5px; color: var(--ink); }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th, td { border: 1px solid var(--rule-soft); padding: 8px; text-align: left; font-variant-numeric: tabular-nums; }
    th { background-color: var(--fill); color: var(--ink); }
    td:nth-child(4), td:nth-child(5), td:nth-child(6) { text-align: right; }
    th:nth-child(4), th:nth-child(5), th:nth-child(6) { text-align: right; }
    .summary-row { background-color: var(--fill-soft); font-weight: bold; }
    @media print {
      body { width: 210mm; margin: 0 auto; padding: 0; }
      @page { size: A4; margin: 10mm; }
    }
      `,
      body: `
  <div class="header">
    <h1>${FIRM_DETAILS.name}</h1>
    <p>${FIRM_DETAILS.address}</p>
    <p>Email: ${FIRM_DETAILS.email} | Phone: ${FIRM_DETAILS.phone}</p>
    <p><strong>GSTIN: ${FIRM_DETAILS.gstin}</strong></p>
  </div>

  <h2 style="text-align:center; border:none;">Statement of account</h2>

  <div class="details">
    <div>
      <strong>To:</strong><br/>
      ${vendor.company || vendor.displayName || vendor.name}<br/>
      ${vendor.addressCity ? vendor.addressCity : ''} ${vendor.state ? ', ' + vendor.state : ''}<br/>
      ${vendor.gstin ? `GSTIN: ${vendor.gstin}` : 'UNREGISTERED'}
    </div>
    <div style="text-align:right;">
      <strong>Period:</strong><br/>
      ${periodStr}<br/><br/>
      <strong>Ledger Type:</strong><br/>
      ${activeLedgerMode === 'cash' ? 'Cash/Challan Ledger' : 'Invoice (GST) Ledger'}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 12%">Date</th>
        <th style="width: 30%">Ref no.</th>
        <th style="width: 10%">Mode</th>
        <th style="width: 16%">Debit (DR)</th>
        <th style="width: 16%">Credit (CR)</th>
        <th style="width: 16%">Balance</th>
      </tr>
    </thead>
    <tbody>
      <tr class="summary-row">
        <td colspan="3">Opening Balance</td>
        <td></td>
        <td></td>
        <td>${bDC(initialBalance)} ${fmt(initialBalance)}</td>
      </tr>
      ${tableRows}
      <tr class="summary-row" style="border-top: 2px solid var(--rule);">
        <td colspan="3">Closing Balance</td>
        <td></td>
        <td></td>
        <td>${bDC(closingBalance)} ${fmt(closingBalance)}</td>
      </tr>
    </tbody>
  </table>
      `
    });

    openPrintDocument(html);
  };

  // DR/CR helper — from our books, vendor account:
  //   positive balance = we owe vendor → CR (credit for vendor)
  //   negative balance = they owe us   → DR (debit for vendor)
  const drCrOf = (n: number) =>
    n > 0 ? { label: 'CR', color: colors.danger } :
      n < 0 ? { label: 'DR', color: colors.success } :
        { label: '', color: colors.text.muted };

  const bal = drCrOf(closingBalance);
  const startBal = drCrOf(initialBalance);

  return (
    <>
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Party ledger"
        subtitle={vendor.company || vendor.displayName || vendor.name}
        size="xl"
        footer={[
          ...(Platform.OS === 'web' ? [{ label: 'Print', onPress: printLedger }] : []),
          { label: 'Make payment', primary: true, onPress: () => setShowPaymentModal(true) },
        ]}
        toolbar={(
          <>
          {canAccessCash && (
            <View style={styles.tableHead}>
              <TouchableOpacity
                onPress={() => setActiveLedgerMode('regular')}
                style={[
                  { paddingVertical: Spacing.md, marginRight: Spacing.xl, borderBottomWidth: 2, borderBottomColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
                  activeLedgerMode === 'regular' && { borderColor: colors.primary, backgroundColor: colors.bg.secondary }
                ]}
              >
                <Ionicons name="business" size={16} color={activeLedgerMode === 'regular' ? colors.primary : colors.text.muted} />
                <Text style={[{ ...Typography.body, ...Typography.bodyStrong, color: colors.text.muted }, activeLedgerMode === 'regular' && { color: colors.primary }]}>Invoice (GST) Ledger</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setActiveLedgerMode('cash')}
                style={[
                  { paddingVertical: Spacing.md, borderBottomWidth: 2, borderBottomColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
                  activeLedgerMode === 'cash' && { borderColor: colors.warning, backgroundColor: colors.bg.secondary }
                ]}
              >
                <Ionicons name="cash" size={16} color={activeLedgerMode === 'cash' ? colors.warning : colors.text.muted} />
                <Text style={[{ ...Typography.body, ...Typography.bodyStrong, color: colors.text.muted }, activeLedgerMode === 'cash' && { color: colors.warning }]}>Cash ledger</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Date Filter */}
          <View style={styles.tableToolbar}>
            <View style={styles.flexFill}>
              <Text style={styles.fieldLabel}>From date</Text>
              <View style={styles.chipControl}>
                <Ionicons name="calendar-outline" size={14} color={colors.text.muted} />
                {Platform.OS === 'web' ? <WebDateInput
                  value={startDate}
                  onChange={setStartDate}
                  accessibilityLabel="From date"
                  style={styles.ledgerDateInput}
                /> : (
                  <TextInput style={styles.vendorRowLabel} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={startDate} onChangeText={setStartDate} />
                )}
              </View>
            </View>
            <View style={styles.flexFill}>
              <Text style={styles.fieldLabel}>To date</Text>
              <View style={styles.chipControl}>
                <Ionicons name="calendar-outline" size={14} color={colors.text.muted} />
                {Platform.OS === 'web' ? <WebDateInput
                  value={endDate}
                  onChange={setEndDate}
                  accessibilityLabel="To date"
                  style={styles.ledgerDateInput}
                /> : (
                  <TextInput style={styles.vendorRowLabel} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={endDate} onChangeText={setEndDate} />
                )}
              </View>
            </View>
          </View>

          </>
        )}
      >
            {statementTruncated ? (
              <Text style={styles.vendorLedgerLoading}>
                This party has more payments than one statement can show. Balances below cover the most recent ones only.
              </Text>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator style={styles.flexFill}>
              <View style={styles.ledgerTable}>
                {/* Column headers */}
                <View style={styles.ledgerHeaderRow}>
                  <Text style={[styles.ledgerHeaderCell, { width: 100 }]}>Date</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 160 }]}>Invoice / Ref #</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 80 }]}>Mode</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 80 }]}>Status</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 140, textAlign: 'right' }]}>Amount</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 150, textAlign: 'right' }]}>Balance</Text>
                </View>

                {/* Closing balance */}
                {rows.length > 0 && (
                  <View style={[styles.ledgerSummaryBand, { borderBottomWidth: 2, borderBottomColor: colors.border }]}>
                    <Text style={[styles.ledgerCell, { width: 100 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 160, ...Typography.bodyStrong, color: colors.text.primary }]}>Closing balance</Text>
                    <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 140 }]}></Text>
                    <Text style={[styles.ledgerCell, { ...Typography.body, width: 150, textAlign: 'right', ...Typography.bodyStrong, color: bal.color }]}>
                      {bal.label} <Money value={closingBalance} style={Semibold} />
                    </Text>
                  </View>
                )}

                {/* Invoice rows */}
                {loading ? (
                  <View style={styles.paddingWideCenterWidth670}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.vendorLedgerLoading}>Loading transactions…</Text>
                  </View>
                ) : rows.length === 0 ? (
                  <View style={styles.paddingWideCenterWidth670}>
                    <Ionicons name="receipt-outline" size={32} color={colors.text.muted} />
                    <Text style={styles.vendorLedgerLoading}>No transactions found for this vendor</Text>
                  </View>
                ) : rows.map((row) => {
                  const d = formatDate(row.date, 'dayShortYear');
                  const bDC = drCrOf(row.balance);

                  let displayStatus = row.status;
                  let isOverdue = false;
                  if (row.isInvoice && row.status === 'pending') {
                    let due = row.dueDate ? new Date(row.dueDate) : null;
                    if (!due) {
                      const termsStr = vendor.paymentTerms || 'Net 30';
                      const match = termsStr.match(/\d+/);
                      const termDays = match ? parseInt(match[0], 10) : 30;
                      due = new Date(new Date(row.date).getTime() + termDays * 24 * 60 * 60 * 1000);
                    }
                    due.setHours(0, 0, 0, 0);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    if (today.getTime() > due.getTime()) {
                      isOverdue = true;
                      const diffDays = Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
                      displayStatus = `Overdue (${diffDays}d)`;
                    }
                  }

                  return (
                    <DetailRow key={row._id} style={styles.ledgerRow}>
                      <Text style={[styles.ledgerCell, { ...Typography.caption, width: 100 }]}>{d}</Text>
                      <Text style={[styles.ledgerCell, { width: 160, ...Typography.bodyStrong }]} numberOfLines={1}>{row.no}</Text>
                      <View style={[{ width: 80, paddingRight: Spacing.sm, justifyContent: 'center' }]}>
                        <StatusPill tone={row.mode === 'regular' ? 'primary' : 'warning'} label={row.mode === 'regular' ? 'GST' : 'Cash'} />
                      </View>
                      <Text style={[styles.ledgerCell, {
                        ...Typography.caption, width: 80, ...(isOverdue ? Bold : Regular), color: row.status === 'paid' ? colors.success
                          : isOverdue ? colors.danger
                            : row.status === 'Paid' ? colors.success
                              : colors.text.muted
                      }]}>
                        {displayStatus}
                      </Text>
                      <Money
                        value={row.amount}
                        signed
                        tone={row.amount > 0 ? 'negative' : 'positive'}
                        style={[styles.ledgerCell, { width: 140, textAlign: 'right', ...Typography.bodyStrong }]}
                      />
                      <Text style={[styles.ledgerCell, { width: 150, textAlign: 'right', ...Typography.bodyStrong, color: bDC.color }]}>
                        {bDC.label} <Money value={row.balance} style={Semibold} />
                      </Text>
                    </DetailRow>
                  );
                })}

                {/* Opening balance */}
                <View style={[styles.ledgerSummaryBand, { borderTopWidth: 2, borderTopColor: colors.border }]}>
                  <Text style={[styles.ledgerCell, { ...Typography.caption, width: 100, color: colors.text.muted }]}>Opening</Text>
                  <Text style={[styles.ledgerCell, { width: 160, color: colors.text.muted }]}>Opening balance</Text>
                  <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 140 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 150, textAlign: 'right', ...Typography.bodyStrong, color: startBal.color }]}>
                    {startBal.label} <Money value={initialBalance} style={Semibold} />
                  </Text>
                </View>
              </View>
            </ScrollView>
      </AppModal>

      <AddPaymentModal
        visible={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        onSaved={() => {
          setShowPaymentModal(false);
          setRefreshKey((key) => key + 1);
        }}
        initialType="make"
        fixedPartyId={vendor._id}
        fixedPartyName={vendor.displayName || vendor.name || vendor.company}
      />
    </>
  );
};
