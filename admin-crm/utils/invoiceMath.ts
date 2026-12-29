import { stateCodeFor } from '../constants/indianStates';

// Invoice arithmetic shared by the sale and purchase entry forms. Both screens
// used to re-implement the same base/tax/split/rounding chain, so a change to
// one silently drifted from the other.

export type InvoiceMode = string;

/** Modes where line prices carry GST. */
const GST_MODES: readonly string[] = ['regular', 'pakka'];

/** Freight and cartage are taxed at the standard service rate. */
const CHARGE_GST_RATE = 18;

export const isGstActive = (mode: InvoiceMode): boolean => GST_MODES.includes(mode);

/**
 * The firm's own state, declared once for the whole client. A document that names no place of supply
 * is charged against it; when a state cannot be placed at all the supply stays intra-state, which is
 * the split the server also chooses for an unresolvable state (docs/SUPPLY_TYPE.md).
 */
export const HOME_STATE = 'Uttar Pradesh';

export const isIntraStateSupply = (state?: string | null, homeState: string = HOME_STATE): boolean => {
  const buyer = stateCodeFor(state);
  const home = stateCodeFor(homeState);
  if (!buyer || !home) return true;
  return buyer === home;
};

export type LineAmounts = { base: number; tax: number; mrpValue: number; discount: number };

export type LineInput = {
  /** Quantity already multiplied by packing, in pieces. */
  qtyPcs: number;
  rate: number;
  gstRate?: number;
  mrp?: number;
};

export function lineAmounts(line: LineInput, gstActive: boolean): LineAmounts {
  const base = line.qtyPcs * line.rate;
  const mrpRate = line.mrp || 0;
  const mrpValue = mrpRate > 0 ? line.qtyPcs * mrpRate : base;
  return {
    base,
    tax: gstActive ? (base * (line.gstRate || 0)) / 100 : 0,
    mrpValue,
    discount: Math.max(0, mrpValue - base),
  };
}

export type Totals = { base: number; tax: number; mrpValue: number; discount: number };

const emptyTotals = (): Totals => ({ base: 0, tax: 0, mrpValue: 0, discount: 0 });

export function sumLines(lines: LineAmounts[]): Totals {
  return lines.reduce<Totals>(
    (acc, line) => ({
      base: acc.base + line.base,
      tax: acc.tax + line.tax,
      mrpValue: acc.mrpValue + line.mrpValue,
      discount: acc.discount + line.discount,
    }),
    emptyTotals(),
  );
}

export type Charges = { freight?: number; cartage?: number };

/** Freight and cartage raise the taxable base and carry their own GST. */
export function addCharges(totals: Totals, charges: Charges, gstActive: boolean): Totals {
  const freight = Number(charges.freight) || 0;
  const cartage = Number(charges.cartage) || 0;
  const extra = freight + cartage;
  if (extra <= 0) return totals;
  return {
    ...totals,
    base: totals.base + extra,
    tax: gstActive ? totals.tax + (extra * CHARGE_GST_RATE) / 100 : totals.tax,
  };
}

export type TaxSplit = { cgst: number; sgst: number; igst: number };

export function splitTax(tax: number, intraState: boolean): TaxSplit {
  return intraState ? { cgst: tax / 2, sgst: tax / 2, igst: 0 } : { cgst: 0, sgst: 0, igst: tax };
}

export type InvoiceTotals = TaxSplit & {
  base: number;
  rawTotal: number;
  total: number;
  roundOff: number;
};

/** Totals are rounded to the nearest rupee, with the difference kept as round-off. */
export function invoiceTotals(base: number, tax: number, intraState: boolean): InvoiceTotals {
  const split = splitTax(tax, intraState);
  const rawTotal = base + split.cgst + split.sgst + split.igst;
  const total = Math.round(rawTotal);
  return { base, ...split, rawTotal, total, roundOff: total - rawTotal };
}
