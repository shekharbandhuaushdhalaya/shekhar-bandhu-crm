import { getProductId } from './dashboardValuation';

type InvoiceItem = {
  productId?: string | { _id?: string } | null;
  qty?: number | string | null;
  boxes?: number | string | null;
  packing?: number | string | null;
  rate?: number | string | null;
};

type PurchaseInvoice = {
  isFinalized?: boolean;
  date?: string | Date | null;
  createdAt?: string | Date | null;
  items?: InvoiceItem[];
};

type SaleInvoice = {
  isFinalized?: boolean;
  date?: string | Date | null;
  createdAt?: string | Date | null;
  items?: InvoiceItem[];
};

function invoiceTimestamp(invoice: { date?: string | Date | null; createdAt?: string | Date | null }): number {
  const value = invoice.date ?? invoice.createdAt;
  const parsed = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function itemPieces(item: InvoiceItem): number {
  const qty = Number(item.qty ?? 0);
  const boxes = Number(item.boxes ?? 0);
  const packing = Number(item.packing ?? 1);
  if (![qty, boxes, packing].every(Number.isFinite)) return 0;
  return qty === boxes * packing ? qty : qty * packing;
}

/**
 * Estimate finalized sales COGS using the most recent finalized purchase
 * rate on or before each sale invoice date. Future purchases must never price
 * historical sales. Missing historical rates are deliberately treated as zero
 * and remain a disclosed limitation of this invoice-derived estimate.
 */
export function getFinalizedSalesCostEstimate(
  sales: SaleInvoice[],
  purchases: PurchaseInvoice[]
): number {
  const ratesByProduct = new Map<string, Array<{ timestamp: number; rate: number }>>();

  purchases.forEach((invoice) => {
    if (!invoice?.isFinalized || !Array.isArray(invoice.items)) return;
    const timestamp = invoiceTimestamp(invoice);
    if (!Number.isFinite(timestamp)) return;

    invoice.items.forEach((item) => {
      const productId = getProductId(item?.productId);
      const rate = Number(item?.rate);
      if (!productId || !Number.isFinite(rate) || rate < 0) return;
      const entries = ratesByProduct.get(productId) ?? [];
      entries.push({ timestamp, rate });
      ratesByProduct.set(productId, entries);
    });
  });

  ratesByProduct.forEach((entries) => entries.sort((a, b) => a.timestamp - b.timestamp));

  let total = 0;
  sales.forEach((invoice) => {
    if (!invoice?.isFinalized || !Array.isArray(invoice.items)) return;
    const saleTimestamp = invoiceTimestamp(invoice);
    if (!Number.isFinite(saleTimestamp)) return;

    invoice.items.forEach((item) => {
      const productId = getProductId(item?.productId);
      if (!productId) return;
      const entries = ratesByProduct.get(productId);
      if (!entries?.length) return;

      let low = 0;
      let high = entries.length - 1;
      let match = -1;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        if (entries[mid].timestamp <= saleTimestamp) {
          match = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      if (match >= 0) total += itemPieces(item) * entries[match].rate;
    });
  });

  return total;
}
