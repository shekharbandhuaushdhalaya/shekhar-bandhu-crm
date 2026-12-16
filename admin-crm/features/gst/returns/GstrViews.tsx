import { EmptyState } from '../../../components/WorkspacePrimitives';
import React from 'react';
import { View } from 'react-native';
import { DataTable, Column } from '../../../components/DataTable';
import { AppText as Text } from '../../../components/AppText';
import { DetailText, useDetailTableStyles } from '../../../components/DetailTable';
import { Money } from '../../../components/Money';
import { Spacing, Radius } from '../../../constants/theme';
import { formatMoney, formatMoneyAuto } from '../../../utils/format';
import { GstB2bRow, Gstr1Summary, Gstr3bSummary } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from './gstrStyles';

export function Gstr1View({ data }: { data: Gstr1Summary }) {
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();
  const totalInvoices = data.totalInvoices || 0;
  const totalTaxable = data.totalTaxableValue || 0;
  const totalGst = data.totalGST || 0;
  const table9B_CN = data.table9B_CreditNotes || {};
  const table9B_DN = data.table9B_DebitNotes || {};

  const columns: Column<GstB2bRow>[] = [
    { key: 'invoiceNo', title: 'Invoice No', width: 140, render: inv => <View style={styles.cellWrap}><Text style={styles.tableCellStrong}>{inv.invoiceNo}</Text></View> },
    { key: 'customerName', title: 'Customer Name', flex: 2, render: inv => <View style={styles.cellWrap}><DetailText numberOfLines={1}>{inv.customerName}</DetailText></View> },
    { key: 'gstin', title: 'GSTIN', width: 140, render: inv => <View style={styles.cellWrap}><DetailText>{inv.gstin}</DetailText></View> },
    { key: 'taxable', title: 'Taxable (₹)', width: 120, render: inv => <View style={styles.cellWrap}><Money value={(inv.taxableValue || 0)} compact style={detail.cellText} /></View> },
    { key: 'cgst', title: 'CGST (₹)', width: 100, render: inv => <View style={styles.cellWrap}><Money value={(inv.cgst || 0)} compact style={detail.cellText} /></View> },
    { key: 'sgst', title: 'SGST (₹)', width: 100, render: inv => <View style={styles.cellWrap}><Money value={(inv.sgst || 0)} compact style={detail.cellText} /></View> },
    { key: 'igst', title: 'IGST (₹)', width: 100, render: inv => <View style={styles.cellWrap}><Money value={(inv.igst || 0)} compact style={detail.cellText} /></View> }
  ];

  return (
    <View>
      {/* Top Stat Summary Cards */}
      <View style={styles.statRow}>
        <View style={[styles.statCard, styles.statCardPrimary]}>
          <Text style={[styles.statLabel, styles.statLabelPrimary]}>Total finalized invoices</Text>
          <Text style={styles.statValue}>{totalInvoices}</Text>
        </View>
        <View style={[styles.statCard, styles.statCardInfo]}>
          <Text style={[styles.statLabel, styles.statLabelInfo]}>Net taxable value (after notes)</Text>
          <Money value={totalTaxable} style={styles.statValue} />
        </View>
        <View style={[styles.statCard, styles.statCardSuccess]}>
          <Text style={[styles.statLabel, styles.statLabelSuccess]}>Net outward GST</Text>
          <Money value={totalGst} style={[styles.statValue, styles.valueSuccess]} />
        </View>
      </View>

      {/* Table 9B: Credit / Debit Notes Summary Card */}
      <View style={[styles.summaryCard, styles.blockSpacer]}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionTitle}>Table 9B: Credit / Debit Notes (Registered & Unregistered)</Text>
          <View style={styles.table9bBadge}>
            <Text style={styles.table9bBadgeText}>GSTR-1 Statutory Table 9B</Text>
          </View>
        </View>
        <View style={styles.noteRow}>
          <View>
            <Text style={styles.label}>Credit Notes Issued (-)</Text>
            <Text style={[styles.value, styles.valueDanger]}>- {formatMoneyAuto((table9B_CN.baseAmount || 0))}</Text>
            <Text style={styles.noteCount}>{table9B_CN.count || 0} Credit Notes</Text>
          </View>
          <View>
            <Text style={styles.label}>Debit Notes Issued (+)</Text>
            <Text style={[styles.value, styles.valueSuccess]}>+ {formatMoneyAuto((table9B_DN.baseAmount || 0))}</Text>
            <Text style={styles.noteCount}>{table9B_DN.count || 0} Debit Notes</Text>
          </View>
          <View>
            <Text style={styles.label}>Net Tax Adjustment</Text>
            <Text style={[styles.value, styles.valuePrimary]}>
              {formatMoneyAuto(((table9B_DN.cgst + table9B_DN.sgst + table9B_DN.igst) - (table9B_CN.cgst + table9B_CN.sgst + table9B_CN.igst)))}
            </Text>
            <Text style={styles.noteCount}>Reflected in GSTR-1 & GSTR-3B</Text>
          </View>
        </View>
      </View>

      {/* B2B Table */}
      <View style={styles.blockSpacer}>
        <Text style={styles.sectionTitle}>B2B Registered Invoices ({data.b2b?.length || 0})</Text>
        <DataTable
          data={data.b2b || []}
          columns={columns}
          keyExtractor={(item, index) => item.invoiceNo || String(index)}
          minWidth={1000}
          embedded
          ListEmptyComponent={<EmptyState title="No B2B invoices" message="No registered-invoice supplies were filed for this period." />}
        />
      </View>

      {/* B2C Summary */}
      {data.b2c && (
        <View style={styles.summaryCard}>
          <Text style={styles.sectionTitle}>B2C Unregistered Sales Summary</Text>
          <View style={styles.noteRow}>
            <View>
              <Text style={styles.label}>B2C Invoices Count</Text>
              <Text style={styles.value}>{data.b2c.count || 0}</Text>
            </View>
            <View>
              <Text style={styles.label}>B2C Taxable Value</Text>
              <Money value={(data.b2c.totalTaxableValue || 0)} compact style={styles.value} />
            </View>
            <View>
              <Text style={styles.label}>B2C Total GST</Text>
              <Money value={(data.b2c.totalGST || 0)} compact style={[styles.value, styles.valueSuccess]} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

export function Gstr3bView({ data }: { data: Gstr3bSummary }) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const outward = data.outwardSupplies || {};
  const inward = data.inwardSupplies || {};
  const netPayable = data.netGSTPayable || 0;

  return (
    <View style={styles.stackLg}>
      <View style={styles.summaryCard}>
        <Text style={styles.cardTitle}>3.1 Outward Taxable Supplies (Sales & Notes)</Text>
        <InfoRow label="Net Taxable Base (Gross Sales - Credit Notes + Debit Notes)" value={formatMoneyAuto((outward.taxableValue || 0))} />
        <InfoRow label="Credit Notes Deductions (-)" value={`- ${formatMoneyAuto((outward.creditNoteDeduction || 0))} (${outward.creditNotesCount || 0} Notes)`} />
        <InfoRow label="Debit Notes Additions (+)" value={`+ ${formatMoneyAuto((outward.debitNoteAddition || 0))} (${outward.debitNotesCount || 0} Notes)`} />
        <InfoRow label="Net CGST Liability" value={formatMoneyAuto((outward.cgst || 0))} />
        <InfoRow label="Net SGST Liability" value={formatMoneyAuto((outward.sgst || 0))} />
        <InfoRow label="Net IGST Liability" value={formatMoneyAuto((outward.igst || 0))} />
        <InfoRow label="Total Net Output Tax Liability" value={formatMoneyAuto((outward.totalTax || 0))} isBold />
        <InfoRow label="Total Invoices Count" value={String(outward.invoiceCount || 0)} />
        <InfoRow label="Sales / notes missing taxable base" value={String((outward.unquantifiedInvoiceBaseAmountCount || 0) + (outward.unquantifiedCreditDebitNoteBaseAmountCount || 0))} />
      </View>

      <View style={[styles.summaryCard, { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl }]}>
      <View style={styles.noticeBox}>
        <Text style={styles.noticeTitle}>Purchase GST shown here is recorded invoice tax only. It is not a determination of eligible ITC. Supplier filing status, invoice matching, blocked-credit rules and statutory conditions must be checked separately before any return is prepared or filed.</Text>
      </View>
        <Text style={styles.cardTitle}>4. Recorded Purchase GST (Eligibility Not Verified)</Text>
        <InfoRow label="Total Inward Taxable Value" value={formatMoneyAuto((inward.taxableValue || 0))} />
        <InfoRow label="Recorded Purchase CGST" value={formatMoneyAuto((inward.itcCGST || 0))} />
        <InfoRow label="Recorded Purchase SGST" value={formatMoneyAuto((inward.itcSGST || 0))} />
        <InfoRow label="Recorded Purchase IGST" value={formatMoneyAuto((inward.itcIGST || 0))} />
        <InfoRow label="Total Recorded Purchase GST" value={formatMoneyAuto((inward.totalITC || 0))} isBold />
        <InfoRow label="Purchases / notes missing taxable base" value={String((inward.unquantifiedInvoiceBaseAmountCount || 0) + (inward.unquantifiedCreditDebitNoteBaseAmountCount || 0))} />
      </View>

      <View style={[styles.netBox, netPayable >= 0 ? styles.netBoxPositive : styles.netBoxNegative]}>
        <InfoRow label="Indicative Difference (Outward Tax - Recorded Purchase GST)" value={formatMoney(netPayable, { maxDecimals: 3 })} isBold />
      </View>
    </View>
  );
}

function InfoRow({ label, value, isBold }: { label: string; value: string; isBold?: boolean }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={isBold ? styles.infoValueBold : styles.infoValue}>{value}</Text>
    </View>
  );
}
