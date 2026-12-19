import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';

export type ConsentChannel = 'whatsapp' | 'sms' | 'email';
export type ConsentPartyType = 'Doctor' | 'Customer';
export type MarketingStatus = 'unknown' | 'granted' | 'withdrawn';
export type ServiceStatus = 'allowed' | 'withdrawn';

export interface ConsentRecord {
  _id: string;
  partyType: ConsentPartyType;
  partyId: string;
  channel: ConsentChannel;
  marketingStatus: MarketingStatus;
  serviceStatus: ServiceStatus;
  wordingVersion: string;
  source: string;
  capturedAt: string | null;
  withdrawnAt: string | null;
  notes: string;
}

export interface ConsentUpdate {
  marketingStatus?: MarketingStatus;
  serviceStatus?: ServiceStatus;
  wordingVersion?: string;
  source?: string;
  notes?: string;
}

export type SmsTemplateCategory = 'transactional' | 'service' | 'promotional' | 'otp';
export type SmsTemplateStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface SmsTemplate {
  _id: string;
  name: string;
  body: string;
  templateId: string;
  senderId: string;
  category: SmsTemplateCategory;
  status: SmsTemplateStatus;
  approvedAt: string | null;
  rejectedReason: string;
}

export async function getConsents(this: ApiClient, partyType: ConsentPartyType, partyId: string): Promise<ConsentRecord[]> {
  const res = await this.request(`${API_BASE}/consents/${partyType}/${partyId}`);
  return res.json();
}

export async function setConsent(this: ApiClient, partyType: ConsentPartyType, partyId: string, channel: ConsentChannel, data: ConsentUpdate): Promise<ConsentRecord> {
  const res = await this.request(`${API_BASE}/consents/${partyType}/${partyId}/${channel}`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`consent-${partyId}-${channel}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function getSmsTemplates(this: ApiClient): Promise<SmsTemplate[]> {
  const res = await this.request(`${API_BASE}/sms-templates`);
  return res.json();
}

export interface SmsTemplateInput {
  name: string;
  body: string;
  category: SmsTemplateCategory;
  senderId?: string;
  entityId?: string;
  notes?: string;
}

export async function createSmsTemplate(this: ApiClient, data: SmsTemplateInput): Promise<SmsTemplate> {
  const res = await this.request(`${API_BASE}/sms-templates`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`sms-template-create-${data.name}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function setSmsTemplateStatus(this: ApiClient, name: string, status: SmsTemplateStatus, extra: { templateId?: string; rejectedReason?: string } = {}): Promise<SmsTemplate> {
  const res = await this.request(`${API_BASE}/sms-templates/${encodeURIComponent(name)}/status`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`sms-template-${name}-${status}`) },
    body: JSON.stringify({ status, ...extra }),
  });
  return res.json();
}

export const consentMethods = { getConsents, setConsent, getSmsTemplates, createSmsTemplate, setSmsTemplateStatus };

declare module '../client' {
  interface ApiClient {
    getConsents(partyType: ConsentPartyType, partyId: string): Promise<ConsentRecord[]>;
    setConsent(partyType: ConsentPartyType, partyId: string, channel: ConsentChannel, data: ConsentUpdate): Promise<ConsentRecord>;
    getSmsTemplates(): Promise<SmsTemplate[]>;
    createSmsTemplate(data: SmsTemplateInput): Promise<SmsTemplate>;
    setSmsTemplateStatus(name: string, status: SmsTemplateStatus, extra?: { templateId?: string; rejectedReason?: string }): Promise<SmsTemplate>;
  }
}
