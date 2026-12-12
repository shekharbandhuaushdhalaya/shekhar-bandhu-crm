import { formatDate, formatMoney, formatNumber } from '../../utils/format';
import { Platform } from 'react-native';
import { Quotation } from '../../utils/api';
import { getStateStrWithCode } from '../../utils/gst';
import { LOGO_SRC } from '../../utils/logo';
import { FIRM_DETAILS } from '../../constants/firm';
import { withPrintContentSecurityPolicy } from '../../utils/printHtmlSecurity';

// Printed tables carry no currency symbol, so money keeps the screen's grouping without the mark.
const money = (value: number) => formatMoney(value, { symbol: '' });
const percent = (value: number) => formatNumber(value, { minDecimals: 2, maxDecimals: 2 }) + '%';

export const printQuotation = (invoice: Quotation, notify?: (message: string) => void, printWindow?: Window | null) => {
  if (Platform.OS !== 'web') {
    notify?.('Print is available on web only.');
    return;
  }

  const isPakka = invoice.mode === 'pakka';
  let totalBoxes = 0;
  let totalGoodsQty = 0;
  const hsnSummary: Record<string, { taxable: number, cgst: number, sgst: number, igst: number, totalTax: number }> = {};

  const numItems = invoice.items?.length || 0;
  const fillerHeight = Math.max(0, 200 - (numItems * 18));

  let totalTaxable = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;
  let grandTotal = 0;

  const itemRows = (invoice.items || [])
    .map((it, i) => {
      const rate = it.rate || 0;
      const packing = it.packing || 1;
      const qty = it.qty || 0;

      const totalPcs = qty * packing;
      totalBoxes += qty;
      totalGoodsQty += totalPcs;
      const taxable = totalPcs * rate;
      totalTaxable += taxable;

      let cRate = 0, cAmt = 0;
      let sRate = 0, sAmt = 0;
      let iRate = 0, iAmt = 0;

      if (isPakka) {
        const gstRate = it.gstRate || invoice.gstRate || FIRM_DETAILS.defaultGstRate;
        if (invoice.igst && invoice.igst > 0) {
          iRate = gstRate;
          iAmt = taxable * (iRate / 100);
          totalIGST += iAmt;
        } else {
          cRate = gstRate / 2;
          sRate = gstRate / 2;
          cAmt = taxable * (cRate / 100);
          sAmt = taxable * (sRate / 100);
          totalCGST += cAmt;
          totalSGST += sAmt;
        }
      }

      const rowTotal = taxable + cAmt + sAmt + iAmt;
      grandTotal += rowTotal;

      const hsn = it.hsnCode || 'N/A';
      if (!hsnSummary[hsn]) {
        hsnSummary[hsn] = { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 };
      }
      hsnSummary[hsn].taxable += taxable;
      hsnSummary[hsn].cgst += cAmt;
      hsnSummary[hsn].sgst += sAmt;
      hsnSummary[hsn].igst += iAmt;
      hsnSummary[hsn].totalTax += (cAmt + sAmt + iAmt);

      return `
        <tr>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:center;">${i + 1}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:left;">${(it.name || '').replace(/\s+[0-9]+(?:\.[0-9]+)?[gG]$/, '')}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:center;">${it.hsnCode || ''}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;font-size:9px;">${it.mrp && it.mrp > 0 ? formatMoney(Number(it.mrp)) : '—'}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:center;">${it.discountPercent && it.discountPercent > 0 ? it.discountPercent + '%' : '—'}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${packing}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${qty}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${money(rate)}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${money(taxable)}</td>
          
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${cRate > 0 ? percent(cRate) : ''}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${cAmt > 0 ? money(cAmt) : ''}</td>
          
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${sRate > 0 ? percent(sRate) : ''}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${sAmt > 0 ? money(sAmt) : ''}</td>
          
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${iRate > 0 ? percent(iRate) : ''}</td>
          <td style="border-right: 1px solid #000; padding:1px 2px; text-align:right;">${iAmt > 0 ? money(iAmt) : ''}</td>
          
          <td style="padding:1px 2px; text-align:right;">${money(rowTotal)}</td>
        </tr>`;
    })
    .join('');

  const dateStr = formatDate(invoice.date, 'numeric').replace(/\//g, '-');
  const docLabel = isPakka ? 'PROFORMA INVOICE / QUOTATION' : 'PROFORMA INVOICE / QUOTATION';
  const finalGrandTotal = grandTotal + (invoice.roundOff || 0);

  const makeCopy = (copyLabel: string) => `
    <div class="copy-page">
      <div class="invoice-container">
      <div style="border: 1px solid #000; border-bottom: none; padding: 10px;">
        <div style="display:flex; justify-content:space-between; align-items: center;">
          <div style="display:flex; align-items: center; gap: 15px;">
            <img src="${LOGO_SRC}" style="height: 45px; width: auto; object-fit: contain;" />
            <div style="text-align:left;">
              <div style="font-weight:bold; font-size:20px; letter-spacing:1px;">${FIRM_DETAILS.name}</div>
              <div style="font-size:10px; margin-top:2px;">${FIRM_DETAILS.address}</div>
              <div style="font-size:10px;">email: ${FIRM_DETAILS.email}</div>
              <div style="font-size:10px;">Phone : ${FIRM_DETAILS.phone}</div>
              <div style="font-size:11px; margin-top: 2px;"><strong>GSTIN : ${FIRM_DETAILS.gstin}</strong></div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:bold; font-size:18px;">${docLabel}</div>
            <div style="font-style:italic; font-size:12px; margin-top: 4px;">${copyLabel} Copy</div>
          </div>
        </div>
      </div>
      <table style="width:100%; border: 1px solid #000; border-collapse: collapse; font-size:10px;">
        <tr>
          <td style="width:50%; border-right: 1px solid #000; border-bottom: 1px solid #000; padding:5px; vertical-align:top;">
            <strong>Billed to :</strong><br/>
            <strong style="font-size:14px;">${invoice.customerName}</strong><br/>
            ${invoice.partyAddress ? invoice.partyAddress.replace(/\n/g, '<br/>') : ''}<br/>
            ${invoice.gstin ? `<strong>GSTIN:</strong> ${invoice.gstin}<br/>` : ''}
            <strong>State:</strong> ${getStateStrWithCode(invoice.stateOfSupply)}
          </td>
          <td style="width:50%; padding:5px; vertical-align:top;" rowspan="2">
            <div style="display:flex; justify-content:space-between; height: 100%;">
              <div style="flex:1;">
                <table style="width:100%; font-size:10px;">
                  <tr><td style="width:40%;">Quotation No.</td><td>: <strong>${invoice.quotationNo || ''}</strong></td></tr>
                  <tr><td>Date</td><td>: <strong>${dateStr}</strong></td></tr>
                  <tr><td>Place of Supply</td><td>: <strong>${getStateStrWithCode(invoice.stateOfSupply)}</strong></td></tr>
                </table>
              </div>
            </div>
          </td>
        </tr>
        <tr>
          <td style="width:50%; border-right: 1px solid #000; padding:5px; vertical-align:top;">
            <strong>Shipped to :</strong><br/>
            <strong style="font-size:14px;">${invoice.customerName}</strong><br/>
            ${invoice.shippingAddress ? invoice.shippingAddress.replace(/\n/g, '<br/>') : (invoice.partyAddress || '')}<br/>
            <strong>State:</strong> ${getStateStrWithCode(invoice.stateOfSupply)}
          </td>
        </tr>
      </table>

      <table style="width:100%; border: 1px solid #000; border-top: none; border-bottom: none; border-collapse: collapse; font-size:10px; text-align:center;">
        <thead>
          <tr style="border-bottom: 1px solid #000; border-top: 1px solid #000; background-color: #f9fafb;">
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:4%;">S.No.</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:24%;">Description of Goods</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:6%;">HSN/SAC</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:6%;">MRP</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:5%;">Disc%</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:6%;">Packing/Box</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:6%;">No. of Boxes</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:5%;">Net Rate</th>
            <th rowspan="2" style="border-right: 1px solid #000; padding:4px; width:8%;">Taxable Amt</th>
            <th colspan="2" style="border-right: 1px solid #000; padding:4px; width:10%;">CGST</th>
            <th colspan="2" style="border-right: 1px solid #000; padding:4px; width:10%;">SGST</th>
            <th colspan="2" style="border-right: 1px solid #000; padding:4px; width:10%;">IGST</th>
            <th rowspan="2" style="padding:4px; width:10%;">Amount(Rs.)</th>
          </tr>
          <tr style="border-bottom: 1px solid #000; background-color: #f9fafb;">
            <th style="border-right: 1px solid #000; border-top: 1px solid #000; padding:4px;">Rate</th>
            <th style="border-right: 1px solid #000; border-top: 1px solid #000; padding:4px;">Amount</th>
            <th style="border-right: 1px solid #000; border-top: 1px solid #000; padding:4px;">Rate</th>
            <th style="border-right: 1px solid #000; border-top: 1px solid #000; padding:4px;">Amount</th>
            <th style="border-right: 1px solid #000; border-top: 1px solid #000; padding:4px;">Rate</th>
            <th style="border-right: 1px solid #000; border-top: 1px solid #000; padding:4px;">Amount</th>
          </tr>
        </thead>
        <tbody style="border-bottom: 1px solid #000;">
          ${itemRows}
          <tr>
            <td style="border-right: 1px solid #000; height: ${fillerHeight}px;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td style="border-right: 1px solid #000;"></td>
            <td></td>
          </tr>
        </tbody>
        <tfoot>
          <tr style="border-bottom: 1px solid #000;">
            <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>Sub-Total / Total Qty</strong></td>
            <td style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${totalGoodsQty} Pcs.</strong></td>
            <td style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${totalBoxes}</strong></td>
            <td style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px;"></td>
            <td style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${money(totalTaxable)}</strong></td>
            <td colspan="2" style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${totalCGST > 0 ? money(totalCGST) : ''}</strong></td>
            <td colspan="2" style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${totalSGST > 0 ? money(totalSGST) : ''}</strong></td>
            <td colspan="2" style="border-right: 1px solid #000; border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${totalIGST > 0 ? money(totalIGST) : ''}</strong></td>
            <td style="border-bottom: 1px solid #000; padding:4px; text-align:right;"><strong>${money(grandTotal)}</strong></td>
          </tr>
        </tfoot>
      </table>

      <table style="width:100%; border: 1px solid #000; border-top: none; border-collapse: collapse; font-size:10px;">
        <tr>
          <td style="width:70%; border-right: 1px solid #000; padding:5px; vertical-align:top;">
            <table style="width:70%; font-size:9px; text-align:left; border-collapse: collapse;">
              <tr>
                <th style="padding-right: 8px;">HSN/SAC</th>
                <th style="padding-right: 8px;">Taxable Amt.</th>
                ${totalCGST > 0 ? `<th style="padding-right: 8px;">CGST Amt.</th>` : ''}
                ${totalSGST > 0 ? `<th style="padding-right: 8px;">SGST Amt.</th>` : ''}
                ${totalIGST > 0 ? `<th style="padding-right: 8px;">IGST Amt.</th>` : ''}
                <th style="padding-right: 8px;">Total Tax</th>
              </tr>
              ${Object.entries(hsnSummary).map(([hsn, data]) => `
                <tr>
                  <td>${hsn}</td>
                  <td>${money(data.taxable)}</td>
                  ${totalCGST > 0 ? `<td>${money(data.cgst)}</td>` : ''}
                  ${totalSGST > 0 ? `<td>${money(data.sgst)}</td>` : ''}
                  ${totalIGST > 0 ? `<td>${money(data.igst)}</td>` : ''}
                  <td>${money(data.totalTax)}</td>
                </tr>
              `).join('')}
              <tr style="border-top: 1px solid #000; font-weight: bold;">
                <td style="padding-top: 2px;">Total</td>
                <td style="padding-top: 2px;">${money(totalTaxable)}</td>
                ${totalCGST > 0 ? `<td style="padding-top: 2px;">${money(totalCGST)}</td>` : ''}
                ${totalSGST > 0 ? `<td style="padding-top: 2px;">${money(totalSGST)}</td>` : ''}
                ${totalIGST > 0 ? `<td style="padding-top: 2px;">${money(totalIGST)}</td>` : ''}
                <td style="padding-top: 2px;">${money(totalCGST + totalSGST + totalIGST)}</td>
              </tr>
            </table>
          </td>
          <td style="width:30%; padding:5px; vertical-align:top; text-align:right;">
            <table style="width:100%; font-size:11px;">
              <tr><td style="text-align:right;">Taxable Amount</td><td style="text-align:right;">${money(totalTaxable)}</td></tr>
              ${totalCGST > 0 ? `<tr><td style="text-align:right;">Add: CGST</td><td style="text-align:right;">${money(totalCGST)}</td></tr>` : ''}
              ${totalSGST > 0 ? `<tr><td style="text-align:right;">Add: SGST</td><td style="text-align:right;">${money(totalSGST)}</td></tr>` : ''}
              ${totalIGST > 0 ? `<tr><td style="text-align:right;">Add: IGST</td><td style="text-align:right;">${money(totalIGST)}</td></tr>` : ''}
              ${invoice.roundOff ? `<tr><td style="text-align:right;">Round Off</td><td style="text-align:right;">${invoice.roundOff > 0 ? '+' : ''}${money(invoice.roundOff)}</td></tr>` : ''}
              ${invoice.freightAmount && invoice.freightAmount > 0 ? `<tr><td style="text-align:right; font-weight: bold;">Add: Freight</td><td style="text-align:right; font-weight: bold;">${money(invoice.freightAmount)}</td></tr>` : ''}
            </table>
          </td>
        </tr>
        <tr style="border-top: 1px solid #000;">
          <td style="width:70%; border-right: 1px solid #000; padding:5px; vertical-align:middle;">
            <span style="font-weight:600;">Amount in words:</span><br/>
            <strong>Rupees ${numberToWords(Math.round(finalGrandTotal))} Only</strong>
          </td>
          <td style="width:30%; padding:5px; vertical-align:middle; text-align:right;">
            <table style="width:100%; font-size:11px;">
              <tr><td style="text-align:right;"><strong>Grand Total</strong></td><td style="text-align:right; font-size:14px;"><strong>${money(finalGrandTotal)}</strong></td></tr>
            </table>
          </td>
        </tr>
      </table>
      <table style="width:100%; border: 1px solid #000; border-top: none; border-collapse: collapse; font-size:10px;">
        <tr>
          <td style="width:33%; border-right: 1px solid #000; padding:5px; vertical-align:top;">
            <strong>Bank Details:</strong><br/>
            Bank Name: ${FIRM_DETAILS.bankName}<br/>
            Account No.: ${FIRM_DETAILS.bankAccountNo}<br/>
            IFSC: ${FIRM_DETAILS.bankIfsc}<br/>
            Branch: ${FIRM_DETAILS.bankBranch}
          </td>
          <td style="width:34%; border-right: 1px solid #000; padding:5px; vertical-align:top; font-size:8px; line-height: 1.3;">
            <strong>Terms & Conditions</strong><br/>
            ${FIRM_DETAILS.defaultTerms ? FIRM_DETAILS.defaultTerms.replace(/\\n/g, '\n').replace(/\r?\n/g, '<br/>') : ''}
          </td>
          <td style="width:33%; text-align:center; padding:5px; vertical-align:${(FIRM_DETAILS.signatureBase64 || FIRM_DETAILS.signatureUrl) ? 'middle' : 'bottom'}; height: 80px;">
            ${(FIRM_DETAILS.signatureBase64 || FIRM_DETAILS.signatureUrl) ? `
              <img src="${FIRM_DETAILS.signatureBase64 || FIRM_DETAILS.signatureUrl}" style="max-height: 38px; width: auto; object-fit: contain; margin-bottom: 2px;" />
              <div style="font-weight:bold; font-size: 10px; color: #15803d; margin-bottom: 4px;">
                 DIGITALLY SIGNED QUOTATION
              </div>
              <div style="border: 1px dashed #16a34a; background-color: #f0fdf4; border-radius: 4px; padding: 5px; font-size: 8px; text-align: left; line-height: 1.3; display: flex; align-items: center; gap: 8px;">
                <img src="https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(`GST Quotation Verification | Seller: ${FIRM_DETAILS.name} | GSTIN: ${FIRM_DETAILS.gstin || ''} | Quotation: ${invoice.quotationNo} | Date: ${formatDate((invoice.date || Date.now()))} | Amt: ${formatMoney((finalGrandTotal))} | Sec 5 IT Act Certified`)}" style="width: 48px; height: 48px; border: 1px solid #16a34a; padding: 2px; background: #fff; border-radius: 3px; flex-shrink: 0;" />
                <div style="flex: 1;">
                  <strong>Signed By:</strong> ${FIRM_DETAILS.name}<br/>
                  <strong>GSTIN:</strong> ${FIRM_DETAILS.gstin || ''}<br/>
                  <span style="color: #15803d; font-weight: bold;"> Certified under Sec 5 IT Act 2000.</span>
                </div>
              </div>
            ` : `
              <div style="font-weight:bold; margin-bottom: 40px; font-size: 11px;">For ${FIRM_DETAILS.name}</div>
              <div>Authorised Signatory</div>
            `}
          </td>
        </tr>
      </table>
      </div>
    </div>
`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quotation ${invoice.quotationNo || 'Draft'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, sans-serif;
      color: #000;
      background: #fff;
      width: 210mm;
      margin: 0 auto;
    }
    .copy-page {
      width: 100%;
      height: 280mm; /* A4 portrait height approx */
      padding: 10mm;
      position: relative;
    }
    @media print {
      body { width: 210mm; height: 297mm; }
      @page { size: A4 portrait; margin: 0; }
      .copy-page { page-break-after: always; padding: 10mm; height: 297mm; }
    }
  </style>
</head>
<body>
  ${makeCopy('Original')}
  ${makeCopy('Duplicate')}
  <script>
    Promise.all(
      Array.from(document.images).map(img => {
        if (img.complete) return Promise.resolve();
        return new Promise(resolve => {
          img.onload = resolve;
          img.onerror = resolve;
        });
      })
    ).then(() => {
      setTimeout(() => {
        window.print();
      }, 250);
    });
  </script>
</body>
</html>`;

  const win = printWindow || window.open('', '_blank', 'width=800,height=900');
  if (win) {
    win.document.write(withPrintContentSecurityPolicy(html));
    win.document.close();
  }
};

export const numberToWords = (num: number): string => {
  if (num === 0) return "Zero";
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const n = ("000000000" + num).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return "";
  let str = "";
  str += (n[1] !== '00') ? (a[Number(n[1])] || b[Number(n[1][0])] + " " + a[Number(n[1][1])]) + " Crore " : "";
  str += (n[2] !== '00') ? (a[Number(n[2])] || b[Number(n[2][0])] + " " + a[Number(n[2][1])]) + " Lakh " : "";
  str += (n[3] !== '00') ? (a[Number(n[3])] || b[Number(n[3][0])] + " " + a[Number(n[3][1])]) + " Thousand " : "";
  str += (n[4] !== '0') ? (a[Number(n[4])] || b[Number(n[4][0])] + " " + a[Number(n[4][1])]) + " Hundred " : "";
  str += (n[5] !== '00') ? ((str !== "") ? "and " : "") + (a[Number(n[5])] || b[Number(n[5][0])] + " " + a[Number(n[5][1])]) : "";
  return str.trim();
};
