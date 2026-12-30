import { authStorage } from '../../storage';
import { Platform } from 'react-native';
import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type { Activity, Contact, ContactSummary, Paginated, Task, DashboardStats, DashboardSummary, DashboardFinancials, Customer, Vendor, Product, ProductQuery, Order, AiAnalyticsAnswer, SupplierScorecardResponse, SocialAccount, SocialPublishError, SocialPublishResult, DocumentAttachment, OrderUpdatePayload, ManuallyAssignableOrderStatus, VendorActivityTimeline } from '../types';
import * as appEvents from '../../../utils/appEvents';
import { logger } from '../../logger';


// --- Contacts ---
export async function getContacts(this: ApiClient, search = '', stage = 'all', page?: number, limit?: number): Promise<Contact[] | (Paginated<Contact> & { summary: ContactSummary })> {
  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (stage && stage !== 'all') params.append('stage', stage);
  if (page !== undefined) params.append('page', page.toString());
  if (limit !== undefined) params.append('limit', limit.toString());
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/contacts${query}`);
  const payload = await res.json();
  if (page === undefined || !Array.isArray(payload)) return payload;
  const normalized = normalizePaginatedArray<Contact>(payload, page, limit || 50);
  const byStage: Record<string, { count: number; dealValue: number }> = {};
  (payload as Contact[]).forEach((contact) => {
    const stage = String(contact.stage || 'new');
    if (!byStage[stage]) byStage[stage] = { count: 0, dealValue: 0 };
    byStage[stage].count += 1;
    byStage[stage].dealValue += Number(contact.dealValue || 0);
  });
  const totalPipeline = Object.entries(byStage).reduce((sum, [stage, value]) => sum + (stage !== 'won' && stage !== 'lost' ? value.dealValue : 0), 0);
  return {
    data: normalized.items,
    total: normalized.total,
    page: normalized.page,
    limit: normalized.limit,
    totalPages: normalized.totalPages,
    summary: { totalLeads: normalized.total, totalPipeline, wonTotal: byStage.won?.dealValue || 0, byStage },
  };
}

export async function getContact(this: ApiClient, id: string): Promise<Contact | null> {
  const res = await this.request(`${API_BASE}/contacts/${id}`);
  return res.json();
}

export async function createContact(this: ApiClient, data: Partial<Contact>): Promise<Contact> {
  const res = await this.request(`${API_BASE}/contacts`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('contact-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateContactStage(this: ApiClient, id: string, stage: string): Promise<Contact> {
  const res = await this.request(`${API_BASE}/contacts/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`contact-update-${id}`) }, body: JSON.stringify({ stage }) });
  return res.json();
}

export async function logInteraction(this: ApiClient, id: string, type: string, note: string): Promise<Contact> {
  const res = await this.request(`${API_BASE}/contacts/${id}/interactions`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`contact-interaction-${id}`) }, body: JSON.stringify({ type, note }) });
  return res.json();
}

export async function deleteContact(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/contacts/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`contact-delete-${id}`) } });
  return res.ok;
}


// --- Tasks ---
export async function getTasks(this: ApiClient, filter = 'all'): Promise<Task[]> {
  const res = await this.request(`${API_BASE}/tasks?filter=${filter}`);
  return res.json();
}

export async function createTask(this: ApiClient, data: Partial<Task>): Promise<Task> {
  const res = await this.request(`${API_BASE}/tasks`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('task-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function toggleTask(this: ApiClient, id: string): Promise<Task> {
  const res = await this.request(`${API_BASE}/tasks/${id}/toggle`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`task-toggle-${id}`) } });
  return res.json();
}

export async function deleteTask(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/tasks/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`task-delete-${id}`) } });
  return res.ok;
}


// --- Dashboard ---
export async function getStats(this: ApiClient): Promise<DashboardStats> {
  const res = await this.request(`${API_BASE}/dashboard/stats`);
  return res.json();
}

export async function getDashboardSummary(this: ApiClient): Promise<DashboardSummary> {
  const res = await this.request(`${API_BASE}/dashboard/summary`);
  return res.json();
}

export async function getDashboardFinancials(
  this: ApiClient,
  range: DashboardFinancials['range']['id'],
  fy?: number,
): Promise<DashboardFinancials> {
  const params = new URLSearchParams({ range });
  if (fy !== undefined) params.set('fy', String(fy));
  const res = await this.request(`${API_BASE}/dashboard/financials?${params.toString()}`);
  return res.json();
}

export async function getActivities(this: ApiClient): Promise<Activity[]> {
  const res = await this.request(`${API_BASE}/dashboard/activities`);
  return res.json();
}

export async function askAiAnalytics(this: ApiClient, prompt: string): Promise<AiAnalyticsAnswer> {
  const res = await this.request(`${API_BASE}/analytics/ask`, { method: "POST", body: JSON.stringify({ prompt }) });
  return res.json();
}



// --- Customers ---
export async function getCustomers(this: ApiClient, search = '', mode = 'all', page?: number, limit?: number, segment: 'all' | 'b2c' | 'b2b' | 'doctor' = 'all'): Promise<Customer[] | Paginated<Customer>> {
  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (mode && mode !== 'all') params.append('mode', mode);
  if (segment) params.append('segment', segment);
  if (page !== undefined) params.append('page', page.toString());
  if (limit !== undefined) params.append('limit', limit.toString());
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/customers${query}`);
  return res.json();
}

export async function createCustomer(this: ApiClient, data: Partial<Customer>): Promise<Customer> {
  const res = await this.request(`${API_BASE}/customers`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('customer-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateCustomer(this: ApiClient, id: string, data: Partial<Customer>): Promise<Customer> {
  const res = await this.request(`${API_BASE}/customers/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`customer-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteCustomer(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/customers/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`customer-delete-${id}`) } });
  return res.ok;
}


// --- Vendors ---
export async function getVendors(this: ApiClient, search = '', page?: number, limit?: number): Promise<Vendor[] | Paginated<Vendor>> {
  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (page !== undefined) params.append('page', page.toString());
  if (limit !== undefined) params.append('limit', limit.toString());
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/vendors${query}`);
  return res.json();
}

export async function createVendor(this: ApiClient, data: Partial<Vendor>): Promise<Vendor> {
  const res = await this.request(`${API_BASE}/vendors`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('vendor-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateVendor(this: ApiClient, id: string, data: Partial<Vendor>): Promise<Vendor> {
  const res = await this.request(`${API_BASE}/vendors/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`vendor-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteVendor(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/vendors/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`vendor-delete-${id}`) } });
  return res.ok;
}

export async function getVendorActivityTimeline(this: ApiClient, vendorId: string): Promise<VendorActivityTimeline> {
  const res = await this.request(`${API_BASE}/purchase-orders/vendor-activity/${encodeURIComponent(vendorId)}`);
  return res.json();
}

export async function getSupplierScorecard(this: ApiClient, id: string): Promise<SupplierScorecardResponse> {
  const res = await this.request(`${API_BASE}/purchase-orders/supplier-scorecards/${id}`);
  return res.json();
}

export async function verifyGSTIN(this: ApiClient, gstin: string): Promise<{ companyName: string; billingAddress: string; state: string; placeOfSupply: string }> {
  const res = await this.request(`${API_BASE}/parties/verify-gstin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ gstin })
  });
  return res.json();
}


// --- Products ---
export async function getProducts(this: ApiClient, search = '', vendorId: string | number = '', page?: number, limit?: number): Promise<Product[] | Paginated<Product>> {
  let actualVendorId = '';
  let actualPage = page;
  let actualLimit = limit;
  if (typeof vendorId === 'number') {
    actualLimit = page;
    actualPage = vendorId;
    actualVendorId = '';
  } else {
    actualVendorId = vendorId;
  }

  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (actualVendorId) params.append('vendorId', actualVendorId);
  if (actualPage !== undefined) params.append('page', actualPage.toString());
  if (actualLimit !== undefined) params.append('limit', actualLimit.toString());
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/products${query}`);
  const payload = await res.json();
  if (actualPage === undefined || !Array.isArray(payload)) return payload;
  const safePage = Math.max(1, actualPage);
  const safeLimit = Math.max(1, actualLimit || 50);
  const total = payload.length;
  const startIndex = (safePage - 1) * safeLimit;
  return { data: payload.slice(startIndex, startIndex + safeLimit), total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
}

export async function createProduct(this: ApiClient, data: Partial<Product>): Promise<Product> {
  const res = await this.request(`${API_BASE}/products`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('product-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateProduct(this: ApiClient, id: string, data: Partial<Product>): Promise<Product> {
  const res = await this.request(`${API_BASE}/products/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`product-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteProduct(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/products/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`product-delete-${id}`) } });
  return res.ok;
}

export async function updateProductPricing(this: ApiClient, id: string, data: { price?: number; discount?: number; discountLabel?: string; websitePromoActive?: boolean }): Promise<Product> {
  const res = await this.request(`${API_BASE}/products/${id}/pricing`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`product-pricing-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function uploadProductImage(this: ApiClient, id: string, imageUri: string): Promise<Product> {
  const formData = new FormData();
  let cleanFilename = 'image.jpg';
  let mimeType = 'image/jpeg';

  if (imageUri.startsWith('data:')) {
    const match = imageUri.match(/^data:(image\/[a-zA-Z+.-]+);base64,/);
    if (match) {
      mimeType = match[1];
      const ext = mimeType.split('/')[1] || 'jpg';
      cleanFilename = `image.${ext}`;
    }
  } else {
    const filename = imageUri.split('/').pop() || 'image.jpg';
    cleanFilename = filename.split('?')[0];
    const ext = cleanFilename.split('.').pop() || 'jpg';
    mimeType = `image/${ext.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
  }

  if (Platform.OS === 'web') {
    const response = await fetch(imageUri);
    const blob = await response.blob();
    formData.append('image', blob, cleanFilename);
  } else {
    // Native React Native format
    formData.append('image', {
      uri: imageUri,
      name: cleanFilename,
      type: mimeType,
    } as unknown as Blob);
  }

  const headers: Record<string, string> = {};
  if (!this.authToken) {
    try { this.authToken = await authStorage.getItem('vp_crm_token'); } catch { }
  }
  if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;

  this.activeRequests++;
  appEvents.emit('global_loader', { isLoading: true });

  try {
    const res = await fetch(`${API_BASE}/products/${id}/image`, {
      method: 'POST',
      body: formData,
      headers
    });
    if (!res.ok) {
      let errMsg = 'API Error';
      try {
        const errData = await res.json();
        errMsg = errData.error || errData.message || res.statusText;
          if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
      } catch { errMsg = res.statusText; }
      throw new Error(errMsg);
    }
    return await res.json();
  } finally {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    appEvents.emit('global_loader', { isLoading: this.activeRequests > 0 });
  }
}

export async function appendProductImage(this: ApiClient, id: string, imageUri: string): Promise<Product> {
  const formData = new FormData();
  let cleanFilename = 'image.jpg';
  let mimeType = 'image/jpeg';

  if (imageUri.startsWith('data:')) {
    const match = imageUri.match(/^data:(image\/[a-zA-Z+.-]+);base64,/);
    if (match) {
      mimeType = match[1];
      const ext = mimeType.split('/')[1] || 'jpg';
      cleanFilename = `image.${ext}`;
    }
  } else {
    const filename = imageUri.split('/').pop() || 'image.jpg';
    cleanFilename = filename.split('?')[0];
    const ext = cleanFilename.split('.').pop() || 'jpg';
    mimeType = `image/${ext.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
  }

  if (Platform.OS === 'web') {
    const response = await fetch(imageUri);
    const blob = await response.blob();
    formData.append('image', blob, cleanFilename);
  } else {
    // Native React Native format
    formData.append('image', {
      uri: imageUri,
      name: cleanFilename,
      type: mimeType,
    } as unknown as Blob);
  }

  const headers: Record<string, string> = {};
  if (!this.authToken) {
    try { this.authToken = await authStorage.getItem('vp_crm_token'); } catch { }
  }
  if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;

  this.activeRequests++;
  appEvents.emit('global_loader', { isLoading: true });

  try {
    const res = await fetch(`${API_BASE}/products/${id}/image/append`, {
      method: 'POST',
      body: formData,
      headers
    });
    if (!res.ok) {
      let errMsg = 'API Error';
      try {
        const errData = await res.json();
        errMsg = errData.error || errData.message || res.statusText;
          if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
      } catch { errMsg = res.statusText; }
      throw new Error(errMsg);
    }
    return await res.json();
  } finally {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    appEvents.emit('global_loader', { isLoading: this.activeRequests > 0 });
  }
}

export async function deleteProductImage(this: ApiClient, id: string, imageUrl: string): Promise<Product> {
  const res = await this.request(`${API_BASE}/products/${id}/image/delete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': createMutationKey(`product-image-delete-${id}`)
    },
    body: JSON.stringify({ imageUrl })
  });
  return res.json();
}


// --- Social Media Integration ---
export async function getSocialAccounts(this: ApiClient): Promise<SocialAccount[]> {
  const res = await this.request(`${API_BASE}/social/accounts`);
  return res.json();
}

export async function getSocialAuthUrl(this: ApiClient): Promise<{ url: string }> {
  const res = await this.request(`${API_BASE}/social/auth-url`);
  return res.json();
}

export async function disconnectSocialAccount(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/social/accounts/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`social-account-disconnect-${id}`) } });
  return res.ok;
}

export async function publishSocialPost(this: ApiClient, platforms: string[], text: string, imageUrl?: string): Promise<{ results: SocialPublishResult[]; errors: SocialPublishError[] }> {
  const res = await this.request(`${API_BASE}/social/publish`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('social-publish') },
    body: JSON.stringify({ platforms, text, imageUrl }),
  });
  return res.json();
}


// --- Product Queries ---
export async function getQueries(this: ApiClient): Promise<ProductQuery[]>;
export async function getQueries(this: ApiClient, page: number, limit: number, search?: string, status?: string): Promise<{ items: ProductQuery[]; total: number; page: number; limit: number; totalPages: number; statusCounts: Record<string, number> }>;
export async function getQueries(this: ApiClient, page?: number, limit?: number, search?: string, status?: string): Promise<ProductQuery[] | { items: ProductQuery[]; total: number; page: number; limit: number; totalPages: number; statusCounts: Record<string, number> }> {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/queries${query}`);
  const payload = await res.json();
  if (page === undefined || !Array.isArray(payload)) return payload;
  const needle = (search || '').trim().toLowerCase();
  const rows = payload as ProductQuery[];
  const searched = rows.filter((item) => !needle || [item.name, item.email, item.phone, item.productName, item.query].some(value => String(value || '').toLowerCase().includes(needle)));
  const statusCounts: Record<string, number> = { all: searched.length, pending: 0, contacted: 0, converted: 0, closed: 0 };
  searched.forEach((item) => { if (typeof item.status === 'string' && item.status in statusCounts) statusCounts[item.status] += 1; });
  const filtered = status && status !== 'all' ? searched.filter((item) => item.status === status) : searched;
  return { ...normalizePaginatedArray<ProductQuery>(filtered, page, limit || 50), statusCounts };
}

export async function updateQueryStatus(this: ApiClient, id: string, status: string): Promise<ProductQuery> {
  const res = await this.request(`${API_BASE}/queries/${id}/status`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`product-query-status-${id}`) },
    body: JSON.stringify({ status })
  });
  return res.json();
}

export async function convertQueryToLead(this: ApiClient, id: string): Promise<{ message: string; lead: Contact; query: ProductQuery }> {
  const res = await this.request(`${API_BASE}/queries/${id}/convert`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`product-query-convert-${id}`) }
  });
  return res.json();
}


// --- E-commerce Orders ---
export async function getOrders(this: ApiClient, page?: number, limit?: number, customerId?: string, status?: string): Promise<Order[] | Paginated<Order>> {
  const params = new URLSearchParams();
  if (page !== undefined) params.append('page', page.toString());
  if (limit !== undefined) params.append('limit', limit.toString());
  if (customerId) params.append('customerId', customerId);
  if (status) params.append('status', status);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/orders${query}`);
  return res.json();
}

export async function updateOrderStatus(this: ApiClient, id: string, status: ManuallyAssignableOrderStatus): Promise<Order> {
  const res = await this.request(`${API_BASE}/orders/${id}/status`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`order-status-${id}`) },
    body: JSON.stringify({ status })
  });
  return res.json();
}

export async function cancelOrder(this: ApiClient, id: string): Promise<Order> {
  const res = await this.request(`${API_BASE}/orders/${id}/cancel`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`order-cancel-${id}`) },
    body: JSON.stringify({})
  });
  const data = await res.json();
  return data.order ?? data;
}

export async function updateOrderDetails(this: ApiClient, id: string, data: OrderUpdatePayload): Promise<Order> {
  const res = await this.request(`${API_BASE}/orders/${id}`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`order-update-${id}`) },
    body: JSON.stringify(data)
  });
  return res.json();
}

// --- Leads ---
export async function getLeads(this: ApiClient, search = '', stage = 'all', page?: number, limit?: number): Promise<Contact[] | Paginated<Contact>> {
  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (stage && stage !== 'all') params.append('stage', stage);
  if (page !== undefined) params.append('page', page.toString());
  if (limit !== undefined) params.append('limit', limit.toString());
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/leads${query}`);
  return res.json();
}

export async function uploadFile(this: ApiClient, fileUri: string, filename = 'document.pdf'): Promise<{ name: string, url: string }> {
  let processedUri = fileUri;

// Client-side image compression on web
  if (Platform.OS === 'web' && fileUri.startsWith('data:image/')) {
    try {
      processedUri = await new Promise<string>((resolve) => {
        const img = new Image();
        img.src = fileUri;
        img.onload = () => {
          let width = img.width;
          let height = img.height;
          const maxWidth = 1600;
          const maxHeight = 1600;

          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(fileUri);

          ctx.drawImage(img, 0, 0, width, height);
          // Downscale and compress image to 70% quality JPEG
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.onerror = () => resolve(fileUri);
      });
    } catch (e) {
      logger.warn('Failed to compress image client-side:', e);
    }
  }

  const formData = new FormData();
  let cleanFilename = filename;
  let mimeType = 'application/pdf';

  if (processedUri.startsWith('data:')) {
    const match = processedUri.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-+.]+);base64,/);
    if (match) {
      mimeType = match[1];
      const ext = mimeType.split('/')[1] || 'pdf';
      cleanFilename = filename.endsWith('.pdf') ? `document.${ext}` : filename;
    }
  } else {
    const fname = processedUri.split('/').pop() || filename;
    cleanFilename = fname.split('?')[0];
    const ext = cleanFilename.split('.').pop() || 'pdf';
    mimeType = ext.toLowerCase() === 'pdf' ? 'application/pdf' : `image/${ext.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
  }

  if (Platform.OS === 'web') {
    const response = await fetch(processedUri);
    const blob = await response.blob();
    formData.append('file', blob, cleanFilename);
  } else {
    formData.append('file', {
      uri: processedUri,
      name: cleanFilename,
      type: mimeType,
    } as unknown as Blob);
  }

  const headers: Record<string, string> = {};
  if (!this.authToken) {
    try { this.authToken = await authStorage.getItem('vp_crm_token'); } catch { }
  }
  if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;

  this.activeRequests++;
  appEvents.emit('global_loader', { isLoading: true });

  try {
    const res = await fetch(`${API_BASE}/system/upload`, {
      method: 'POST',
      body: formData,
      headers
    });
    if (!res.ok) {
      let errMsg = 'File upload failed';
      try {
        const errData = await res.json();
        errMsg = errData.error || errData.message || res.statusText;
          if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
      } catch { errMsg = res.statusText; }
      throw new Error(errMsg);
    }
    return await res.json();
  } finally {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    appEvents.emit('global_loader', { isLoading: this.activeRequests > 0 });
  }
}

export async function addDocument<T = unknown>(this: ApiClient, type: 'batch' | 'invoice' | 'challan', id: string, doc: DocumentAttachment): Promise<T> {
  const route = type === 'batch' ? 'batch-productions' : type === 'invoice' ? 'invoices' : 'challans';
  const res = await this.request(`${API_BASE}/${route}/${id}/documents`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey(`document-add-${type}-${id}`) },
    body: JSON.stringify(doc)
  });
  return res.json();
}

export async function deleteDocument<T = unknown>(this: ApiClient, type: 'batch' | 'invoice' | 'challan', id: string, url: string): Promise<T> {
  const route = type === 'batch' ? 'batch-productions' : type === 'invoice' ? 'invoices' : 'challans';
  const res = await this.request(`${API_BASE}/${route}/${id}/documents`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey(`document-delete-${type}-${id}`) },
    body: JSON.stringify({ url })
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getContacts(search?: string, stage?: string, page?: number, limit?: number): Promise<Contact[] | (Paginated<Contact> & { summary: ContactSummary })>;
    getContact(id: string): Promise<Contact | null>;
    createContact(data: Partial<Contact>): Promise<Contact>;
    updateContactStage(id: string, stage: string): Promise<Contact>;
    logInteraction(id: string, type: string, note: string): Promise<Contact>;
    deleteContact(id: string): Promise<boolean>;
    getTasks(filter?: string): Promise<Task[]>;
    createTask(data: Partial<Task>): Promise<Task>;
    toggleTask(id: string): Promise<Task>;
    deleteTask(id: string): Promise<boolean>;
    getStats(): Promise<DashboardStats>;
    getDashboardSummary(): Promise<DashboardSummary>;
    getDashboardFinancials(range: DashboardFinancials['range']['id'], fy?: number): Promise<DashboardFinancials>;
    getActivities(): Promise<Activity[]>;
    askAiAnalytics(prompt: string): Promise<AiAnalyticsAnswer>;
    getCustomers(search?: string, mode?: string, page?: number, limit?: number, segment?: 'all' | 'b2c' | 'b2b' | 'doctor'): Promise<Customer[] | Paginated<Customer>>;
    createCustomer(data: Partial<Customer>): Promise<Customer>;
    updateCustomer(id: string, data: Partial<Customer>): Promise<Customer>;
    deleteCustomer(id: string): Promise<boolean>;
    getVendors(search?: string, page?: number, limit?: number): Promise<Vendor[] | Paginated<Vendor>>;
    createVendor(data: Partial<Vendor>): Promise<Vendor>;
    updateVendor(id: string, data: Partial<Vendor>): Promise<Vendor>;
    deleteVendor(id: string): Promise<boolean>;
    getVendorActivityTimeline(vendorId: string): Promise<VendorActivityTimeline>;
    getSupplierScorecard(id: string): Promise<SupplierScorecardResponse>;
    verifyGSTIN(gstin: string): Promise<{ companyName: string; billingAddress: string; state: string; placeOfSupply: string }>;
    getProducts(search?: string, vendorId?: string | number, page?: number, limit?: number): Promise<Product[] | Paginated<Product>>;
    createProduct(data: Partial<Product>): Promise<Product>;
    updateProduct(id: string, data: Partial<Product>): Promise<Product>;
    deleteProduct(id: string): Promise<boolean>;
    updateProductPricing(id: string, data: { price?: number; discount?: number; discountLabel?: string; websitePromoActive?: boolean }): Promise<Product>;
    uploadProductImage(id: string, imageUri: string): Promise<Product>;
    appendProductImage(id: string, imageUri: string): Promise<Product>;
    deleteProductImage(id: string, imageUrl: string): Promise<Product>;
    getSocialAccounts(): Promise<SocialAccount[]>;
    getSocialAuthUrl(): Promise<{ url: string }>;
    disconnectSocialAccount(id: string): Promise<boolean>;
    publishSocialPost(platforms: string[], text: string, imageUrl?: string): Promise<{ results: SocialPublishResult[]; errors: SocialPublishError[] }>;
    getQueries(): Promise<ProductQuery[]>;
    getQueries(page: number, limit: number, search?: string, status?: string): Promise<{ items: ProductQuery[]; total: number; page: number; limit: number; totalPages: number; statusCounts: Record<string, number> }>;
    getQueries(page?: number, limit?: number, search?: string, status?: string): Promise<ProductQuery[] | { items: ProductQuery[]; total: number; page: number; limit: number; totalPages: number; statusCounts: Record<string, number> }>;
    updateQueryStatus(id: string, status: string): Promise<ProductQuery>;
    convertQueryToLead(id: string): Promise<{ message: string; lead: Contact; query: ProductQuery }>;
    getOrders(page?: number, limit?: number, customerId?: string, status?: string): Promise<Order[] | Paginated<Order>>;
    updateOrderStatus(id: string, status: ManuallyAssignableOrderStatus): Promise<Order>;
    cancelOrder(id: string): Promise<Order>;
    updateOrderDetails(id: string, data: OrderUpdatePayload): Promise<Order>;
    getLeads(search?: string, stage?: string, page?: number, limit?: number): Promise<Contact[] | Paginated<Contact>>;
    uploadFile(fileUri: string, filename?: string): Promise<{ name: string, url: string }>;
    addDocument<T = unknown>(type: 'batch' | 'invoice' | 'challan', id: string, doc: DocumentAttachment): Promise<T>;
    deleteDocument<T = unknown>(type: 'batch' | 'invoice' | 'challan', id: string, url: string): Promise<T>;
  }
}

export const crmMethods = {
  getContacts,
  getContact,
  createContact,
  updateContactStage,
  logInteraction,
  deleteContact,
  getTasks,
  createTask,
  toggleTask,
  deleteTask,
  getStats,
  getDashboardSummary,
  getDashboardFinancials,
  getActivities,
  askAiAnalytics,
  getCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getVendors,
  createVendor,
  updateVendor,
  deleteVendor,
  getVendorActivityTimeline,
  getSupplierScorecard,
  verifyGSTIN,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  updateProductPricing,
  uploadProductImage,
  appendProductImage,
  deleteProductImage,
  getSocialAccounts,
  getSocialAuthUrl,
  disconnectSocialAccount,
  publishSocialPost,
  getQueries,
  updateQueryStatus,
  convertQueryToLead,
  getOrders,
  updateOrderStatus,
  cancelOrder,
  updateOrderDetails,
  getLeads,
  uploadFile,
  addDocument,
  deleteDocument,
};
