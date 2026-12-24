import type { Stocktake, StocktakeStatus } from '../../utils/api/domains/inventory';

/**
 * The words the stocktake screen uses. Kept out of the JSX so the variance arithmetic and the
 * sentences that describe it are testable without rendering anything.
 */

export const STOCKTAKE_STATUSES: { label: string; value: StocktakeStatus }[] = [
  { label: 'Draft counts', value: 'draft' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
];

export function statusLabel(status: StocktakeStatus): string {
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  return 'Counting';
}

export function statusTone(status: StocktakeStatus): 'success' | 'warning' | 'neutral' {
  if (status === 'completed') return 'success';
  if (status === 'cancelled') return 'neutral';
  return 'warning';
}

/** A variance is written with its sign, because +3 and −3 are different problems. */
export function formatVariance(quantity: number): string {
  const rounded = Math.round(Number(quantity) || 0);
  if (rounded === 0) return 'No difference';
  return rounded > 0 ? `+${rounded}` : `−${Math.abs(rounded)}`;
}

export type StocktakeSummary = {
  drafts: number;
  completed: number;
  /** Drafts whose count already differs from the books: the ones somebody must finish. */
  draftsWithVariance: number;
};

export function summarise(stocktakes: Stocktake[]): StocktakeSummary {
  let drafts = 0;
  let completed = 0;
  let draftsWithVariance = 0;
  for (const stocktake of stocktakes) {
    if (stocktake.status === 'draft') {
      drafts += 1;
      if (Math.abs(Number(stocktake.totalVarianceBoxes) || 0) > 0) draftsWithVariance += 1;
    } else if (stocktake.status === 'completed') {
      completed += 1;
    }
  }
  return { drafts, completed, draftsWithVariance };
}

export function headline(summary: StocktakeSummary): string {
  if (!summary.drafts && !summary.completed) return 'No stocktakes yet';
  if (summary.draftsWithVariance) {
    return `${summary.drafts} counting, ${summary.draftsWithVariance} with a difference to post`;
  }
  if (summary.drafts) return `${summary.drafts} counting, no differences yet`;
  return `${summary.completed} completed, nothing counting`;
}

/** One line per run: how many lines were counted and what the count found. */
export function describeCount(stocktake: Stocktake): string {
  const lines = (stocktake.items || []).length;
  const linesLabel = `${lines} ${lines === 1 ? 'line' : 'lines'}`;
  const total = Math.round(Number(stocktake.totalVarianceBoxes) || 0);
  if (total === 0) return `${linesLabel} counted, books agree`;
  return `${linesLabel} counted, ${formatVariance(total)} against the books`;
}

export type DraftLine = {
  productId: string;
  productName: string;
  batchNo: string;
  expectedQty: string;
  countedQty: string;
};

export const emptyLine: DraftLine = { productId: '', productName: '', batchNo: '', expectedQty: '', countedQty: '' };

/**
 * What is still missing before a count can be started. Returns the first problem in the order
 * the form presents them, because a person fixes the top row first.
 */
export function draftProblem(warehouseId: string, lines: DraftLine[]): string {
  if (!warehouseId) return 'Choose the warehouse being counted.';
  const filled = lines.filter((line) => line.productId);
  if (!filled.length) return 'Add at least one product to count.';
  const seen = new Set<string>();
  for (const line of filled) {
    const key = `${line.productId}:${(line.batchNo || '').toLowerCase()}`;
    if (seen.has(key)) return 'The same product and batch is listed twice; keep one line per batch.';
    seen.add(key);
    const counted = Number(line.countedQty);
    if (line.countedQty.trim() === '' || !Number.isFinite(counted) || counted < 0) {
      return 'Every line needs the quantity actually counted, as a number of zero or more.';
    }
  }
  return '';
}

/** The payload the server expects: numbers where the form holds strings. */
export function toStocktakeInput(warehouseId: string, warehouseName: string, lines: DraftLine[], notes: string) {
  return {
    warehouseId,
    warehouseName,
    notes: notes.trim(),
    items: lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        productName: line.productName,
        batchNo: line.batchNo.trim(),
        expectedQty: Number(line.expectedQty) || 0,
        countedQty: Number(line.countedQty) || 0,
      })),
  };
}
