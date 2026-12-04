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

function parseTimestamp(value: string | Date | null | undefined): number {
  const parsed = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function invoiceOrder(invoice: { date?: string | Date | null; createdAt?: string | Date | null }): { date: number; createdAt: number } {
  const createdAt = parseTimestamp(invoice.createdAt);
  const date = parseTimestamp(invoice.date);
  const effectiveDate = Number.isFinite(date) ? date : createdAt;
  return { date: effectiveDate, createdAt: Number.isFinite(createdAt) ? createdAt : effectiveDate };
}

function compareOrder(a: { date: number; createdAt: number }, b: { date: number; createdAt: number }): number {
  return a.date - b.date || a.createdAt - b.createdAt;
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
  const ratesByProduct = new Map<string, Array<{ date: number; createdAt: number; rate: number }>>();

  purchases.forEach((invoice) => {
    if (!invoice?.isFinalized || !Array.isArray(invoice.items)) return;
    const order = invoiceOrder(invoice);
    if (!Number.isFinite(order.date)) return;

    invoice.items.forEach((item) => {
      const productId = getProductId(item?.productId);
      const rate = Number(item?.rate);
      if (!productId || !Number.isFinite(rate) || rate < 0) return;
      const entries = ratesByProduct.get(productId) ?? [];
      entries.push({ ...order, rate });
      ratesByProduct.set(productId, entries);
    });
  });

  ratesByProduct.forEach((entries) => entries.sort(compareOrder));

  let total = 0;
  sales.forEach((invoice) => {
    if (!invoice?.isFinalized || !Array.isArray(invoice.items)) return;
    const saleOrder = invoiceOrder(invoice);
    if (!Number.isFinite(saleOrder.date)) return;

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
        if (compareOrder(entries[mid], saleOrder) <= 0) {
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
