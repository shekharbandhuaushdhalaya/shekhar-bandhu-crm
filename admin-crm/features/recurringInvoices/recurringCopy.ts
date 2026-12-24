import type {
  RecurringFrequency,
  RecurringInvoiceTemplate,
  RecurringStatus,
} from '../../utils/api/domains/sales';

/**
 * The words and the arithmetic for recurring templates. The one fact this file is careful
 * about: a template generates a *sales order*, never an invoice. The server says so in the
 * route comment, and a screen that called it "invoice" would promise goods moving without a
 * challan.
 */

export const FREQUENCIES: { label: string; value: RecurringFrequency }[] = [
  { label: 'Weekly', value: 'weekly' },
  { label: 'Monthly', value: 'monthly' },
  { label: 'Quarterly', value: 'quarterly' },
];

export const STATUSES: { label: string; value: RecurringStatus }[] = [
  { label: 'Active', value: 'active' },
  { label: 'Paused', value: 'paused' },
  { label: 'Cancelled', value: 'cancelled' },
];

export function frequencyLabel(frequency: RecurringFrequency | string): string {
  return FREQUENCIES.find((row) => row.value === frequency)?.label ?? 'Monthly';
}

export function statusLabel(status: RecurringStatus | string): string {
  return STATUSES.find((row) => row.value === status)?.label ?? 'Active';
}

export function statusTone(status: RecurringStatus | string): 'success' | 'warning' | 'danger' {
  if (status === 'paused') return 'warning';
  if (status === 'cancelled') return 'danger';
  return 'success';
}

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from today to the date, counted as calendar days. */
export function daysUntil(date: string | Date, today: Date = new Date()): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const target = new Date(date);
  const end = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((end - start) / DAY);
}

/**
 * "Runs in 3 days", "Due today", "2 days late". A cancelled template has no run date worth
 * reading, so it says so instead of counting down to something that will not happen.
 */
export function nextRunLabel(template: Pick<RecurringInvoiceTemplate, 'nextRunDate' | 'status'>, today: Date = new Date()): string {
  if (template.status === 'cancelled') return 'Cancelled: no further runs';
  const days = daysUntil(template.nextRunDate, today);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Runs in ${days} days`;
  return `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} late`;
}

/** Active first, then by run date: the queue someone actually works. */
export function runOrder(templates: RecurringInvoiceTemplate[]): RecurringInvoiceTemplate[] {
  const rank = (status: RecurringStatus) => (status === 'active' ? 0 : status === 'paused' ? 1 : 2);
  return [...templates].sort((left, right) => {
    const byStatus = rank(left.status) - rank(right.status);
    if (byStatus !== 0) return byStatus;
    return new Date(left.nextRunDate).getTime() - new Date(right.nextRunDate).getTime();
  });
}

export type Counts = { active: number; paused: number; cancelled: number; dueSoon: number };

export function counts(templates: RecurringInvoiceTemplate[], today: Date = new Date()): Counts {
  return templates.reduce<Counts>((acc, template) => {
    acc[template.status] += 1;
    if (template.status === 'active' && daysUntil(template.nextRunDate, today) <= 0) acc.dueSoon += 1;
    return acc;
  }, { active: 0, paused: 0, cancelled: 0, dueSoon: 0 });
}

export function headline(templates: RecurringInvoiceTemplate[], today: Date = new Date()): string {
  if (!templates.length) return 'No recurring templates yet';
  const { active, dueSoon } = counts(templates, today);
  const base = `${templates.length} ${templates.length === 1 ? 'template' : 'templates'}, ${active} active`;
  return dueSoon ? `${base}, ${dueSoon} due or overdue` : base;
}

/** One template's second line: customer, how often, how many lines, how many orders raised. */
export function describeTemplate(template: RecurringInvoiceTemplate): string {
  const lines = template.items?.length ?? 0;
  const runs = template.generatedOrdersCount ?? 0;
  return [
    template.customerName,
    frequencyLabel(template.frequency),
    `${lines} ${lines === 1 ? 'line' : 'lines'}`,
    runs ? `${runs} ${runs === 1 ? 'order' : 'orders'} raised` : 'nothing raised yet',
  ].join(' · ');
}

export type TemplateLine = { productId: string; name: string; packing: string; qty: string; rate: string; gstRate: string };

export type TemplateDraft = {
  templateName: string;
  customerId: string;
  customerName: string;
  frequency: RecurringFrequency;
  startDate: string;
  lines: TemplateLine[];
};

export function emptyDraft(): TemplateDraft {
  return { templateName: '', customerId: '', customerName: '', frequency: 'monthly', startDate: '', lines: [] };
}

export function emptyLine(): TemplateLine {
  return { productId: '', name: '', packing: '1', qty: '1', rate: '', gstRate: '0' };
}

/** The line total the server will compute, so the form can show it before saving. */
export function lineAmount(line: TemplateLine): number {
  const base = (Number(line.qty) || 0) * (Number(line.rate) || 0) * (Number(line.packing) || 1);
  return Number((base + (base * (Number(line.gstRate) || 0)) / 100).toFixed(2));
}

export function draftTotal(draft: TemplateDraft): number {
  return Number(draft.lines.reduce((sum, line) => sum + lineAmount(line), 0).toFixed(2));
}

/**
 * What still has to be filled in. A template is refused without a customer, because
 * `generate-now` refuses one that is not linked to a CRM customer (`CUSTOMER_LINK_REQUIRED`),
 * and a template that cannot run is not worth saving.
 */
export function draftProblem(draft: TemplateDraft, today: Date = new Date()): string {
  if (!draft.templateName.trim()) return 'Give the template a name: it is what the list shows.';
  if (!draft.customerId) return 'Choose the customer the template bills.';
  if (draft.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.startDate)) return 'Enter the start date as YYYY-MM-DD, or leave it empty for today.';
  if (draft.startDate && daysUntil(draft.startDate, today) < 0) return 'The start date is in the past. Pick today or a later date.';
  if (!draft.lines.length) return 'Add at least one product line.';
  for (const [index, line] of draft.lines.entries()) {
    if (!line.name.trim()) return `Line ${index + 1} needs a product.`;
    if (!(Number(line.qty) > 0)) return `Line ${index + 1} needs a quantity above zero.`;
    if (line.rate.trim() === '' || !(Number(line.rate) >= 0)) return `Line ${index + 1} needs a rate.`;
  }
  return '';
}

export function toTemplateInput(draft: TemplateDraft) {
  return {
    templateName: draft.templateName.trim(),
    customerId: draft.customerId,
    customerName: draft.customerName.trim(),
    frequency: draft.frequency,
    startDate: draft.startDate
      ? new Date(`${draft.startDate}T00:00:00`).toISOString()
      : new Date().toISOString(),
    items: draft.lines.map((line) => ({
      productId: line.productId || null,
      name: line.name.trim(),
      packing: Number(line.packing) || 1,
      qty: Number(line.qty),
      rate: Number(line.rate),
      gstRate: Number(line.gstRate) || 0,
    })),
  };
}
