import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import RawMaterialsReportTab from '../../features/reports/RawMaterialsReportTab';
import { AppText as Text } from '../../components/AppText';
import { EmptyState, StatusPill } from '../../components/WorkspacePrimitives';
import { FIRM_DETAILS } from '../../constants/firm';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions, Pressable, Platform } from 'react-native';
import { api, Invoice, ManufacturingAnalytics, RawMaterial, RawMaterialEntry } from '../../utils/api';
import { createStyles } from '../../features/reports/reportStyles';
import { formatDate, formatNumber } from '../../utils/format';
import { isIntegerQty } from '../../features/reports/isIntegerQty';
import { useAuth } from '../../utils/auth';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { money, type ReportTab } from './reportHelpers';

export function useReportsWorkspace() {
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;


  const [activeTab, setActiveTab] = useState<ReportTab>('accounting');
  const [refreshing, setRefreshing] = useState(false);

  // --- AI Analytics ---
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<any>(null);
  const aiRequestIdRef = useRef(0);

  const handleAskAi = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) return;
    const requestId = ++aiRequestIdRef.current;
    try {
      setAiLoading(true);
      const res = await api.askAiAnalytics(prompt);
      if (requestId === aiRequestIdRef.current) setAiResponse(res);
    } catch (err: any) {
      console.error('AI Analytics Error:', err);
      if (requestId === aiRequestIdRef.current) {
        setAiResponse({ answer: err.message || 'Failed to get response from AI Analytics.' });
      }
    } finally {
      if (requestId === aiRequestIdRef.current) setAiLoading(false);
    }
  };

  // --- Accounting / GST / Aging data ---
  const [saleInvs, setSaleInvs] = useState<Invoice[]>([]);
  const [purchInvs, setPurchInvs] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const gstCollected = useMemo(() => saleInvs.reduce((sum, i) => {
    if (i.mode === 'regular' || (i.mode as any) === 'pakka') return sum + (i.cgst || 0) + (i.sgst || 0) + (i.igst || 0);
    return sum;
  }, 0), [saleInvs]);
  const gstPaid = useMemo(() => purchInvs.reduce((sum, i) => {
    if (i.mode === 'regular' || (i.mode as any) === 'pakka') return sum + (i.cgst || 0) + (i.sgst || 0) + (i.igst || 0);
    return sum;
  }, 0), [purchInvs]);

  // --- Monthly report controls ---
  const [reportMonth, setReportMonth] = useState(new Date().getMonth());
  const [reportYear, setReportYear] = useState(new Date().getFullYear());
  const [reportType, setReportType] = useState<'sale' | 'purchase'>('sale');
  const [showMonthDropdown, setShowMonthDropdown] = useState(false);
  const [showYearDropdown, setShowYearDropdown] = useState(false);
  const [showReportTypeDropdown, setShowReportTypeDropdown] = useState(false);

  // --- Manufacturing Analytics data ---
  const [mfgAnalytics, setMfgAnalytics] = useState<ManufacturingAnalytics | null>(null);

  // --- Raw Materials data ---
  const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
  const [rawEntries, setRawEntries] = useState<RawMaterialEntry[]>([]);
  const [expiryAlerts, setExpiryAlerts] = useState<RawMaterialEntry[]>([]);
  const [rmSearchText, setRmSearchText] = useState('');
  const [rmViewMode, setRmViewMode] = useState<'summary' | 'batches'>('summary');

  const loadedRef = useRef<Set<string>>(new Set());
  const tabLoadRequestRef = useRef(0);
  const [dataError, setDataError] = useState('');

  const fetchTabData = useCallback(async (tab: ReportTab) => {
    const requestId = ++tabLoadRequestRef.current;
    const failures: string[] = [];
    const tasks: Promise<void>[] = [];
    const loadResource = async (
      key: string,
      loader: () => Promise<any>,
      setter: (data: any) => void,
      label: string,
    ) => {
      if (loadedRef.current.has(key)) return;
      try {
        const data = await loader();
        if (requestId !== tabLoadRequestRef.current) return;
        setter(data);
        loadedRef.current.add(key);
      } catch (error: any) {
        if (requestId === tabLoadRequestRef.current) {
          failures.push(`${label}: ${error?.message || 'Unable to load data'}`);
        }
      }
    };

    if (tab === 'accounting' || tab === 'gst' || tab === 'aging') {
      tasks.push(loadResource('customers', () => api.getCustomers(), setCustomers, 'Customers'));
      tasks.push(loadResource('saleInvs', () => api.getSaleInvoices('', 'all'), setSaleInvs, 'Sales invoices'));
      if (tab !== 'aging') {
        tasks.push(loadResource('purchInvs', () => api.getPurchaseInvoices('', 'all'), setPurchInvs, 'Purchase invoices'));
      }
    }
    if (tab === 'manufacturing') {
      tasks.push(loadResource('mfgAnalytics', () => api.getManufacturingAnalytics(), setMfgAnalytics, 'Manufacturing analytics'));
    }
    if (tab === 'rawmaterials') {
      tasks.push(loadResource('rawMaterials', () => api.getRawMaterials(), setRawMaterials, 'Raw materials'));
      tasks.push(loadResource('rawEntries', () => api.getRawMaterialEntries(), setRawEntries, 'Raw-material entries'));
      tasks.push(loadResource('expiryAlerts', () => api.getRawMaterialExpiryAlerts(), setExpiryAlerts, 'Expiry alerts'));
    }

    await Promise.all(tasks);
    if (requestId === tabLoadRequestRef.current) setDataError(failures.join('. '));
  }, []);

  useEffect(() => { fetchTabData(activeTab); }, [activeTab, fetchTabData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    loadedRef.current.clear();
    api.clearCache();
    try {
      await fetchTabData(activeTab);
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, fetchTabData]);

  // ---- Aging Calculations ----
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const agingData = { notDue: 0, days0_30: 0, days31_60: 0, days61_90: 0, days90Plus: 0, totalOverdue: 0 };

  saleInvs.forEach(inv => {
    if (inv.isFinalized && inv.status !== 'paid') {
      let due = inv.dueDate ? new Date(inv.dueDate) : null;
      if (!due) {
        const cust = customers.find(c => (c.company || c.name) === inv.customerName);
        const termsStr = cust?.paymentTerms || 'Net 30';
        const match = termsStr.match(/\d+/);
        const termDays = match ? parseInt(match[0], 10) : 30;
        due = new Date(new Date(inv.date).getTime() + termDays * 24 * 60 * 60 * 1000);
      }
      due.setHours(0, 0, 0, 0);
      const bal = inv.amount;
      if (today.getTime() <= due.getTime()) {
        agingData.notDue += bal;
      } else {
        agingData.totalOverdue += bal;
        const diffDays = Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays <= 30) agingData.days0_30 += bal;
        else if (diffDays <= 60) agingData.days31_60 += bal;
        else if (diffDays <= 90) agingData.days61_90 += bal;
        else agingData.days90Plus += bal;
      }
    }
  });

  // ---- Print Report ----
  const handlePrintReport = async () => {
    const invs = reportType === 'sale' ? saleInvs : purchInvs;
    const filtered = invs.filter(i => {
      if (!i.date) return false;
      const d = new Date(i.date);
      return d.getMonth() === reportMonth && d.getFullYear() === reportYear && (i.mode === 'regular' || (i.mode as any) === 'pakka');
    }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const hsnSet = new Set<string>();
    filtered.forEach(i => {
      if (i.hsnCode) hsnSet.add(i.hsnCode);
      if (i.items) {
        i.items.forEach(item => {
          const itemHsn = item.hsnCode || i.hsnCode || 'N/A';
          hsnSet.add(itemHsn);
        });
      }
    });
    const sortedHsns = Array.from(hsnSet).filter(Boolean).sort();
    const distinctHsnCodes = sortedHsns.join(', ') || 'N/A';

    let htmlRows = '';
    let totPcs = 0, totTaxable = 0, totCgst = 0, totSgst = 0, totIgst = 0, totRoundOff = 0, totGrand = 0;
    let totVFr = 0, totVCa = 0, totIntFr = 0;
    const totHsnMap: Record<string, number> = {};

    filtered.forEach((i, idx) => {
      let tPcs = 0;
      const hsnQtyMap: Record<string, number> = {};
      (i.items || []).forEach(item => {
        let b = 0;
        if (reportType === 'sale') {
          b = Number(item.qty || 0);
        } else {
          b = Number(item.boxes || item.qtyBoxes || item.qty || 0);
        }
        const p = Number(item.packing || 1);
        const pcs = b * p;
        const itemHsn = item.hsnCode || i.hsnCode || 'N/A';
        hsnQtyMap[itemHsn] = (hsnQtyMap[itemHsn] || 0) + pcs;
        tPcs += pcs;
      });

      const taxable = Number(i.baseAmount || i.subTotal || 0);
      const c = Number(i.cgst || 0);
      const s = Number(i.sgst || 0);
      const ig = Number(i.igst || 0);
      const r = Number(i.roundOff || 0);
      const grand = Number(i.amount || i.grandTotal || 0);

      totPcs += tPcs; totTaxable += taxable; totCgst += c; totSgst += s;
      totIgst += ig; totRoundOff += r; totGrand += grand;

      const dateStr = formatDate(i.date);
      const party = reportType === 'sale' ? i.customerName : (i.supplierName || i.vendorName);

      let extraColsHtml = '';
      if (reportType === 'purchase') {
        const vFr = Number(i.freightAmount || 0);
        const vCa = Number(i.cartageAmount || 0);
        const intFr = Number(i.internalFreightExpense || 0);
        totVFr += vFr; totVCa += vCa; totIntFr += intFr;
        extraColsHtml = `
          <td class="right">${vFr > 0 ? money(vFr) : '-'}</td>
          <td class="right">${vCa > 0 ? money(vCa) : '-'}</td>
          <td>${i.transport || '-'}</td>
          <td>${i.vehicleNo || '-'}</td>
          <td>${i.ewayBillNo || '-'}</td>
          <td class="right">${intFr > 0 ? money(intFr) : '-'}</td>
        `;
      }

      let hsnColsHtml = '';
      sortedHsns.forEach(hsn => {
        const q = hsnQtyMap[hsn] || 0;
        totHsnMap[hsn] = (totHsnMap[hsn] || 0) + q;
        hsnColsHtml += `<td class="right">${q > 0 ? q : '-'}</td>`;
      });

      htmlRows += `
        <tr>
          <td>${idx + 1}</td>
          <td>${i.invoiceNo || ''}</td>
          <td>${dateStr}</td>
          <td>${party || ''}</td>
          <td>${i.partyGstin || i.gstin || ''}</td>
          ${extraColsHtml}
          ${hsnColsHtml}
          <td class="right">${tPcs}</td>
          <td class="right">${money(taxable)}</td>
          <td class="right">${money(c)}</td>
          <td class="right">${money(s)}</td>
          <td class="right">${money(ig)}</td>
          <td class="right">${money(r)}</td>
          <td class="right">${money(grand)}</td>
        </tr>
      `;
    });

    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const monthName = MONTHS[reportMonth];
    const reportLabel = reportType === 'sale' ? 'Sale' : 'Purchase';

    let extraHeadersHtml = '';
    let extraFootersHtml = '';
    if (reportType === 'purchase') {
      extraHeadersHtml = `<th class="right">V.Freight</th><th class="right">V.Cartage</th><th>Transporter</th><th>Vehicle No</th><th>GR/E-way</th><th class="right">Int.Fr.Exp</th>`;
      extraFootersHtml = `<td class="right">${money(totVFr)}</td><td class="right">${money(totVCa)}</td><td colspan="3"></td><td class="right">${money(totIntFr)}</td>`;
    }

    const hsnHeaders = sortedHsns.map(hsn => `<th class="right">HSN ${hsn}</th>`).join('');
    const hsnFooters = sortedHsns.map(hsn => `<td class="right">${totHsnMap[hsn] || 0}</td>`).join('');
    const totalCols = 12 + sortedHsns.length + (reportType === 'purchase' ? 6 : 0);

    const html = `
      <html>
        <head>
          <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: Arial, sans-serif; font-size: 11px; margin: 0; padding: 0; }
            .header-container { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; border-bottom: 2px solid #000; padding-bottom: 10px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #000; padding: 5px; }
            th { background-color: #f4f4f4; text-align: left; }
            .right { text-align: right; }
          </style>
        </head>
        <body>
          <div class="header-container">
            <div>
              <div style="font-weight:bold; font-size:24px;">${FIRM_DETAILS.name}</div>
              <div style="font-size:11px; margin-top:2px;">${FIRM_DETAILS.address}</div>
              <div style="font-size:11px;">email: ${FIRM_DETAILS.email}</div>
              <div style="font-size:11px;">Phone: ${FIRM_DETAILS.phone}</div>
              <div style="font-size:12px; margin-top:4px;"><strong>GSTIN: ${FIRM_DETAILS.gstin}</strong></div>
            </div>
            <div style="text-align:right">
              <div style="font-weight:bold; font-size:20px;">${reportLabel} Report</div>
              <div style="font-size:12px; margin-top:4px;"><strong>Month/Year:</strong> ${monthName} ${reportYear}</div>
              <div style="font-size:12px;"><strong>HSN Codes:</strong> ${distinctHsnCodes}</div>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Sl No.</th><th>Invoice No</th><th>Date</th><th>Party Name</th><th>GSTIN</th>
                ${extraHeadersHtml}${hsnHeaders}
                <th class="right">Total Qty</th><th class="right">Taxable Val</th>
                <th class="right">CGST</th><th class="right">SGST</th><th class="right">IGST</th>
                <th class="right">Round Off</th><th class="right">Total Val</th>
              </tr>
            </thead>
            <tbody>
              ${htmlRows || `<tr><td colspan="${totalCols}" style="text-align:center">No invoices found for this month</td></tr>`}
              <tr style="font-weight:bold; background:#eee;">
                <td colspan="5">Grand total</td>
                ${extraFootersHtml}${hsnFooters}
                <td class="right">${totPcs}</td>
                <td class="right">${money(totTaxable)}</td>
                <td class="right">${money(totCgst)}</td>
                <td class="right">${money(totSgst)}</td>
                <td class="right">${money(totIgst)}</td>
                <td class="right">${money(totRoundOff)}</td>
                <td class="right">${money(totGrand)}</td>
              </tr>
            </tbody>
          </table>
        </body>
      </html>
    `;

    try {
      if (Platform.OS === 'web') {
        const w = window.open('', '', 'width=1000,height=800');
        if (w) {
          w.document.write(html);
          w.document.close();
          w.focus();
          setTimeout(() => { w.print(); w.close(); }, 250);
        } else {
          showToast(`Pop-up blocked: Allow pop-ups for this site to print or export the report.`, 'error');
        }
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      }
    } catch (e: any) {
      console.error('Failed to export report:', e);
      showToast(`Report export failed: ${e?.message || 'Unable to generate or share the report. Please retry.'}`, 'error');
    }
  };

  // ---- Print Raw Material Stock Register ----
  const handlePrintRawMaterialReport = async () => {
    const today = formatDate(new Date(), 'long');

    // Build summary rows
    let summaryRows = '';
    let totalValue = 0;
    rawMaterials.forEach((rm, idx) => {
      const stock = rm.stockLevel || 0;
      // Sum value across all active entries for this material
      const matEntries = rawEntries.filter(e => {
        const rmId = typeof e.rawMaterialId === 'object' ? (e.rawMaterialId as any)._id : e.rawMaterialId;
        return rmId === rm._id && e.qty > 0;
      });
      const value = matEntries.reduce((s, e) => s + e.qty * (e.purchaseRate || 0), 0);
      totalValue += value;
      const isLow = stock <= rm.minReorder;
      summaryRows += `
        <tr style="${isLow ? 'background:#fff3cd;' : ''}">
          <td>${idx + 1}</td>
          <td>${rm.name}</td>
          <td>${rm.sku}</td>
          <td class="right">${isIntegerQty(rm.unit, rm.category) ? formatNumber(stock, { minDecimals: 0, maxDecimals: 0 }) : formatNumber(stock, { minDecimals: 2, maxDecimals: 2 })}</td>
          <td>${rm.unit}</td>
          <td class="right">${rm.minReorder}</td>
          <td class="right">₹${formatNumber(value, { minDecimals: 2 })}</td>
          <td style="text-align:center; color:${isLow ? colors.danger : colors.success}; font-weight:700">${isLow ? ' LOW' : ' OK'}</td>
        </tr>
      `;
    });

    // Build batch register rows
    let batchRows = '';
    const sortedEntries = [...rawEntries].filter(e => e.qty > 0).sort((a, b) => {
      const nA = typeof a.rawMaterialId === 'object' ? (a.rawMaterialId as any).name : '';
      const nB = typeof b.rawMaterialId === 'object' ? (b.rawMaterialId as any).name : '';
      return nA.localeCompare(nB);
    });
    sortedEntries.forEach((e, idx) => {
      const rmName = typeof e.rawMaterialId === 'object' ? (e.rawMaterialId as any).name : 'Unknown';
      const rmUnit = typeof e.rawMaterialId === 'object' ? (e.rawMaterialId as any).unit : '';
      const expiry = e.expiryDate ? formatDate(e.expiryDate) : '-';
      const isNearExpiry = e.expiryDate && (new Date(e.expiryDate).getTime() - Date.now()) < 90 * 86400000;
      const batchValue = e.qty * (e.purchaseRate || 0);
      batchRows += `
        <tr style="${isNearExpiry ? 'background:#fff3cd;' : ''}">
          <td>${idx + 1}</td>
          <td>${rmName}</td>
          <td>${e.batchNo}</td>
          <td class="right">${e.rawMaterialId && typeof e.rawMaterialId === 'object' && isIntegerQty(e.rawMaterialId.unit, e.rawMaterialId.category) ? formatNumber(e.qty, { minDecimals: 0, maxDecimals: 0 }) : formatNumber(e.qty, { minDecimals: 2, maxDecimals: 2 })}</td>
          <td>${rmUnit}</td>
          <td class="right">₹${money(e.purchaseRate || 0)}</td>
          <td class="right">₹${formatNumber(batchValue, { minDecimals: 2 })}</td>
          <td>${e.vendorName || '-'}</td>
          <td style="${isNearExpiry ? `color:${colors.danger};font-weight:700` : ''}">${expiry}</td>
        </tr>
      `;
    });

    const html = `
      <html>
        <head>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: Arial, sans-serif; font-size: 11px; margin: 0; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            h2 { font-size: 14px; margin: 20px 0 8px; border-bottom: 2px solid #333; padding-bottom: 4px; }
            .firm-header { display: flex; justify-content: space-between; border-bottom: 2px solid #000; margin-bottom: 16px; padding-bottom: 10px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
            th, td { border: 1px solid #ccc; padding: 5px 7px; }
            th { background: #f0f0f0; font-weight: 700; text-align: left; }
            .right { text-align: right; }
            .total-row { font-weight: bold; background: #e8f4fd; }
            .note { font-size: 9px; color: #888; margin-top: 4px; }
          </style>
        </head>
        <body>
          <div class="firm-header">
            <div>
              <h1>${FIRM_DETAILS.name}</h1>
              <div>${FIRM_DETAILS.address}</div>
              <div>GSTIN: <strong>${FIRM_DETAILS.gstin}</strong></div>
            </div>
            <div style="text-align:right">
              <div style="font-size:18px;font-weight:bold">Raw Material Stock Register</div>
              <div>As on: <strong>${today}</strong></div>
              <div>Total Materials: ${rawMaterials.length}</div>
            </div>
          </div>

          <h2>1. Material-wise Stock Summary</h2>
          <table>
            <thead>
              <tr>
                <th>Sl</th><th>Material Name</th><th>SKU</th>
                <th class="right">Stock Qty</th><th>Unit</th>
                <th class="right">Min Reorder</th><th class="right">Stock Value (₹)</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${summaryRows || '<tr><td colspan="8" style="text-align:center">No raw materials defined.</td></tr>'}
              <tr class="total-row">
                <td colspan="6" style="text-align:right">Total stock value</td>
                <td class="right">₹${formatNumber(totalValue, { minDecimals: 2 })}</td>
                <td></td>
              </tr>
            </tbody>
          </table>

          <h2>2. Batch-wise Inward Register (Active Stock)</h2>
          <p class="note">* Yellow rows indicate batches expiring within 90 days</p>
          <table>
            <thead>
              <tr>
                <th>Sl</th><th>Material</th><th>Batch No.</th>
                <th class="right">Qty</th><th>Unit</th>
                <th class="right">Rate (₹)</th><th class="right">Batch Value (₹)</th>
                <th>Vendor</th><th>Expiry</th>
              </tr>
            </thead>
            <tbody>
              ${batchRows || '<tr><td colspan="9" style="text-align:center">No active stock batches.</td></tr>'}
            </tbody>
          </table>
        </body>
      </html>
    `;

    try {
      if (Platform.OS === 'web') {
        const w = window.open('', '', 'width=900,height=800');
        if (w) {
          w.document.write(html);
          w.document.close();
          w.focus();
          setTimeout(() => { w.print(); w.close(); }, 250);
        } else {
          showToast(`Pop-up blocked: Allow pop-ups for this site to print or export the report.`, 'error');
        }
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      }
    } catch (e: any) {
      console.error('Failed to export report:', e);
      showToast(`Report export failed: ${e?.message || 'Unable to generate or share the report. Please retry.'}`, 'error');
    }
  };

  const netPayable = gstCollected - gstPaid;
  const isItc = netPayable < 0;

  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const TABS: { id: ReportTab; label: string; icon: string }[] = [
    { id: 'accounting', label: 'Monthly Accounting', icon: 'document-text-outline' },
    { id: 'gst', label: 'GST & ITC', icon: 'calculator-outline' },
    { id: 'aging', label: 'Receivables Aging', icon: 'time-outline' },
    { id: 'manufacturing', label: 'Manufacturing', icon: 'analytics-outline' },
    { id: 'rawmaterials', label: 'Raw Materials', icon: 'leaf-outline' },
  ];

  const renderReportSelector = () => (
    <View style={{ width: isDesktop ? 260 : '100%', minWidth: 190 }}>
      <ResponsiveSelect
        options={[
          { label: 'Monthly Accounting Register', value: 'accounting' },
          { label: 'GST Returns (GSTR-1 & GSTR-3B)', value: 'gst' },
          { label: 'Receivables Aging', value: 'aging' },
          { label: 'Manufacturing Analytics', value: 'manufacturing' },
          { label: 'Raw Materials Stock Register', value: 'rawmaterials' }
        ]}
        value={activeTab}
        onChange={(val) => setActiveTab(val as ReportTab)}
        placeholder="Select Report Section"
        style={{ height: 38, borderColor: colors.primary }}
      />
    </View>
  );


  return {
    perm,
    colors,
    styles,
    isDesktop,
    activeTab,
    refreshing,
    saleInvs,
    purchInvs,
    gstCollected,
    gstPaid,
    reportMonth,
    setReportMonth,
    reportYear,
    setReportYear,
    reportType,
    setReportType,
    showMonthDropdown,
    setShowMonthDropdown,
    showYearDropdown,
    setShowYearDropdown,
    showReportTypeDropdown,
    setShowReportTypeDropdown,
    mfgAnalytics,
    rawMaterials,
    rawEntries,
    expiryAlerts,
    rmSearchText,
    setRmSearchText,
    rmViewMode,
    setRmViewMode,
    dataError,
    onRefresh,
    today,
    agingData,
    handlePrintReport,
    handlePrintRawMaterialReport,
    netPayable,
    isItc,
    MONTHS_SHORT,
    MONTHS_FULL,
    renderReportSelector,
  };
}
