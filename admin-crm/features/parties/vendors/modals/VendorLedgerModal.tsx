import { formatDate, formatMoneyAuto } from '../../../../utils/format';
import { StatusPill } from '../../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { AppText as Text } from '../../../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Vendor } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { FIRM_DETAILS } from '../../../../constants/firm';
import { AddPaymentModal } from '../../../payments/PaymentModals';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { createStyles } from '../vendorStyles';

export default function VendorLedgerModal({
  vendor, visible, onClose
}: { vendor: Vendor | null; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [initialBalance, setInitialBalance] = useState(0);
  const [closingBalance, setClosingBalance] = useState(0);
  const [activeLedgerMode, setActiveLedgerMode] = useState<'regular' | 'cash'>('regular');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  useEffect(() => {
    if (visible && vendor) {
      setActiveLedgerMode((vendor as any).recordTracking === 'cash_ledger' ? 'cash' : 'regular');
    }
  }, [visible, vendor]);

  const load = useCallback(async () => {
    if (!vendor) return;
    setLoading(true);
    try {
      const name = vendor.displayName || vendor.name || vendor.company || '';

      const [allInvoices, allPayments] = await Promise.all([
        api.getPurchaseInvoices(name),
        api.getPayments(vendor._id, 'all', 'Vendor')
      ]);

      const filteredInvoices = allInvoices.filter((i: any) =>
        i.isFinalized && (i.supplierName || '').toLowerCase().includes(name.toLowerCase()) && i.mode === activeLedgerMode
      );
      const filteredPayments = allPayments.filter(p =>
        ((p.partyName || '').toLowerCase().includes(name.toLowerCase()) || p.partyId === vendor._id) && p.mode === activeLedgerMode
      );

      type Row = { _id: string; date: string; no: string; mode: string; status: string; amount: number; isInvoice: boolean; dueDate?: string };
      const items: Row[] = [];

      filteredInvoices.forEach((inv: any) => {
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
    } catch (err: any) {
      console.error("Error loading vendor ledger:", err);
      setRows([]);
      showToast(err.message || 'Failed to load vendor ledger. Please retry.', 'error');
    } finally {
      setLoading(false);
    }
  }, [vendor, activeLedgerMode, startDate, endDate]);

  useEffect(() => {
    if (visible && vendor) load();
  }, [visible, vendor, load]);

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

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Statement - ${vendor.company || vendor.displayName || vendor.name}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; color: #333; }
    .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #ccc; padding-bottom: 10px; }
    .header h1 { font-size: 20px; margin-bottom: 5px; color: #000; }
    .header p { margin-bottom: 2px; }
    .details { display: flex; justify-content: space-between; margin-bottom: 20px; }
    .details div { width: 48%; }
    h2 { font-size: 16px; margin-bottom: 10px; border-bottom: 1px solid #ccc; padding-bottom: 5px; color: #000; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
    th { background-color: #f4f4f4; color: #000; }
    td:nth-child(4), td:nth-child(5), td:nth-child(6) { text-align: right; }
    th:nth-child(4), th:nth-child(5), th:nth-child(6) { text-align: right; }
    .summary-row { background-color: #f9f9f9; font-weight: bold; }
    @media print {
      body { width: 210mm; margin: 0 auto; padding: 0; }
      @page { size: A4; margin: 10mm; }
    }
  </style>
</head>
<body>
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
        <th style="width: 30%">Ref No.</th>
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
      <tr class="summary-row" style="border-top: 2px solid #ccc;">
        <td colspan="3">Closing Balance</td>
        <td></td>
        <td></td>
        <td>${bDC(closingBalance)} ${fmt(closingBalance)}</td>
      </tr>
    </tbody>
  </table>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 250);
    }
  </script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=800,height=900');
    if (win) {
      win.document.write(html);
      win.document.close();
    }
  };

  // DR/CR helper — from our books, vendor account:
  //   positive balance = we owe vendor → CR (credit for vendor)
  //   negative balance = they owe us   → DR (debit for vendor)
  const drCrOf = (n: number) =>
    n > 0 ? { label: 'CR', color: colors.danger } :
      n < 0 ? { label: 'DR', color: colors.success } :
        { label: '', color: colors.text.muted };

  const fmt = (n: number) => formatMoneyAuto(Math.abs(n));
  const bal = drCrOf(closingBalance);
  const startBal = drCrOf(initialBalance);

  return (
    <>
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Party Ledger"
        subtitle={vendor.company || vendor.displayName || vendor.name}
        size="xl"
        bodyStyle={{ padding: 0 }}
        footer={[
          ...(Platform.OS === 'web' ? [{ label: 'Print', onPress: printLedger }] : []),
          { label: 'Make payment', primary: true, onPress: () => setShowPaymentModal(true) },
        ]}
        toolbar={(
          <>
          {canAccessCash && (
            <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.lg }}>
              <TouchableOpacity
                onPress={() => setActiveLedgerMode('regular')}
                style={[
                  { paddingVertical: Spacing.compact, marginRight: Spacing.loose, borderBottomWidth: 2, borderBottomColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: Spacing.tight },
                  activeLedgerMode === 'regular' && { borderColor: colors.primary, backgroundColor: colors.primary + '0a' }
                ]}
              >
                <Ionicons name="business" size={16} color={activeLedgerMode === 'regular' ? colors.primary : colors.text.muted} />
                <Text style={[{ ...Typography.bodySm, fontWeight: '600', color: colors.text.muted }, activeLedgerMode === 'regular' && { color: colors.primary }]}>Invoice (GST) Ledger</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setActiveLedgerMode('cash')}
                style={[
                  { paddingVertical: Spacing.compact, borderBottomWidth: 2, borderBottomColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: Spacing.tight },
                  activeLedgerMode === 'cash' && { borderColor: colors.warning, backgroundColor: colors.warning + '0a' }
                ]}
              >
                <Ionicons name="cash" size={16} color={activeLedgerMode === 'cash' ? colors.warning : colors.text.muted} />
                <Text style={[{ ...Typography.bodySm, fontWeight: '600', color: colors.text.muted }, activeLedgerMode === 'cash' && { color: colors.warning }]}>Cash Ledger</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Date Filter */}
          <View style={{ flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.snug, gap: Spacing.snug, backgroundColor: colors.bg.primary, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs }}>From Date</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug }}>
                <Ionicons name="calendar-outline" size={14} color={colors.text.muted} />
                {Platform.OS === 'web' ? React.createElement('input', {
                  type: 'date',
                  value: startDate,
                  onChange: (e: any) => setStartDate(e.target.value),
                  style: { ...Typography.bodySm, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
                }) : (
                  <TextInput style={{ ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm }} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={startDate} onChangeText={setStartDate} />
                )}
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs }}>To Date</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug }}>
                <Ionicons name="calendar-outline" size={14} color={colors.text.muted} />
                {Platform.OS === 'web' ? React.createElement('input', {
                  type: 'date',
                  value: endDate,
                  onChange: (e: any) => setEndDate(e.target.value),
                  style: { ...Typography.bodySm, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
                }) : (
                  <TextInput style={{ ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm }} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={endDate} onChangeText={setEndDate} />
                )}
              </View>
            </View>
          </View>

          </>
        )}
      >
            <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
              <View style={styles.ledgerTable}>
                {/* Column headers */}
                <View style={styles.ledgerHeaderRow}>
                  <Text style={[styles.ledgerHeaderCell, { width: 100 }]}>Date</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 160 }]}>Invoice / Ref #</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 80 }]}>Mode</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 80 }]}>Status</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 120, textAlign: 'right' }]}>Amount</Text>
                  <Text style={[styles.ledgerHeaderCell, { width: 130, textAlign: 'right' }]}>Balance</Text>
                </View>

                {/* Closing balance */}
                {rows.length > 0 && (
                  <View style={[styles.ledgerRow, { backgroundColor: colors.bg.secondary, borderBottomWidth: 2, borderBottomColor: colors.border }]}>
                    <Text style={[styles.ledgerCell, { width: 100 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 160, fontWeight: '600', color: colors.text.primary }]}>Closing Balance</Text>
                    <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                    <Text style={[styles.ledgerCell, { width: 120 }]}></Text>
                    <Text style={[styles.ledgerCell, { ...Typography.body, width: 130, textAlign: 'right', fontWeight: '600', color: bal.color }]}>
                      {bal.label} {fmt(closingBalance)}
                    </Text>
                  </View>
                )}

                {/* Invoice rows */}
                {loading ? (
                  <View style={{ padding: Spacing.wide, alignItems: 'center', width: 670 }}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }}>Loading transactions…</Text>
                  </View>
                ) : rows.length === 0 ? (
                  <View style={{ padding: Spacing.wide, alignItems: 'center', width: 670 }}>
                    <Ionicons name="receipt-outline" size={32} color={colors.text.muted} />
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }}>No transactions found for this vendor</Text>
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
                    <View key={row._id} style={styles.ledgerRow}>
                      <Text style={[styles.ledgerCell, { ...Typography.caption, width: 100 }]}>{d}</Text>
                      <Text style={[styles.ledgerCell, { width: 160, fontWeight: '600' }]} numberOfLines={1}>{row.no}</Text>
                      <View style={[{ width: 80, paddingRight: Spacing.sm, justifyContent: 'center' }]}>
                        <StatusPill tone={row.mode === 'regular' ? 'primary' : 'warning'} label={row.mode === 'regular' ? 'GST' : 'Cash'} />
                      </View>
                      <Text style={[styles.ledgerCell, {
                        ...Typography.caption, width: 80, fontWeight: isOverdue ? 'bold' : 'normal', color: row.status === 'paid' ? colors.success
                          : isOverdue ? colors.danger
                            : row.status === 'Paid' ? colors.success
                              : colors.text.muted
                      }]}>
                        {displayStatus}
                      </Text>
                      <Text style={[styles.ledgerCell, { width: 120, textAlign: 'right', fontWeight: '600', color: row.amount > 0 ? colors.danger : colors.success }]}>
                        {row.amount > 0 ? '+' : ''}{fmt(row.amount)}
                      </Text>
                      <Text style={[styles.ledgerCell, { width: 130, textAlign: 'right', fontWeight: '600', color: bDC.color }]}>
                        {bDC.label} {fmt(row.balance)}
                      </Text>
                    </View>
                  );
                })}

                {/* Opening balance */}
                <View style={[styles.ledgerRow, { backgroundColor: colors.bg.secondary, borderTopWidth: 2, borderTopColor: colors.border }]}>
                  <Text style={[styles.ledgerCell, { ...Typography.caption, width: 100, color: colors.text.muted }]}>Opening</Text>
                  <Text style={[styles.ledgerCell, { width: 160, color: colors.text.muted }]}>Opening Balance</Text>
                  <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 80 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 120 }]}></Text>
                  <Text style={[styles.ledgerCell, { width: 130, textAlign: 'right', fontWeight: '600', color: startBal.color }]}>
                    {startBal.label} {fmt(initialBalance)}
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
          load();
        }}
        initialType="make"
        fixedPartyId={vendor._id}
        fixedPartyName={vendor.displayName || vendor.name || vendor.company}
      />
    </>
  );
}
