// MRP, discount percent and net rate are three views of one number, and both
// invoice forms let the user type into any of them. The derivation used to be
// inlined in three separate onChangeText handlers on the sale screen, where a
// change to one branch silently desynced the other two. It lives here instead,
// next to the arithmetic in invoiceMath.

export type LinePricing = {
  mrp?: number;
  mrpText?: string;
  discountPercent?: number;
  discountText?: string;
  rate?: number;
  rateText?: string;
};

const toNumber = (text: string): number => parseFloat(text) || 0;

const roundTo1 = (value: number): number => parseFloat(value.toFixed(1));

/** Typing an MRP re-derives the net rate from the discount already on the line. */
export function withMrp<T extends LinePricing>(line: T, mrpText: string): T {
  const mrp = toNumber(mrpText);
  const discount = line.discountPercent || 0;
  const rate = mrp > 0 ? (discount > 0 ? mrp * (1 - discount / 100) : mrp) : (line.rate || 0);
  return {
    ...line,
    mrpText,
    mrp,
    rate,
    rateText: rate > 0 ? rate.toString() : '',
  };
}

/** Typing a discount re-derives the net rate from MRP, falling back to the rate. */
export function withDiscountPercent<T extends LinePricing>(line: T, discountText: string): T {
  const discountPercent = toNumber(discountText);
  const mrp = line.mrp || line.rate || 0;
  const rate = mrp > 0 ? mrp * (1 - discountPercent / 100) : (line.rate || 0);
  return {
    ...line,
    discountText,
    discountPercent,
    rate,
    rateText: rate > 0 ? rate.toString() : '',
  };
}

/** Typing a net rate back-solves the discount, but never above MRP. */
export function withNetRate<T extends LinePricing>(line: T, rateText: string): T {
  const rate = toNumber(rateText);
  const mrp = line.mrp || 0;
  const next = { ...line, rateText, rate };
  if (mrp > 0 && mrp >= rate) {
    const discount = roundTo1(((mrp - rate) / mrp) * 100);
    next.discountPercent = discount;
    next.discountText = discount > 0 ? discount.toFixed(1) : '';
  }
  return next;
}

/** A sale line bills boxes times the rate, and a packing of 1 means no packing. */
export function lineSubtotal(qty: unknown, rate: unknown, packing: unknown = 1): number {
  return (Number(qty) || 0) * (Number(rate) || 0) * (Number(packing) || 1);
}

export type RowTotal = { base: number; tax: number; total: number };

/** A purchase row adds GST to the base only when the invoice mode carries tax. */
export function rowTotal(qty: unknown, rate: unknown, gstRate: unknown, taxActive: boolean): RowTotal {
  const base = lineSubtotal(qty, rate);
  const tax = taxActive ? (base * (Number(gstRate) || 0)) / 100 : 0;
  return { base, tax, total: base + tax };
}
