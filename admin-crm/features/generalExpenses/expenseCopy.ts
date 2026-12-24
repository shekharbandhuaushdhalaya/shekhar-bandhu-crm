import type {
  GeneralExpense,
  GeneralExpenseCategory,
  GeneralExpenseList,
  GeneralExpensePaymentMode,
} from '../../utils/api/domains/finance';

/**
 * The words and the arithmetic behind the general expenses screen. The categories are the
 * server's enum, so a label change here can never invent a category the model rejects.
 */

export const EXPENSE_CATEGORIES: { label: string; value: GeneralExpenseCategory }[] = [
  { label: 'Rent', value: 'rent' },
  { label: 'Utilities', value: 'utilities' },
  { label: 'Office supplies', value: 'office_supplies' },
  { label: 'Logistics', value: 'logistics' },
  { label: 'Salaries', value: 'salaries' },
  { label: 'Maintenance', value: 'maintenance' },
  { label: 'Marketing', value: 'marketing' },
  { label: 'Other', value: 'other' },
];

export const EXPENSE_PAYMENT_MODES: { label: string; value: GeneralExpensePaymentMode }[] = [
  { label: 'Bank transfer', value: 'bank_transfer' },
  { label: 'UPI', value: 'upi' },
  { label: 'Cheque', value: 'cheque' },
  { label: 'Cash', value: 'cash' },
];

export function categoryLabel(category: GeneralExpenseCategory | string): string {
  return EXPENSE_CATEGORIES.find((row) => row.value === category)?.label ?? 'Other';
}

export function paymentModeLabel(mode: GeneralExpensePaymentMode | string): string {
  return EXPENSE_PAYMENT_MODES.find((row) => row.value === mode)?.label ?? 'Bank transfer';
}

export type CategoryShare = { category: GeneralExpenseCategory; label: string; amount: number; share: number };

/**
 * The breakdown the server sends, sorted largest first with a share of the total attached.
 * A share of zero is dropped: a category nobody spent on is not a row worth reading.
 */
export function categoryBreakdown(list: GeneralExpenseList | null): CategoryShare[] {
  if (!list) return [];
  const total = Number(list.totalAmount) || 0;
  const summary = list.categorySummary || {};
  return Object.entries(summary)
    .map(([category, amount]) => ({
      category: category as GeneralExpenseCategory,
      label: categoryLabel(category),
      amount: Number(amount) || 0,
      share: total > 0 ? (Number(amount) || 0) / total : 0,
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

/** "₹48,300 across 6 records, mostly Rent" — or the empty case, said plainly. */
export function headline(list: GeneralExpenseList | null, formatMoney: (value: number) => string): string {
  if (!list || !list.expenses.length) return 'No expenses recorded for this filter';
  const count = list.expenses.length;
  const rows = categoryBreakdown(list);
  const top = rows[0];
  const base = `${formatMoney(list.totalAmount)} across ${count} ${count === 1 ? 'record' : 'records'}`;
  return top ? `${base}, mostly ${top.label.toLowerCase()}` : base;
}

export type ExpenseDraft = {
  title: string;
  category: GeneralExpenseCategory;
  amount: string;
  date: string;
  vendorName: string;
  paymentMode: GeneralExpensePaymentMode;
  notes: string;
};

export const emptyExpense: ExpenseDraft = {
  title: '',
  category: 'other',
  amount: '',
  date: '',
  vendorName: '',
  paymentMode: 'bank_transfer',
  notes: '',
};

/**
 * What still has to be filled in. The amount is checked as a number rather than a string, and
 * zero is refused: an expense of nothing posts a ledger line that says nothing.
 */
export function expenseProblem(draft: ExpenseDraft): string {
  if (!draft.title.trim()) return 'Give the expense a title: it is what the ledger line says.';
  const amount = Number(draft.amount);
  if (draft.amount.trim() === '' || !Number.isFinite(amount) || amount <= 0) {
    return 'Enter the amount as a number greater than zero.';
  }
  if (draft.date && !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
    return 'Enter the date as YYYY-MM-DD, or leave it empty for today.';
  }
  return '';
}

export function toExpenseInput(draft: ExpenseDraft) {
  return {
    title: draft.title.trim(),
    category: draft.category,
    amount: Number(draft.amount),
    date: draft.date ? new Date(`${draft.date}T00:00:00`).toISOString() : undefined,
    vendorName: draft.vendorName.trim(),
    paymentMode: draft.paymentMode,
    notes: draft.notes.trim(),
  };
}

/** One row's second line: category, vendor, how it was paid. Empty parts are dropped. */
export function describeExpense(expense: GeneralExpense): string {
  return [
    categoryLabel(expense.category),
    expense.vendorName,
    paymentModeLabel(expense.paymentMode),
  ].filter(Boolean).join(' · ');
}
