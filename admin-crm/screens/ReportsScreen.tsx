import { formatDate, formatNumber } from '../utils/format';
import { EmptyState, MetricTile, StatusPill } from '../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions, Pressable, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Spacing, Radius, LightColors, Typography, Shadows, Layout } from '../constants/theme';
import { api, Invoice, ManufacturingAnalytics, RawMaterial, RawMaterialEntry } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { FIRM_DETAILS } from '../constants/firm';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import GstReturnsPage from '../app/gst-returns';
import UnauthorizedScreen from '../components/UnauthorizedScreen';
import { ResponsiveSelect } from '../components/ResponsiveSelect';
import { useToast } from '../utils/ToastContext';
import { createStyles } from '../app/reports/reportStyles';
import RawMaterialsReportTab from '../app/reports/RawMaterialsReportTab';
import { isIntegerQty } from '../app/reports/isIntegerQty';

type ReportTab = 'accounting' | 'gst' | 'aging' | 'manufacturing' | 'rawmaterials';

export default function ReportsScreen() {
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
          <td class="right">${vFr > 0 ? vFr.toFixed(2) : '-'}</td>
          <td class="right">${vCa > 0 ? vCa.toFixed(2) : '-'}</td>
          <td>${i.transport || '-'}</td>
          <td>${i.vehicleNo || '-'}</td>
          <td>${i.ewayBillNo || '-'}</td>
          <td class="right">${intFr > 0 ? intFr.toFixed(2) : '-'}</td>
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
          <td class="right">${taxable.toFixed(2)}</td>
          <td class="right">${c.toFixed(2)}</td>
          <td class="right">${s.toFixed(2)}</td>
          <td class="right">${ig.toFixed(2)}</td>
          <td class="right">${r.toFixed(2)}</td>
          <td class="right">${grand.toFixed(2)}</td>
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
      extraFootersHtml = `<td class="right">${totVFr.toFixed(2)}</td><td class="right">${totVCa.toFixed(2)}</td><td colspan="3"></td><td class="right">${totIntFr.toFixed(2)}</td>`;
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
                <td class="right">${totTaxable.toFixed(2)}</td>
                <td class="right">${totCgst.toFixed(2)}</td>
                <td class="right">${totSgst.toFixed(2)}</td>
                <td class="right">${totIgst.toFixed(2)}</td>
                <td class="right">${totRoundOff.toFixed(2)}</td>
                <td class="right">${totGrand.toFixed(2)}</td>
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
          <td class="right">${isIntegerQty(rm.unit, rm.category) ? stock.toFixed(0) : stock.toFixed(2)}</td>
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
          <td class="right">${e.rawMaterialId && typeof e.rawMaterialId === 'object' && isIntegerQty(e.rawMaterialId.unit, e.rawMaterialId.category) ? e.qty.toFixed(0) : e.qty.toFixed(2)}</td>
          <td>${rmUnit}</td>
          <td class="right">₹${(e.purchaseRate || 0).toFixed(2)}</td>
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

  if (perm.permissions && !perm.can('report:view')) {
    return (
      <UnauthorizedScreen
        title="Reports & Analytics Chamber Locked"
        description="Your account role does not hold the required Veda credentials for viewing financial statements, GST filings & operational reports."
        requiredPermission="report:view"
      />
    );
  }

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

  return (
    <View style={styles.screen}>

      {/* Content Area */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {dataError ? (
          <View style={{ padding: 12, borderRadius: Radius.sm, backgroundColor: colors.danger + '12', marginBottom: 12 }}>
            <Text style={{ color: colors.danger }}>{dataError}</Text>
            <TouchableOpacity onPress={onRefresh} style={{ marginTop: Spacing.sm }}>
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Retry loading report data</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {/* ==================== TAB 1: Monthly Accounting ==================== */}
        {activeTab === 'accounting' && (
          <View>
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: 12 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="document-text" size={20} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>Monthly Accounting Report</Text>
                    <Text style={styles.sectionCardSubtitle}>Generate printable GST-compliant Sale / Purchase register PDF</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>

              <View style={[styles.divider]} />

              {/* Controls */}
              <View style={{ zIndex: 4000 }}>
                {(showReportTypeDropdown || showMonthDropdown || showYearDropdown) && (
                  <Pressable
                    style={[StyleSheet.absoluteFill, { zIndex: 2500, ...(Platform.OS === 'web' ? { position: 'fixed' as any } : {}) }]}
                    onPress={() => { setShowReportTypeDropdown(false); setShowMonthDropdown(false); setShowYearDropdown(false); }}
                  />
                )}

                <View style={[styles.controlsRow, { zIndex: 3000 }]}>
                  {/* Report Type */}
                  <View style={{ position: 'relative', zIndex: showReportTypeDropdown ? 2000 : 1 }}>
                    <TouchableOpacity
                      style={[styles.dropdownTrigger, { width: 160 }]}
                      onPress={() => { setShowReportTypeDropdown(!showReportTypeDropdown); setShowMonthDropdown(false); setShowYearDropdown(false); }}
                    >
                      <Text style={styles.dropdownTriggerText}>{reportType === 'sale' ? 'Sale Report' : 'Purchase Report'}</Text>
                      <Ionicons name={showReportTypeDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>
                    {showReportTypeDropdown && (
                      <View style={[styles.dropdownPanel, { width: 160 }]}>
                        {['sale', 'purchase'].map(type => (
                          <TouchableOpacity
                            key={type}
                            style={[styles.dropdownItem, reportType === type && styles.dropdownItemActive]}
                            onPress={() => { setReportType(type as 'sale' | 'purchase'); setShowReportTypeDropdown(false); }}
                          >
                            <Text style={[styles.dropdownItemText, reportType === type && { fontWeight: '600', color: colors.primary }]}>
                              {type === 'sale' ? 'Sale Report' : 'Purchase Report'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>

                  {/* Month */}
                  <View style={{ position: 'relative', zIndex: showMonthDropdown ? 2000 : 1 }}>
                    <TouchableOpacity
                      style={[styles.dropdownTrigger, { width: 130 }]}
                      onPress={() => { setShowMonthDropdown(!showMonthDropdown); setShowYearDropdown(false); setShowReportTypeDropdown(false); }}
                    >
                      <Text style={styles.dropdownTriggerText}>{MONTHS_FULL[reportMonth]}</Text>
                      <Ionicons name={showMonthDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>
                    {showMonthDropdown && (
                      <View style={[styles.dropdownPanel, { width: 130 }]}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 250 }}>
                          {MONTHS_FULL.map((m, idx) => (
                            <TouchableOpacity
                              key={m}
                              style={[styles.dropdownItem, reportMonth === idx && styles.dropdownItemActive]}
                              onPress={() => { setReportMonth(idx); setShowMonthDropdown(false); }}
                            >
                              <Text style={[styles.dropdownItemText, reportMonth === idx && { fontWeight: '600', color: colors.primary }]}>{m}</Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Year */}
                  <View style={{ position: 'relative', zIndex: showYearDropdown ? 2000 : 1 }}>
                    <TouchableOpacity
                      style={[styles.dropdownTrigger, { width: 90 }]}
                      onPress={() => { setShowYearDropdown(!showYearDropdown); setShowMonthDropdown(false); setShowReportTypeDropdown(false); }}
                    >
                      <Text style={styles.dropdownTriggerText}>{reportYear}</Text>
                      <Ionicons name={showYearDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>
                    {showYearDropdown && (
                      <View style={[styles.dropdownPanel, { width: 90 }]}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                          {[2023, 2024, 2025, 2026, 2027, 2028].map(y => (
                            <TouchableOpacity
                              key={y}
                              style={[styles.dropdownItem, reportYear === y && styles.dropdownItemActive]}
                              onPress={() => { setReportYear(y); setShowYearDropdown(false); }}
                            >
                              <Text style={[styles.dropdownItemText, reportYear === y && { fontWeight: '600', color: colors.primary }]}>{y}</Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Generate Button */}
                  <TouchableOpacity style={styles.generateBtn} onPress={handlePrintReport}>
                    <Ionicons name="print" size={16} color={colors.onPrimary} />
                    <Text style={styles.generateBtnText}>Generate & Print PDF</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Preview stats for selected month */}
              {(() => {
                const invs = reportType === 'sale' ? saleInvs : purchInvs;
                const filtered = invs.filter(i => {
                  if (!i.date) return false;
                  const d = new Date(i.date);
                  return d.getMonth() === reportMonth && d.getFullYear() === reportYear && (i.mode === 'regular' || (i.mode as any) === 'pakka');
                });
                const total = filtered.reduce((s, i) => s + (i.amount || 0), 0);
                const totalTax = filtered.reduce((s, i) => s + (i.cgst || 0) + (i.sgst || 0) + (i.igst || 0), 0);
                return (
                  <View style={[styles.previewGrid, { marginTop: 20 }]}>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>Invoices Found</Text>
                      <Text style={[styles.previewCellValue, { color: colors.primary }]}>{filtered.length}</Text>
                    </View>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>Total Value</Text>
                      <Text style={[styles.previewCellValue, { color: colors.text.primary }]}>₹{formatNumber(total)}</Text>
                    </View>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>GST in Period</Text>
                      <Text style={[styles.previewCellValue, { color: colors.warning }]}>₹{formatNumber(totalTax)}</Text>
                    </View>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>Report Period</Text>
                      <Text style={[styles.previewCellValue, { ...Typography.body, color: colors.text.secondary }]}>{MONTHS_SHORT[reportMonth]} {reportYear}</Text>
                    </View>
                  </View>
                );
              })()}
            </View>
          </View>
        )}

        {/* ==================== TAB 2: GST & ITC ==================== */}
        {activeTab === 'gst' && (
          <View>
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: 12 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="calculator" size={20} color={colors.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>GST Tax Administration & ITC</Text>
                    <Text style={styles.sectionCardSubtitle}>Consolidated GST collected vs. paid, and net tax liability</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>
              <View style={styles.divider} />

              <View style={[styles.gstGrid, { flexDirection: isDesktop ? 'row' : 'column' }]}>
                <View style={[styles.gstGridItem, isDesktop && { borderRightWidth: 1, borderRightColor: colors.border }]}>
                  <Text style={styles.gstLabel}>GST Collected (Outward)</Text>
                  <Text style={[styles.gstValue, { color: colors.primary }]}>₹{formatNumber(gstCollected)}</Text>
                  <Text style={styles.gstSubtext}>From sale invoices (CGST + SGST / IGST)</Text>
                </View>
                <View style={[styles.gstGridItem, isDesktop && { borderRightWidth: 1, borderRightColor: colors.border }]}>
                  <Text style={styles.gstLabel}>GST Paid / ITC (Inward)</Text>
                  <Text style={[styles.gstValue, { color: colors.success }]}>₹{formatNumber(gstPaid)}</Text>
                  <Text style={styles.gstSubtext}>From purchase invoices / input credit</Text>
                </View>
                <View style={styles.gstGridItem}>
                  {isItc ? (
                    <View style={[styles.itcBanner, { backgroundColor: colors.success + '15', borderColor: colors.success }]}>
                      <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                      <View>
                        <Text style={[styles.itcBannerTitle, { color: colors.success }]}>Accumulated ITC</Text>
                        <Text style={styles.itcBannerValue}>₹{formatNumber(Math.abs(netPayable))}</Text>
                        <Text style={styles.itcBannerDesc}>Excess credits to offset liability.</Text>
                      </View>
                    </View>
                  ) : (
                    <View style={[styles.itcBanner, { backgroundColor: colors.warning + '15', borderColor: colors.warning }]}>
                      <Ionicons name="alert-circle" size={22} color={colors.warning} />
                      <View>
                        <Text style={[styles.itcBannerTitle, { color: colors.warning }]}>Net GST Payable</Text>
                        <Text style={styles.itcBannerValue}>₹{formatNumber(netPayable)}</Text>
                        <Text style={styles.itcBannerDesc}>Tax exceeds inward credits.</Text>
                      </View>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {/* Embedded Official GSTR-1 & GSTR-3B Return Generator */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.iconBadge}>
                  <Ionicons name="document-attach" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>Monthly Statutory GST Returns (GSTR-1 & GSTR-3B)</Text>
                  <Text style={styles.sectionCardSubtitle}>Official filing reports with Table 9B Credit/Debit Notes</Text>
                </View>
              </View>
              <View style={styles.divider} />

              <GstReturnsPage />
            </View>
          </View>
        )}

        {/* ==================== TAB 3: Receivables Aging ==================== */}
        {activeTab === 'aging' && (
          <View>
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: 12 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="time" size={20} color={colors.warning} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>Receivables Aging Report</Text>
                    <Text style={styles.sectionCardSubtitle}>Outstanding unpaid invoice balances by overdue period</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>
              <View style={styles.divider} />

              <View style={styles.agingGrid}>
                {[
                  { label: 'NOT YET DUE', value: agingData.notDue, color: colors.success },
                  { label: '1–30 DAYS', value: agingData.days0_30, color: colors.warning },
                  { label: '31–60 DAYS', value: agingData.days31_60, color: colors.warning },
                  { label: '61–90 DAYS', value: agingData.days61_90, color: colors.danger },
                  { label: '> 90 DAYS', value: agingData.days90Plus, color: colors.danger },
                ].map(item => (
                  <View key={item.label} style={[styles.agingCard, { borderTopColor: item.color, borderTopWidth: 3 }]}>
                    <Text style={[styles.agingCardLabel, { color: item.color }]}>{item.label}</Text>
                    <Text style={[styles.agingCardValue, { color: item.color }]}>
                      ₹{formatNumber(item.value)}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={[styles.overdueAlert, { borderColor: colors.danger, backgroundColor: colors.danger + '10' }]}>
                <Ionicons name="alert-circle" size={20} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.overdueAlertTitle, { color: colors.danger }]}>Total Overdue Receivables</Text>
                  <Text style={[styles.overdueAlertValue, { color: colors.danger }]}>₹{formatNumber(agingData.totalOverdue)}</Text>
                  <Text style={styles.overdueAlertDesc}>Total outstanding cash flow tied up in overdue invoices.</Text>
                </View>
              </View>
            </View>

            {/* Overdue Invoice Detail */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <Text style={styles.sectionCardTitle}>Overdue Invoice Breakdown</Text>
              <View style={styles.divider} />
              {saleInvs.filter(inv => {
                if (!inv.isFinalized || inv.status === 'paid') return false;
                let due = inv.dueDate ? new Date(inv.dueDate) : new Date(new Date(inv.date).getTime() + 30 * 86400000);
                due.setHours(0, 0, 0, 0);
                return today.getTime() > due.getTime();
              }).sort((a, b) => {
                const dA = a.dueDate ? new Date(a.dueDate) : new Date(new Date(a.date).getTime() + 30 * 86400000);
                const dB = b.dueDate ? new Date(b.dueDate) : new Date(new Date(b.date).getTime() + 30 * 86400000);
                return dA.getTime() - dB.getTime();
              }).slice(0, 15).map((inv, i) => {
                let due = inv.dueDate ? new Date(inv.dueDate) : new Date(new Date(inv.date).getTime() + 30 * 86400000);
                due.setHours(0, 0, 0, 0);
                const diffDays = Math.floor((today.getTime() - due.getTime()) / 86400000);
                const isHighRisk = diffDays > 60;
                return (
                  <View key={inv._id || i} style={[styles.overdueRow, i < 14 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.overdueRowParty} numberOfLines={1}>{inv.customerName || '—'}</Text>
                      <Text style={styles.overdueRowInvNo}>{inv.invoiceNo} · Due: {formatDate(due)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.overdueRowAmt, { color: isHighRisk ? colors.danger : colors.warning }]}>
                        ₹{formatNumber((inv.amount || 0))}
                      </Text>
                      <Text style={[styles.overdueRowDays, { color: isHighRisk ? colors.danger : colors.warning }]}>
                        {diffDays}d overdue
                      </Text>
                    </View>
                  </View>
                );
              })}
              {saleInvs.filter(inv => {
                if (!inv.isFinalized || inv.status === 'paid') return false;
                let due = inv.dueDate ? new Date(inv.dueDate) : new Date(new Date(inv.date).getTime() + 30 * 86400000);
                due.setHours(0, 0, 0, 0);
                return today.getTime() > due.getTime();
              }).length === 0 && (
                  <View style={{ alignItems: 'center', padding: 24 }}>
                    <Ionicons name="checkmark-circle-outline" size={32} color={colors.success} />
                    <Text style={{ color: colors.text.muted, marginTop: Spacing.sm }}>No overdue invoices. Great work!</Text>
                  </View>
                )}
            </View>
          </View>
        )}

        {/* ==================== TAB 4: Manufacturing ==================== */}
        {activeTab === 'manufacturing' && (
          <View>
            {/* Asset Valuation */}
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: 12 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="analytics" size={20} color={colors.purple || colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>Manufacturing Asset Valuation</Text>
                    <Text style={styles.sectionCardSubtitle}>Live raw material & finished goods inventory value</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>
              <View style={styles.divider} />

              <View style={[styles.mfgValGrid, { flexDirection: isDesktop ? 'row' : 'column' }]}>
                <View style={[styles.mfgValCard, { borderColor: colors.success }]}>
                  <View style={styles.mfgValIcon}>
                    <Ionicons name="leaf-outline" size={22} color={colors.success} />
                  </View>
                  <Text style={styles.mfgValLabel}>Raw Stock Valuation</Text>
                  <Text style={[styles.mfgValValue, { color: colors.success }]}>
                    {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber((mfgAnalytics?.netRawMaterialValue || 0), { minDecimals: 2 })}`}
                  </Text>
                  <Text style={styles.mfgValSub}>Active ingredient batches × purchase rate</Text>
                </View>
                <View style={[styles.mfgValCard, { borderColor: colors.primary }]}>
                  <View style={styles.mfgValIcon}>
                    <Ionicons name="cube-outline" size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.mfgValLabel}>Finished Goods Value</Text>
                  <Text style={[styles.mfgValValue, { color: colors.primary }]}>
                    {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber((mfgAnalytics?.netFinishedGoodsValue || 0), { minDecimals: 2 })}`}
                  </Text>
                  <Text style={styles.mfgValSub}>Inventory boxes × product MRP</Text>
                </View>
                <View style={[styles.mfgValCard, { borderColor: colors.warning, backgroundColor: colors.primary + '03' }]}>
                  <View style={styles.mfgValIcon}>
                    <Ionicons name="wallet-outline" size={22} color={colors.warning} />
                  </View>
                  <Text style={styles.mfgValLabel}>Total Facility Assets</Text>
                  <Text style={[styles.mfgValValue, { color: colors.warning }]}>
                    {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber(((mfgAnalytics?.netRawMaterialValue || 0) + (mfgAnalytics?.netFinishedGoodsValue || 0)), { minDecimals: 2 })}`}
                  </Text>
                  <Text style={styles.mfgValSub}>Raw stock + finished goods combined</Text>
                </View>
              </View>
            </View>

            {/* Yield Performance */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.iconBadge}>
                  <Ionicons name="bar-chart" size={20} color={colors.success} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>Yield Performance & Efficiency</Text>
                  <Text style={styles.sectionCardSubtitle}>Last 10 completed production batch efficiency (actual vs. planned)</Text>
                </View>
              </View>
              <View style={styles.divider} />

              {mfgAnalytics?.yieldPerformance && mfgAnalytics.yieldPerformance.length > 0 ? (
                <View style={{ gap: 20 }}>
                  {mfgAnalytics.yieldPerformance.map((item: any, idx: number) => {
                    const isLow = item.efficiency < 95;
                    const barColor = isLow ? colors.warning : colors.success;
                    return (
                      <View key={idx}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6, alignItems: 'center' }}>
                          <View style={{ flex: 1, marginRight: Spacing.sm }}>
                            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                              Batch {item.batchNo} · {item.productName}
                            </Text>
                            <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 2 }}>
                              Yielded {item.actualYieldQty} / {item.plannedQty} planned units
                            </Text>
                          </View>
                          <StatusPill  label={<>{item.efficiency}%</>} textStyle={{ ...Typography.bodySm, fontWeight: '600', color: barColor }} />
                        </View>
                        <View style={{ height: 8, backgroundColor: colors.border, borderRadius: Radius.xs, overflow: 'hidden' }}>
                          <View style={{ height: '100%', width: `${Math.min(100, item.efficiency)}%`, backgroundColor: barColor, borderRadius: Radius.xs }} />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={{ alignItems: 'center', padding: 32 }}>
                  <Ionicons name="bar-chart-outline" size={36} color={colors.text.secondary} />
                  <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }}>No completed yield batches to analyze yet.</Text>
                </View>
              )}
            </View>

            {/* Production Timeline Summary */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.iconBadge}>
                  <Ionicons name="calendar" size={20} color={colors.info || colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>Production Run Timeline</Text>
                  <Text style={styles.sectionCardSubtitle}>Recent 20 production runs and their status</Text>
                </View>
              </View>
              <View style={styles.divider} />

              {mfgAnalytics?.timeline && mfgAnalytics.timeline.length > 0 ? (
                <View style={{ gap: 12 }}>
                  {mfgAnalytics.timeline.map((run: any, idx: number) => {
                    const statusColors: Record<string, string> = {
                      in_progress: colors.primary,
                      qc_hold: colors.warning,
                      completed: colors.success,
                      cancelled: colors.danger,
                    };
                    const statusColor = statusColors[run.status] || colors.text.muted;
                    const start = formatDate(run.startDate, 'shortDay');
                    const end = run.endDate ? formatDate(run.endDate, 'shortDay') : 'Ongoing';
                    return (
                      <View key={run.id || idx} style={[styles.timelineRow, { borderLeftColor: statusColor }]}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                              {run.batchNo}
                            </Text>
                            <StatusPill  label={<>{run.status.toUpperCase()}</>} textStyle={{ ...Typography.eyebrow, color: statusColor }} />
                          </View>
                          <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: 2 }}>{run.productName}</Text>
                          <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>{start} → {end}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{run.actualYieldQty || run.plannedQty} units</Text>
                          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Planned: {run.plannedQty}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={{ alignItems: 'center', padding: 32 }}>
                  <Ionicons name="calendar-outline" size={36} color={colors.text.secondary} />
                  <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }}>No production timeline data found.</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {activeTab === 'rawmaterials' && (
          <RawMaterialsReportTab
            rawMaterials={rawMaterials}
            rawEntries={rawEntries}
            expiryAlerts={expiryAlerts}
            rmSearchText={rmSearchText}
            setRmSearchText={setRmSearchText}
            rmViewMode={rmViewMode}
            setRmViewMode={setRmViewMode}
            handlePrintRawMaterialReport={handlePrintRawMaterialReport}
            renderReportSelector={renderReportSelector}
          />
        )}

        <View style={{ height: 40 }} />

      </ScrollView>
    </View>
  );
}
