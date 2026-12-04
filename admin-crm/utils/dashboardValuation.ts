export function getProductId(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const id = (value as { _id?: unknown })._id;
  return id == null ? '' : String(id);
}

export type PurchaseRateSource = {
  isFinalized?: boolean;
  date?: string | Date | null;
  createdAt?: string | Date | null;
  items?: Array<{
    productId?: string | { _id?: string } | null;
    rate?: number | string | null;
  }>;
};

/**
 * Resolve the most recent finalized purchase rate for each product.
 * Invoice arrays are not assumed to arrive in chronological order.
 */
export function getLatestPurchaseRates(purchases: PurchaseRateSource[]): Record<string, number> {
  const latest: Record<string, { timestamp: number; rate: number }> = {};

  purchases.forEach((invoice) => {
    if (!invoice?.isFinalized || !Array.isArray(invoice.items)) return;

    const invoiceDate = invoice.date ?? invoice.createdAt;
    const parsedDate = invoiceDate instanceof Date ? invoiceDate.getTime() : Date.parse(String(invoiceDate ?? ''));
    const timestamp = Number.isFinite(parsedDate) ? parsedDate : Number.NEGATIVE_INFINITY;

    invoice.items.forEach((item) => {
      const productId = getProductId(item?.productId);
      const rate = Number(item?.rate);
      if (!productId || !Number.isFinite(rate) || rate < 0) return;

      const current = latest[productId];
      if (!current || timestamp >= current.timestamp) {
        latest[productId] = { timestamp, rate };
      }
    });
  });

  return Object.fromEntries(Object.entries(latest).map(([productId, value]) => [productId, value.rate]));
}

export type SalesInvoiceRevenueSource = {
  isFinalized?: boolean;
  baseAmount?: number | string | null;
  amount?: number | string | null;
};

/**
 * Sum finalized invoice revenue on a taxable-base basis where available.
 * Legacy invoices without baseAmount fall back to amount.
 */
export function getFinalizedSalesRevenue(invoices: SalesInvoiceRevenueSource[]): number {
  return invoices.reduce((total, invoice) => {
    if (!invoice?.isFinalized) return total;
    const amount = Number(invoice.baseAmount ?? invoice.amount ?? 0);
    return total + (Number.isFinite(amount) ? amount : 0);
  }, 0);
}
