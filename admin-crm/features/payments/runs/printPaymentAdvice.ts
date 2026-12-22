import { formatDate, formatMoney } from '../../../utils/format';
import { escapePrintHtml } from '../../../utils/printHtmlSecurity';
import { buildPrintDocument, openPrintDocument } from '../../../utils/printTheme';
import type { PaymentRunAdvice } from '../../../utils/api';
import { roundMoney } from './paymentRunView';

const money = (value: number) => formatMoney(roundMoney(value), { symbol: '' });

/** Vendor-wise remittance advice: one block per vendor, listing the invoices it settles. */
export const printPaymentAdvice = (advice: PaymentRunAdvice) => {
  const tdsTotal = roundMoney(advice.totals.tds || 0);
  const vendorBlocks = (advice.vendors || [])
    .map((vendor, index) => {
      const lines = (vendor.lines || [])
        .map(
          (line) => `
          <tr>
            <td style="border:1px solid var(--ink);padding:6px;">${escapePrintHtml(line.invoiceNo || '—')}</td>
            <td style="border:1px solid var(--ink);padding:6px;text-align:center;">${escapePrintHtml(line.invoiceDate ? formatDate(line.invoiceDate, 'numeric') : '—')}</td>
            <td style="border:1px solid var(--ink);padding:6px;text-align:center;">${escapePrintHtml(line.dueDate ? formatDate(line.dueDate, 'numeric') : '—')}</td>
            <td style="border:1px solid var(--ink);padding:6px;text-align:center;">${escapePrintHtml(String(line.overdueDays || 0))}</td>
            <td style="border:1px solid var(--ink);padding:6px;text-align:right;">${money(line.amount)}</td>
          </tr>`,
        )
        .join('');
      const tds = roundMoney(vendor.tds || 0);
      const tdsNote = tds > 0
        ? `<div style="font-size:10px;margin:2px 0 4px;color:var(--ink-subtle);">Less TDS ${escapePrintHtml(vendor.tdsSection || '')} withheld: ${money(tds)} · Net paid: ${money(vendor.net ?? vendor.amount - tds)}</div>`
        : '';
      return `
      <div style="margin-top:10px;">
        <div style="font-weight:bold;font-size:11px;margin-bottom:4px;">
          ${index + 1}. ${escapePrintHtml(vendor.vendorName)}
          <span style="float:right;">${money(vendor.amount)}</span>
        </div>
        ${tdsNote}
        <table style="font-size:10px;width:100%;border-collapse:collapse;">
          <thead>
            <tr style="background:var(--chalk);">
              <th style="border:1px solid var(--ink);padding:6px;text-align:left;">Invoice</th>
              <th style="border:1px solid var(--ink);padding:6px;width:18%;">Invoice date</th>
              <th style="border:1px solid var(--ink);padding:6px;width:18%;">Due date</th>
              <th style="border:1px solid var(--ink);padding:6px;width:12%;">Overdue (days)</th>
              <th style="border:1px solid var(--ink);padding:6px;width:18%;text-align:right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>${lines}</tbody>
        </table>
      </div>`;
    })
    .join('');

  const html = buildPrintDocument({
    title: `Remittance advice ${advice.runNo}`,
    css: `
    .page { width: 210mm; padding: 10mm; }
    @media print { @page { size: A4 portrait; margin: 0; } .page { page-break-after: always; } }
    `,
    body: `
    <div class="page">
      <div style="text-align:center;border:2px solid var(--ink);padding:8px;margin-bottom:8px;">
        <div style="font-weight:bold;font-size:18px;">PAYMENT ADVICE</div>
        <div style="font-size:10px;color:var(--ink-subtle);">Vendor-wise remittance for payment run ${escapePrintHtml(advice.runNo)}</div>
      </div>
      <table style="margin-bottom:6px;font-size:10px;border:1px solid var(--ink);width:100%;">
        <tr>
          <td style="width:50%;padding:6px;border-right:1px solid var(--ink);">
            <strong>Run:</strong> ${escapePrintHtml(advice.runNo)}<br/>
            <strong>As on:</strong> ${escapePrintHtml(formatDate(advice.asOfDate, 'numeric'))}<br/>
            <strong>Invoices due on or before:</strong> ${escapePrintHtml(formatDate(advice.dueOnOrBefore, 'numeric'))}
          </td>
          <td style="width:50%;padding:6px;">
            <strong>Vendors:</strong> ${advice.totals.vendors}<br/>
            <strong>Invoices:</strong> ${advice.totals.invoices}<br/>
            <strong>Total (₹):</strong> ${money(advice.totals.amount)}${tdsTotal > 0 ? `<br/>
            <strong>TDS withheld (₹):</strong> ${money(tdsTotal)}<br/>
            <strong>Net paid (₹):</strong> ${money(advice.totals.net ?? advice.totals.amount - tdsTotal)}` : ''}
          </td>
        </tr>
      </table>
      ${vendorBlocks}
      <div style="margin-top:36px;display:flex;justify-content:space-between;font-size:10px;">
        <div>Prepared by: ${escapePrintHtml(advice.approvedByName || '—')}</div>
        <div>Authorised signatory</div>
      </div>
    </div>
    `,
  });

  openPrintDocument(html);
};
