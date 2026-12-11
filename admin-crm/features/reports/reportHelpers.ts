import { formatMoney } from '../../utils/format';

export type ReportTab = 'accounting' | 'gst' | 'aging' | 'manufacturing' | 'rawmaterials';

export const money = (value: number) => formatMoney(value, { symbol: '' });
