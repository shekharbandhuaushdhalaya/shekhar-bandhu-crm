import type { Doctor, MedicalRepresentative, MrAssignment, MrSampleStock, MrVisit, Order } from './operations';
import type { Payment } from './commercial';
import type { PaymentPromise } from './sales';

/** `GET /doctors` answers with a bare array unless `page` is sent. */
export type DoctorListResult =
  | Doctor[]
  | { data: Doctor[]; total: number; page: number; limit: number; totalPages: number };

export interface DoctorEvent {
  doctorId: string;
  doctorName: string;
  clinic: string;
  eventType: string;
  date: string;
  assignedMr: string | { _id: string; name?: string; phone?: string } | null;
}

export interface DoctorMatrixRow {
  _id: string;
  name: string;
  clinic: string;
  clinicName: string;
  category: string;
  specialty: string;
  specialization: string;
  preferredTime: string;
  assignedMr: string | { _id: string; name?: string; code?: string } | null;
  assignedMrId: string | { _id: string; name?: string; code?: string } | null;
  requiredVisits: number;
  actualVisits: number;
  compliancePct: number;
}

export interface DoctorRxAnalytics {
  doctorId: string;
  doctorName: string;
  totalRxRevenue: number;
  invoiceCount: number;
  invoices: Array<{
    _id: string;
    invoiceNo: string;
    customerName: string;
    amount: number;
    date: string;
    status: string;
  }>;
}

export interface DoctorApprovalStep {
  approverUserId: string;
  approverRole: 'manager' | 'admin';
  roleTitle: string;
  levelKey: string;
  levelOrder: number;
  status: 'pending' | 'approved' | 'rejected' | 'skipped';
  delegatedToUserId: string | null;
  actedBy: string | null;
  actedAt: string | null;
  dueAt: string | null;
  comments: string;
}

export interface DoctorApprovalEvent {
  action: string;
  actorId: string | null;
  actorName: string;
  roleTitle: string;
  comments: string;
  at: string;
  fromApproverId: string | null;
  toApproverId: string | null;
}

export interface DoctorApprovalMrRef {
  _id: string;
  name?: string;
  code?: string;
  territory?: string;
}

/**
 * `GET /mr-governance/approvals` populates `doctorId` and `mrId`; the
 * my-requests list populates `doctorId` only, so `mrId` may arrive as an id.
 */
export interface DoctorApprovalRequest {
  _id: string;
  requestNo: string;
  doctorId: Doctor;
  mrId: DoctorApprovalMrRef | string;
  submittedBy?: string | null;
  submittedByName: string;
  doctorSnapshot: Partial<Doctor>;
  status: 'pending' | 'approved' | 'rejected' | 'returned_for_correction' | 'cancelled';
  approvalChain: DoctorApprovalStep[];
  currentApprovalIndex: number;
  events: DoctorApprovalEvent[];
  duplicateCandidates: Array<Doctor | string>;
  duplicateCheckStatus: 'clear' | 'possible_match' | 'reviewed';
  submittedAt: string;
  completedAt: string | null;
  rejectionReason: string;
  /** Derived by the inbox route from the current step's due date. */
  isOverdue?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DoctorNominationResult {
  doctor: Doctor;
  approvalRequest: DoctorApprovalRequest;
  duplicateCandidates: Doctor[];
}

export interface MrSampleIssueResult {
  message: string;
  warehouseId: string;
  stock: MrSampleStock[];
}

export interface MrSalesPerformance {
  mrId: string;
  totalOrdersBooked: number;
  approvedOrderValue: number;
  totalSalesBooked: number;
  grossInvoicedSales: number;
  creditNoteValue: number;
  invoiceCount: number;
  creditNoteCount: number;
  totalCommissionEarned: number | null;
  commissionStatus: string;
  salesMetric: string;
  monthlyTarget: {
    month: number;
    year: number;
    targetAmount: number;
    achievedAmount: number;
    achievementPercentage: number | null;
  };
  orders: unknown[];
}

export interface MrTransferResult {
  mr: MedicalRepresentative;
  previous: Partial<MedicalRepresentative>;
  reason: string;
}

export interface FocusProduct {
  _id: string;
  productId: string;
  productName: string;
  mrIds?: string[];
  territory?: string;
  targetCalls?: number;
  targetOrders?: number;
  targetSales?: number;
  validFrom?: string;
  validUntil?: string | null;
  active?: boolean;
  notes?: string;
}

/** `GET /mr-field/:mrId/focus-products` adds this month's achievement against each target. */
export interface FocusProductPerformance extends FocusProduct {
  calls: number;
  orders: number;
  sales: number;
  callAchievement: number | null;
  orderAchievement: number | null;
}

/** `GET /mr-field/:mrId/my-day`. Collections are scoped to customers the MR is assigned. */
export interface MrMyDay {
  mr: MedicalRepresentative;
  date: string;
  summary: {
    plannedVisits: number;
    completedVisits: number;
    pendingVisits: number;
    followUps: number;
    collections: number;
    collectionCommitments: number;
    postedCollections: number;
    totalPostedCollectionAmount: number;
    pendingOrders: number;
  };
  nextVisit: MrVisit | null;
  visits: MrVisit[];
  followups: MrVisit[];
  paymentPromises: PaymentPromise[];
  postedCollections: Payment[];
  dueAssignments: MrAssignment[];
  tourPlans: Array<{ _id: string; date?: string; [key: string]: unknown }>;
  orders: Order[];
  focusProducts: FocusProduct[];
}

/** `GET /doctors/:id/calls`: one page of visits, and the doctor's whole history in `summary`. */
export interface DoctorCallHistory {
  items: MrVisit[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    calls: number;
    orders: number;
    value: number;
    lastCall: string;
  };
}

/** `GET /mr-field/:mrId/coverage`: this month unless `from`/`to` are supplied. */
export interface MrCoverage {
  from: string;
  to: string;
  totalAssigned: number;
  covered: number;
  coveragePercent: number;
  byPriority: Record<'A' | 'B' | 'C' | 'normal', { assigned: number; visited: number }>;
  missedPriorityA: Array<MrAssignment & { visited: boolean }>;
  rows: Array<MrAssignment & { visited: boolean }>;
}

/** `GET /mr-field/:mrId/attribution`. ROI is null when no field cost was booked. */
export interface MrAttribution {
  from: string;
  to: string;
  calls: number;
  promotions: number;
  orders: number;
  sales: number;
  fieldCost: number;
  salesPerCall: number;
  roi: number | null;
  visitToOrderPercent: number;
}
