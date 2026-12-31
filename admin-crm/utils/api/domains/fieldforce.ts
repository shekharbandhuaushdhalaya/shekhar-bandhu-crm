import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type {
  Campaign,
  CampaignPerformance,
  CampaignSpendLine,
  CampaignTotals,
  CommissionPolicy,
  CommissionPolicyInput,
  Doctor,
  DoctorApprovalRequest,
  DoctorEvent,
  DoctorListResult,
  DoctorMatrixRow,
  DoctorNominationResult,
  DoctorRxAnalytics,
  MedicalRepresentative,
  MrAssignment,
  MrDailyLog,
  MrDashboardSummary,
  MrExpense,
  MrSalesPerformance,
  MrSampleIssueResult,
  MrSampleStock,
  MrTransferResult,
  MrVisit,
  DoctorCallHistory,
} from '../types';


// ─── Sample conversions (samples given to a doctor, then the prescription they produced) ───
export type SampleConversionStatus = 'pending' | 'converted' | 'no_conversion';

export type SampleConversionRecord = {
  _id: string;
  mrId: string;
  mrName: string;
  doctorId: string;
  doctorName: string;
  productId: string;
  productName: string;
  samplesQtyGiven: number;
  givenDate: string;
  conversionStatus: SampleConversionStatus;
  resultingInvoiceId?: string | null;
  prescriptionOrderAmount: number;
  convertedAt?: string | null;
};

export type SampleConversionList = {
  records: SampleConversionRecord[];
  /** Records matching the filter, not the size of `records`. */
  total: number;
  totalSamplesGiven: number;
  totalConverted: number;
  conversionRatePercent: number;
  totalPrescriptionRevenue: number;
};

export type SampleConversionInput = {
  mrId: string;
  mrName: string;
  doctorId: string;
  doctorName: string;
  productId: string;
  productName: string;
  samplesQtyGiven: number;
};

export async function getSampleConversions(
  this: ApiClient,
  filters: { mrId?: string; doctorId?: string; status?: SampleConversionStatus } = {},
  page = 1,
  limit = 50,
): Promise<SampleConversionList & { page: number; limit: number; hasMore: boolean }> {
  const params = new URLSearchParams();
  if (filters.mrId) params.set('mrId', filters.mrId);
  if (filters.doctorId) params.set('doctorId', filters.doctorId);
  if (filters.status) params.set('status', filters.status);
  params.set('page', String(page));
  params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/sample-conversions?${params.toString()}`);
  return res.json();
}

export async function createSampleConversion(this: ApiClient, input: SampleConversionInput, idempotencyKey?: string): Promise<SampleConversionRecord> {
  const res = await this.request(`${API_BASE}/sample-conversions`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('sample-conversion-create') },
    body: JSON.stringify(input),
  });
  return res.json();
}

/** Marks the samples converted. The server sets the date and accepts a zero value without complaint. */
export async function convertSample(
  this: ApiClient,
  id: string,
  payload: { resultingInvoiceId?: string; prescriptionOrderAmount?: number } = {},
  idempotencyKey?: string,
): Promise<SampleConversionRecord> {
  const res = await this.request(`${API_BASE}/sample-conversions/${id}/convert`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('sample-conversion-convert') },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// ─── Doctor API Methods ───
export async function getDoctors(this: ApiClient, search?: string, category?: string, assignedMrId?: string, page?: number, limit?: number): Promise<DoctorListResult> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  if (assignedMrId) params.set('assignedMrId', assignedMrId);
  if (page !== undefined && page > 0) params.set('page', page.toString());
  if (limit !== undefined) params.set('limit', limit.toString());
  const res = await this.request(`${API_BASE}/doctors?${params}`);
  return res.json();
}

export async function submitDoctorForApproval(this: ApiClient, data: Partial<Doctor>): Promise<DoctorNominationResult> {
  const res = await this.request(`${API_BASE}/mr-governance/doctors`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('mr-doctor-nomination') }, body: JSON.stringify(data) });
  return res.json();
}

export async function getDoctorApprovalInbox(this: ApiClient): Promise<DoctorApprovalRequest[]> {
  const res = await this.request(`${API_BASE}/mr-governance/approvals`);
  return res.json();
}

export async function getMyDoctorRequests(this: ApiClient): Promise<DoctorApprovalRequest[]> {
  const res = await this.request(`${API_BASE}/mr-governance/my-doctor-requests`);
  return res.json();
}

export async function resubmitDoctorApproval(this: ApiClient, requestId: string, data: Partial<Doctor>): Promise<DoctorApprovalRequest> {
  const res = await this.request(`${API_BASE}/mr-governance/approvals/${requestId}/resubmit`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`doctor-resubmit-${requestId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function decideDoctorApproval(this: ApiClient, requestId: string, decision: 'approve' | 'reject' | 'return', comments = ''): Promise<DoctorApprovalRequest> {
  const res = await this.request(`${API_BASE}/mr-governance/approvals/${requestId}/decision`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`doctor-approval-${requestId}-${decision}`) }, body: JSON.stringify({ decision, comments }) });
  return res.json();
}

export async function reviewDoctorDuplicate(this: ApiClient, requestId: string, outcome: 'distinct' | 'duplicate', comments: string): Promise<DoctorApprovalRequest> {
  const res = await this.request(`${API_BASE}/mr-governance/approvals/${requestId}/duplicate-review`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`doctor-duplicate-${requestId}`) }, body: JSON.stringify({ outcome, comments }) });
  return res.json();
}

export async function getDoctor(this: ApiClient, id: string): Promise<Doctor> {
  const res = await this.request(`${API_BASE}/doctors/${id}`);
  return res.json();
}

export async function getDoctorCalls(this: ApiClient, id: string, page = 1, limit = 50): Promise<DoctorCallHistory> {
  const res = await this.request(`${API_BASE}/doctors/${id}/calls?page=${page}&limit=${limit}`);
  return res.json();
}

export async function createDoctor(this: ApiClient, data: Partial<Doctor>): Promise<Doctor> {
  const res = await this.request(`${API_BASE}/doctors`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('doctor-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateDoctor(this: ApiClient, id: string, data: Partial<Doctor>): Promise<Doctor> {
  const res = await this.request(`${API_BASE}/doctors/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`doctor-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteDoctor(this: ApiClient, id: string): Promise<void> {
  await this.request(`${API_BASE}/doctors/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`doctor-delete-${id}`) } });
}

export async function getDoctorEvents(this: ApiClient): Promise<DoctorEvent[]> {
  const res = await this.request(`${API_BASE}/doctors/events`);
  return res.json();
}

export async function getDoctorMatrix(this: ApiClient, mrId?: string): Promise<DoctorMatrixRow[]> {
  const params = new URLSearchParams();
  if (mrId) params.set('mrId', mrId);
  const res = await this.request(`${API_BASE}/doctors/matrix?${params}`);
  return res.json();
}

export async function getDoctorRxAnalytics(this: ApiClient, id: string): Promise<DoctorRxAnalytics> {
  const res = await this.request(`${API_BASE}/doctors/${id}/rx-analytics`);
  return res.json();
}

export async function getMrSampleStock(this: ApiClient, mrId: string): Promise<MrSampleStock[]> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sample-stock`);
  return res.json();
}

export async function issueMrSampleStock(this: ApiClient, mrId: string, items: { productId: string; qty: number }[]): Promise<MrSampleIssueResult> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sample-stock/issue`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`sample-mr-${mrId}`) },
    body: JSON.stringify({ items })
  });
  return res.json();
}

export async function getMrSalesPerformance(this: ApiClient, mrId: string): Promise<MrSalesPerformance> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sales-performance`);
  return res.json();
}

export async function transferMedicalRep(this: ApiClient, mrId: string, data: { territory?: string; territories?: string[]; reportingTo?: string | null; reason: string; doctorAssignments?: Array<{ doctorId: string; action: 'retain' | 'assign' | 'unassign'; targetMrId?: string }> }): Promise<MrTransferResult> {
  const res = await this.request(`${API_BASE}/mr-governance/mrs/${mrId}/transfer`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-transfer-${mrId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function getMRs(this: ApiClient, search?: string, active?: string, page?: number, limit?: number): Promise<MedicalRepresentative[] | { items: MedicalRepresentative[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (active !== undefined) params.set('active', active);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/medical-reps?${params}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<MedicalRepresentative>(payload, page, limit || 25) : payload;
}

export async function createMR(this: ApiClient, data: Partial<MedicalRepresentative>): Promise<MedicalRepresentative> {
  const res = await this.request(`${API_BASE}/medical-reps`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('mr-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function getMR(this: ApiClient, id: string): Promise<MedicalRepresentative> {
  const res = await this.request(`${API_BASE}/medical-reps/${id}`);
  return res.json();
}

export async function updateMR(this: ApiClient, id: string, data: Partial<MedicalRepresentative>): Promise<MedicalRepresentative> {
  const res = await this.request(`${API_BASE}/medical-reps/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteMR(this: ApiClient, id: string): Promise<void> {
  await this.request(`${API_BASE}/medical-reps/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`mr-delete-${id}`) } });
}

export async function getMrAssignments(this: ApiClient, mrId: string, entityType?: string, active: string = 'true', page?: number, limit?: number): Promise<MrAssignment[] | { items: MrAssignment[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (entityType) params.set('entityType', entityType);
  params.set('active', active);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/assignments?${params}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<MrAssignment>(payload, page, limit || 25) : payload;
}

export async function createMrAssignment(this: ApiClient, mrId: string, data: Partial<MrAssignment>): Promise<MrAssignment> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/assignments`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-assignment-create-${mrId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateMrAssignment(this: ApiClient, id: string, data: Partial<MrAssignment>): Promise<MrAssignment> {
  const res = await this.request(`${API_BASE}/medical-reps/assignments/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-assignment-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function endMrAssignment(this: ApiClient, id: string): Promise<void> {
  await this.request(`${API_BASE}/medical-reps/assignments/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`mr-assignment-delete-${id}`) } });
}

export async function getMrAttendance(this: ApiClient, mrId: string, from?: string, to?: string, page?: number, limit?: number): Promise<MrDailyLog[] | { items: MrDailyLog[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/attendance?${params}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<MrDailyLog>(payload, page, limit || 50) : payload;
}

export async function mrCheckIn(this: ApiClient, mrId: string, data: { latitude?: number; longitude?: number; photo?: string; location?: string; startKmReading?: number }): Promise<MrDailyLog> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/checkin`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-checkin-${mrId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function mrCheckOut(this: ApiClient, mrId: string, data: { latitude?: number; longitude?: number; photo?: string; location?: string; endKmReading?: number }): Promise<MrDailyLog> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/checkout`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-checkout-${mrId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function getMrVisits(this: ApiClient, mrId: string, from?: string, to?: string, page?: number, limit?: number): Promise<MrVisit[] | { items: MrVisit[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/visits?${params}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<MrVisit>(payload, page, limit || 100) : payload;
}

export async function createMrVisit(this: ApiClient, mrId: string, data: Partial<MrVisit>): Promise<MrVisit> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/visits`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-visit-create-${mrId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateMrVisit(this: ApiClient, visitId: string, data: Partial<MrVisit>): Promise<MrVisit> {
  const res = await this.request(`${API_BASE}/medical-reps/visits/${visitId}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-visit-update-${visitId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteMrVisit(this: ApiClient, visitId: string, reason: string): Promise<void> {
  // The server cancels rather than deletes and refuses anything under ten characters, so the
  // check happens here too: a rejected request with no explanation is worse than none.
  if (reason.trim().length < 10) throw new Error('A cancellation reason of at least 10 characters is required');
  await this.request(`${API_BASE}/medical-reps/visits/${visitId}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': createMutationKey(`mr-visit-delete-${visitId}`) },
    body: JSON.stringify({ reason: reason.trim() }),
  });
}

export async function getAllMrVisits(this: ApiClient, mrId?: string, from?: string, to?: string): Promise<MrVisit[]> {
  const params = new URLSearchParams();
  if (mrId) params.set('mrId', mrId);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const res = await this.request(`${API_BASE}/medical-reps/visits/all?${params}`);
  return res.json();
}

export async function getMrExpenses(this: ApiClient, mrId: string, from?: string, to?: string, status?: string, page?: number, limit?: number): Promise<MrExpense[] | { items: MrExpense[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  if (status) params.set('status', status);
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/expenses?${params}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<MrExpense>(payload, page, limit || 100) : payload;
}

export async function createMrExpense(this: ApiClient, mrId: string, data: Partial<MrExpense>): Promise<MrExpense> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/expenses`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-expense-create-${mrId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function approveMrExpense(this: ApiClient, expenseId: string, status: 'approved' | 'rejected', rejectionReason?: string): Promise<MrExpense> {
  const res = await this.request(`${API_BASE}/medical-reps/expenses/${expenseId}/approve`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-expense-approve-${expenseId}`) }, body: JSON.stringify({ status, rejectionReason }) });
  return res.json();
}

export async function reverseMrExpense(this: ApiClient, expenseId: string, reason: string, reference: string): Promise<MrExpense> {
  if (reason.trim().length < 10) throw new Error('A reversal reason of at least 10 characters is required');
  if (reference.trim().length < 4) throw new Error('A finance journal or settlement reference is required');
  const res = await this.request(`${API_BASE}/medical-reps/expenses/${expenseId}/reverse`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`mr-expense-reverse-${expenseId}`) },
    body: JSON.stringify({ reason, reference })
  });
  return res.json();
}

export async function deleteMrExpense(this: ApiClient, expenseId: string, reason: string): Promise<void> {
  if (reason.trim().length < 10) throw new Error('A cancellation reason of at least 10 characters is required');
  await this.request(`${API_BASE}/medical-reps/expenses/${expenseId}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': createMutationKey(`mr-expense-delete-${expenseId}`) },
    body: JSON.stringify({ reason })
  });
}

export async function getAllMrExpenses(this: ApiClient, from?: string, to?: string, status?: string): Promise<MrExpense[]> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (status) params.set('status', status);
  const res = await this.request(`${API_BASE}/medical-reps/expenses/all?${params}`);
  return res.json();
}

export async function getMrDashboard(this: ApiClient, from?: string, to?: string, mrId?: string): Promise<MrDashboardSummary> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (mrId) params.set('mrId', mrId);
  const res = await this.request(`${API_BASE}/medical-reps/dashboard/summary?${params}`);
  return res.json();
}


// ─── Campaigns ───
export async function getCampaigns(this: ApiClient, search?: string, status?: string, platform?: string): Promise<Campaign[]>;
export async function getCampaigns(this: ApiClient, search: string | undefined, status: string | undefined, platform: string | undefined, page: number, limit: number): Promise<{ items: Campaign[]; total: number; page: number; limit: number; totalPages: number; totals?: CampaignTotals }>;
export async function getCampaigns(this: ApiClient, search?: string, status?: string, platform?: string, page?: number, limit?: number): Promise<Campaign[] | { items: Campaign[]; total: number; page: number; limit: number; totalPages: number; totals?: CampaignTotals }> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (platform) params.set('platform', platform);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/campaigns${query}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<Campaign>(payload, page, limit || 50) : payload;
}

export async function getCampaignAnalytics(this: ApiClient): Promise<CampaignPerformance> {
  const res = await this.request(`${API_BASE}/campaigns/analytics`);
  return res.json();
}

export async function getCampaign(this: ApiClient, id: string): Promise<Campaign> {
  const res = await this.request(`${API_BASE}/campaigns/${id}`);
  return res.json();
}

export async function createCampaign(this: ApiClient, data: Partial<Campaign>): Promise<Campaign> {
  const res = await this.request(`${API_BASE}/campaigns`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey('campaign-create') }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function updateCampaign(this: ApiClient, id: string, data: Partial<Campaign>): Promise<Campaign> {
  const res = await this.request(`${API_BASE}/campaigns/${id}`, {
    method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`campaign-update-${id}`) }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function launchCampaign(this: ApiClient, id: string): Promise<Campaign> {
  const res = await this.request(`${API_BASE}/campaigns/${id}/launch`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-launch-${id}`) } });
  return res.json();
}

export async function pauseCampaign(this: ApiClient, id: string): Promise<Campaign> {
  const res = await this.request(`${API_BASE}/campaigns/${id}/pause`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-pause-${id}`) } });
  return res.json();
}

export async function completeCampaign(this: ApiClient, id: string): Promise<Campaign> {
  const res = await this.request(`${API_BASE}/campaigns/${id}/complete`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-complete-${id}`) } });
  return res.json();
}

export async function getCampaignSpend(this: ApiClient, id: string): Promise<{ lines: CampaignSpendLine[]; totalSpent: number }> {
  const res = await this.request(`${API_BASE}/campaigns/${id}/spend`);
  return res.json();
}

export async function recordCampaignSpend(
  this: ApiClient,
  id: string,
  data: { amount: number; date?: string; vendorName?: string; paymentMode?: CampaignSpendLine['paymentMode']; reference?: string; notes?: string }
): Promise<{ spend: CampaignSpendLine; totalSpent: number }> {
  const res = await this.request(`${API_BASE}/campaigns/${id}/spend`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-spend-${id}`) }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function deleteCampaign(this: ApiClient, id: string): Promise<void> {
  await this.request(`${API_BASE}/campaigns/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`campaign-delete-${id}`) } });
}

// ─── Commission policies (maker-checker) ───
// A policy version is proposed by one operator and only becomes payable when a different
// operator approves it, so the client never needs to send an approver identity.
export async function getCommissionPolicies(this: ApiClient): Promise<CommissionPolicy[]> {
  const res = await this.request(`${API_BASE}/mr-incentives/commission-policies`);
  const body = await res.json();
  return Array.isArray(body) ? body : (body.policies || []);
}

export async function createCommissionPolicy(this: ApiClient, data: CommissionPolicyInput): Promise<{ policy: CommissionPolicy; message: string }> {
  const res = await this.request(`${API_BASE}/mr-incentives/commission-policies`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('commission-policy-create') },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function approveCommissionPolicy(this: ApiClient, id: string): Promise<{ policy: CommissionPolicy; message: string }> {
  const res = await this.request(`${API_BASE}/mr-incentives/commission-policies/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`commission-policy-approve-${id}`) },
  });
  return res.json();
}

export async function rejectCommissionPolicy(this: ApiClient, id: string, reason: string): Promise<{ policy: CommissionPolicy; message: string }> {
  const res = await this.request(`${API_BASE}/mr-incentives/commission-policies/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`commission-policy-reject-${id}`) },
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getDoctors(search?: string, category?: string, assignedMrId?: string, page?: number, limit?: number): Promise<DoctorListResult>;
    submitDoctorForApproval(data: Partial<Doctor>): Promise<DoctorNominationResult>;
    getDoctorApprovalInbox(): Promise<DoctorApprovalRequest[]>;
    getMyDoctorRequests(): Promise<DoctorApprovalRequest[]>;
    resubmitDoctorApproval(requestId: string, data: Partial<Doctor>): Promise<DoctorApprovalRequest>;
    decideDoctorApproval(requestId: string, decision: 'approve' | 'reject' | 'return', comments?: string): Promise<DoctorApprovalRequest>;
    reviewDoctorDuplicate(requestId: string, outcome: 'distinct' | 'duplicate', comments: string): Promise<DoctorApprovalRequest>;
    getDoctor(id: string): Promise<Doctor>;
    getDoctorCalls(id: string, page?: number, limit?: number): Promise<DoctorCallHistory>;
    createDoctor(data: Partial<Doctor>): Promise<Doctor>;
    updateDoctor(id: string, data: Partial<Doctor>): Promise<Doctor>;
    deleteDoctor(id: string): Promise<void>;
    getDoctorEvents(): Promise<DoctorEvent[]>;
    getDoctorMatrix(mrId?: string): Promise<DoctorMatrixRow[]>;
    getDoctorRxAnalytics(id: string): Promise<DoctorRxAnalytics>;
    getMrSampleStock(mrId: string): Promise<MrSampleStock[]>;
    issueMrSampleStock(mrId: string, items: { productId: string; qty: number }[]): Promise<MrSampleIssueResult>;
    getMrSalesPerformance(mrId: string): Promise<MrSalesPerformance>;
    getCommissionPolicies(): Promise<CommissionPolicy[]>;
    createCommissionPolicy(data: CommissionPolicyInput): Promise<{ policy: CommissionPolicy; message: string }>;
    approveCommissionPolicy(id: string): Promise<{ policy: CommissionPolicy; message: string }>;
    rejectCommissionPolicy(id: string, reason: string): Promise<{ policy: CommissionPolicy; message: string }>;
    transferMedicalRep(mrId: string, data: { territory?: string; territories?: string[]; reportingTo?: string | null; reason: string; doctorAssignments?: Array<{ doctorId: string; action: 'retain' | 'assign' | 'unassign'; targetMrId?: string }> }): Promise<MrTransferResult>;
    getSampleConversions(filters?: { mrId?: string; doctorId?: string; status?: SampleConversionStatus }, page?: number, limit?: number): Promise<SampleConversionList & { page: number; limit: number; hasMore: boolean }>;
    createSampleConversion(input: SampleConversionInput, idempotencyKey?: string): Promise<SampleConversionRecord>;
    convertSample(id: string, payload?: { resultingInvoiceId?: string; prescriptionOrderAmount?: number }, idempotencyKey?: string): Promise<SampleConversionRecord>;
    getMRs(search?: string, active?: string, page?: number, limit?: number): Promise<MedicalRepresentative[] | { items: MedicalRepresentative[]; total: number; page: number; limit: number; totalPages: number }>;
    createMR(data: Partial<MedicalRepresentative>): Promise<MedicalRepresentative>;
    getMR(id: string): Promise<MedicalRepresentative>;
    updateMR(id: string, data: Partial<MedicalRepresentative>): Promise<MedicalRepresentative>;
    deleteMR(id: string): Promise<void>;
    getMrAssignments(mrId: string, entityType?: string, active?: string, page?: number, limit?: number): Promise<MrAssignment[] | { items: MrAssignment[]; total: number; page: number; limit: number; totalPages: number }>;
    createMrAssignment(mrId: string, data: Partial<MrAssignment>): Promise<MrAssignment>;
    updateMrAssignment(id: string, data: Partial<MrAssignment>): Promise<MrAssignment>;
    endMrAssignment(id: string): Promise<void>;
    getMrAttendance(mrId: string, from?: string, to?: string, page?: number, limit?: number): Promise<MrDailyLog[] | { items: MrDailyLog[]; total: number; page: number; limit: number; totalPages: number }>;
    mrCheckIn(mrId: string, data: { latitude?: number; longitude?: number; photo?: string; location?: string; startKmReading?: number }): Promise<MrDailyLog>;
    mrCheckOut(mrId: string, data: { latitude?: number; longitude?: number; photo?: string; location?: string; endKmReading?: number }): Promise<MrDailyLog>;
    getMrVisits(mrId: string, from?: string, to?: string, page?: number, limit?: number): Promise<MrVisit[] | { items: MrVisit[]; total: number; page: number; limit: number; totalPages: number }>;
    createMrVisit(mrId: string, data: Partial<MrVisit>): Promise<MrVisit>;
    updateMrVisit(visitId: string, data: Partial<MrVisit>): Promise<MrVisit>;
    deleteMrVisit(visitId: string, reason: string): Promise<void>;
    getAllMrVisits(mrId?: string, from?: string, to?: string): Promise<MrVisit[]>;
    getMrExpenses(mrId: string, from?: string, to?: string, status?: string, page?: number, limit?: number): Promise<MrExpense[] | { items: MrExpense[]; total: number; page: number; limit: number; totalPages: number }>;
    createMrExpense(mrId: string, data: Partial<MrExpense>): Promise<MrExpense>;
    approveMrExpense(expenseId: string, status: 'approved' | 'rejected', rejectionReason?: string): Promise<MrExpense>;
    reverseMrExpense(expenseId: string, reason: string, reference: string): Promise<MrExpense>;
    deleteMrExpense(expenseId: string, reason: string): Promise<void>;
    getAllMrExpenses(from?: string, to?: string, status?: string): Promise<MrExpense[]>;
    getMrDashboard(from?: string, to?: string, mrId?: string): Promise<MrDashboardSummary>;
    getCampaigns(search?: string, status?: string, platform?: string): Promise<Campaign[]>;
    getCampaigns(search: string | undefined, status: string | undefined, platform: string | undefined, page: number, limit: number): Promise<{ items: Campaign[]; total: number; page: number; limit: number; totalPages: number; totals?: CampaignTotals }>;
    getCampaigns(search?: string, status?: string, platform?: string, page?: number, limit?: number): Promise<Campaign[] | { items: Campaign[]; total: number; page: number; limit: number; totalPages: number; totals?: CampaignTotals }>;
    getCampaignAnalytics(): Promise<CampaignPerformance>;
    getCampaign(id: string): Promise<Campaign>;
    createCampaign(data: Partial<Campaign>): Promise<Campaign>;
    updateCampaign(id: string, data: Partial<Campaign>): Promise<Campaign>;
    launchCampaign(id: string): Promise<Campaign>;
    pauseCampaign(id: string): Promise<Campaign>;
    completeCampaign(id: string): Promise<Campaign>;
    getCampaignSpend(id: string): Promise<{ lines: CampaignSpendLine[]; totalSpent: number }>;
    recordCampaignSpend(id: string, data: { amount: number; date?: string; vendorName?: string; paymentMode?: CampaignSpendLine['paymentMode']; reference?: string; notes?: string }): Promise<{ spend: CampaignSpendLine; totalSpent: number }>;
    deleteCampaign(id: string): Promise<void>;
  }
}

export const fieldforceMethods = {
  getSampleConversions,
  createSampleConversion,
  convertSample,
  getCampaignSpend,
  recordCampaignSpend,
  getDoctors,
  submitDoctorForApproval,
  getDoctorApprovalInbox,
  getMyDoctorRequests,
  resubmitDoctorApproval,
  decideDoctorApproval,
  reviewDoctorDuplicate,
  getDoctor,
  getDoctorCalls,
  createDoctor,
  updateDoctor,
  deleteDoctor,
  getDoctorEvents,
  getDoctorMatrix,
  getDoctorRxAnalytics,
  getMrSampleStock,
  issueMrSampleStock,
  getMrSalesPerformance,
  getCommissionPolicies,
  createCommissionPolicy,
  approveCommissionPolicy,
  rejectCommissionPolicy,
  transferMedicalRep,
  getMRs,
  createMR,
  getMR,
  updateMR,
  deleteMR,
  getMrAssignments,
  createMrAssignment,
  updateMrAssignment,
  endMrAssignment,
  getMrAttendance,
  mrCheckIn,
  mrCheckOut,
  getMrVisits,
  createMrVisit,
  updateMrVisit,
  deleteMrVisit,
  getAllMrVisits,
  getMrExpenses,
  createMrExpense,
  approveMrExpense,
  reverseMrExpense,
  deleteMrExpense,
  getAllMrExpenses,
  getMrDashboard,
  getCampaigns,
  getCampaignAnalytics,
  getCampaign,
  createCampaign,
  updateCampaign,
  launchCampaign,
  pauseCampaign,
  completeCampaign,
  deleteCampaign,
};
