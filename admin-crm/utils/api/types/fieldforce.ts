import type { Doctor, MedicalRepresentative, MrSampleStock } from './operations';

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
