import { InvoiceItem } from '../../../utils/api';

export interface ExtendedInvoiceItem extends InvoiceItem {
  maxQty?: number;
  rateText?: string;
  mrpText?: string;
  discountText?: string;
}
