import { formatMoney } from '../../utils/format';
import type { RawMaterialEntry } from '../../utils/api';

export type ReportTab = 'accounting' | 'gst' | 'aging' | 'manufacturing' | 'rawmaterials';

export const money = (value: number) => formatMoney(value, { symbol: '' });

/** `pakka` is the value `regular` replaced; invoices raised before the rename still carry it. */
export const isTaxableInvoiceMode = (mode: string) => mode === 'regular' || mode === 'pakka';

/** `rawMaterialId` is populated on some endpoints and a bare id on others. */
export const rawMaterialRef = (value: RawMaterialEntry['rawMaterialId']) =>
  typeof value === 'object' ? value : null;
