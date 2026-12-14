import type { CreditNote } from './operations';

export interface SalesReturnItem {
  productId: string;
  name: string;
  batchNo: string;
  sourceInventoryEntryId?: string | null;
  qty: number;
  billableQty: number;
  freeQty: number;
  packing: number;
  rate: number;
  gstRate: number;
  condition: 'saleable' | 'damaged' | 'expired' | 'other';
  reason: string;
  qcDisposition: 'pending' | 'approved' | 'rejected';
  qcReviewedByName: string;
  qcReviewedAt: string | null;
  qcReviewNotes: string;
}

export interface SalesReturn {
  _id: string;
  returnNo: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNo: string;
  challanId: string | null;
  challanNo: string;
  warehouseId: string;
  status: 'draft' | 'posted' | 'reversed' | 'cancelled';
  resolution: 'credit_note' | 'refund' | 'replacement' | 'none';
  items: SalesReturnItem[];
  totalAmount: number;
  postedAt: string | null;
  creditNoteId: string | null;
  reversedAt: string | null;
  reversalReason: string;
  requestedByName: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SalesReturnPage {
  items: SalesReturn[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Posting returns the return and, when one was raised, its credit note. */
export interface SalesReturnPostResult {
  return: SalesReturn;
  creditNote: CreditNote | null;
}

export interface SalesReturnCreateInput {
  challanId: string;
  warehouseId?: string;
  resolution?: 'credit_note' | 'none';
  items: Array<{
    productId: string;
    name?: string;
    batchNo?: string;
    qty: number;
    packing?: number;
    vendorId?: string;
    condition?: 'saleable' | 'damaged' | 'expired' | 'other';
    reason?: string;
  }>;
}

export interface QuotationConversionResult {
  message: string;
  order: { _id: string; orderNo: string };
  challan: { _id: string; challanNo: string };
  quotation: { _id: string; quotationNo?: string };
}

export interface SalesHierarchyUserRef {
  _id: string;
  name?: string;
  email?: string;
  role?: string;
}

/** `GET /mr-governance/hierarchy` populates `userId`/`parentUserId`, so they arrive as objects. */
export interface SalesHierarchyNode {
  _id: string;
  userId: string | SalesHierarchyUserRef;
  title: string;
  levelKey: string;
  levelOrder: number;
  parentUserId: string | SalesHierarchyUserRef | null;
  region: string;
  zone: string;
  territories: string[];
  delegatedToUserId?: string | null;
  isActive: boolean;
  effectiveFrom?: string;
  effectiveUntil?: string | null;
}

export interface TradeDiscountMatrixUpdateResult {
  success: boolean;
  tradeDiscountMatrix: Record<string, number>;
}
