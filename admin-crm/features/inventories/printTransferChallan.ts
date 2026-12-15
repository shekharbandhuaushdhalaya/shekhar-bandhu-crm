import { formatDate } from '../../utils/format';
import { withPrintContentSecurityPolicy } from '../../utils/printHtmlSecurity';
import type { StockTransfer } from '../../utils/api';

                              export const printTransferChallan = (t: StockTransfer) => {
                                const dateStr = t.createdAt ? formatDate(t.createdAt, 'numeric') : '';
                                const itemRows = (t.items || []).map((it, i) => `
                                  <tr>
                                    <td style="border:1px solid #000;padding:6px;text-align:center;">${i + 1}</td>
                                    <td style="border:1px solid #000;padding:6px;">${it.productName}</td>
                                    <td style="border:1px solid #000;padding:6px;text-align:center;font-weight:bold;">${it.batchNo || '—'}</td>
                                    <td style="border:1px solid #000;padding:6px;text-align:center;">${it.qtyBoxes * it.packing} Pcs</td>
                                  </tr>`).join('');

                                const html = `<!DOCTYPE html>
                              <html lang="en">
                              <head>
                                <meta charset="UTF-8"/>
                                <title>Inter-Warehouse Delivery Challan ${t.transferNo}</title>
                                <style>
                                  * { box-sizing: border-box; margin: 0; padding: 0; }
                                  body { font-family: Arial, sans-serif; color: #000; background: #fff; }
                                  .page { width: 210mm; padding: 8mm; }
                                  table { border-collapse: collapse; width: 100%; }
                                  @media print { @page { size: A4 portrait; margin: 0; } .page { page-break-after: always; padding: 8mm; } }
                                </style>
                              </head>
                              <body>
                                <div class="page">
                                  <div style="text-align:center;border:2px solid #000;padding:8px;margin-bottom:6px;">
                                    <div style="font-weight:bold;font-size:18px;">SHEKHAR BANDHU AUSHADHALAYA</div>
                                    <div style="font-size:13px;font-weight:bold;margin-top:4px;letter-spacing:1px;">
                                      DELIVERY CHALLAN — STOCK TRANSFER
                                    </div>
                                    <div style="font-size:9px;color:#555;">(CGST Rule 55 — Inter-Warehouse Stock Transfer)</div>
                                  </div>
                                  <table style="margin-bottom:6px;font-size:10px;border:1px solid #000;">
                                    <tr>
                                      <td style="width:50%;padding:4px;border-right:1px solid #000;">
                                        <strong>Challan No.:</strong> ${t.transferNo}<br/>
                                        <strong>Date:</strong> ${dateStr}<br/>
                                        <strong>From Warehouse:</strong> ${t.fromWarehouseName}
                                      </td>
                                      <td style="width:50%;padding:4px;">
                                        <strong>To Warehouse:</strong> ${t.toWarehouseName}<br/>
                                        <strong>Status:</strong> ${t.status.toUpperCase()}
                                      </td>
                                    </tr>
                                  </table>
                                  <table style="font-size:10px;margin-top:6px;width:100%;border:1px solid #000;border-collapse:collapse;">
                                    <thead>
                                      <tr style="background:#f3f4f6;">
                                        <th style="border:1px solid #000;padding:6px;width:8%;">S.No.</th>
                                        <th style="border:1px solid #000;padding:6px;">Description of Goods</th>
                                        <th style="border:1px solid #000;padding:6px;width:20%;">Batch No.</th>
                                        <th style="border:1px solid #000;padding:6px;width:20%;">Quantity (Pcs)</th>
                                      </tr>
                                    </thead>
                                    <tbody>${itemRows}</tbody>
                                  </table>
                                  ${t.notes ? `<div style="margin-top:8px;font-size:10px;"><strong>Notes:</strong> ${t.notes}</div>` : ''}
                                  <div style="margin-top:48px;display:flex;justify-content:space-between;align-items:center;font-size:10px;">
                                    <div>Authorized Signatory (Source)</div>
                                    <div>Receiver Signatory (Destination)</div>
                                  </div>
                                </div>
                                <script>window.print();</script>
                              </body>
                              </html>`;

                                const win = window.open('', '_blank', 'width=800,height=900');
                                if (win) { win.document.write(withPrintContentSecurityPolicy(html)); win.document.close(); }
                              };
