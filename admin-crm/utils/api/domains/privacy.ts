import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';

export type ErasureRequestStatus = 'pending' | 'approved' | 'rejected' | 'executed';
export type ErasurePartyType = 'customer' | 'vendor' | 'doctor' | 'medicalRepresentative' | 'contact' | 'lead';

export interface ErasureRequestRow {
  _id: string;
  partyType: ErasurePartyType;
  partyId: string;
  partyLabel: string;
  requestedVia: 'portal' | 'counter' | 'phone';
  requestedByName: string;
  reason: string;
  status: ErasureRequestStatus;
  requestedAt: string;
  dueAt: string;
  decidedAt: string | null;
  decisionNote: string;
  executedAt: string | null;
}

export async function getErasureRequests(this: ApiClient, status?: ErasureRequestStatus): Promise<ErasureRequestRow[]> {
  const res = await this.request(`${API_BASE}/erasure-requests${status ? `?status=${status}` : ''}`);
  return res.json();
}

export async function decideErasureRequest(this: ApiClient, id: string, approve: boolean, note?: string): Promise<ErasureRequestRow> {
  const res = await this.request(`${API_BASE}/erasure-requests/${id}/decide`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`erasure-decide-${id}-${approve}`) },
    body: JSON.stringify({ approve, note }),
  });
  return res.json();
}

export async function executeErasureRequest(this: ApiClient, id: string): Promise<{ request: ErasureRequestRow }> {
  const res = await this.request(`${API_BASE}/erasure-requests/${id}/execute`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`erasure-execute-${id}`) },
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getErasureRequests(status?: ErasureRequestStatus): Promise<ErasureRequestRow[]>;
    decideErasureRequest(id: string, approve: boolean, note?: string): Promise<ErasureRequestRow>;
    executeErasureRequest(id: string): Promise<{ request: ErasureRequestRow }>;
  }
}

export const privacyMethods = {
  getErasureRequests,
  decideErasureRequest,
  executeErasureRequest,
};
