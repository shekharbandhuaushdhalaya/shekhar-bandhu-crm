import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';

export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskFilter = 'pending' | 'in_progress' | 'completed' | 'overdue';

export interface TaskParty {
  _id: string;
  name?: string;
  email?: string;
  role?: string;
  title?: string;
  customerName?: string;
  company?: string;
}

export interface TaskRecord {
  _id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  completed: boolean;
  completedAt?: string | null;
  subjectType?: string;
  subjectId?: string | null;
  sourceRule?: string;
  isOverdue?: boolean;
  assignedTo?: TaskParty | string | null;
  assignedBy?: TaskParty | string | null;
  contactId?: TaskParty | string | null;
  leadId?: TaskParty | string | null;
}

export interface TaskPage {
  items: TaskRecord[];
  total: number;
}

export interface TaskInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
  dueDate: string;
  assignedTo?: string | null;
  contactId?: string | null;
  leadId?: string | null;
}

export async function getTasks(this: ApiClient, options: { filter?: TaskFilter; assignedTo?: 'me' | string } = {}): Promise<TaskPage> {
  const params = new URLSearchParams({ page: '1', limit: '100' });
  if (options.filter) params.set('filter', options.filter);
  if (options.assignedTo) params.set('assignedTo', options.assignedTo);
  const res = await this.request(`${API_BASE}/tasks?${params.toString()}`);
  const body = await res.json();
  // The list answers a bare array until a page is asked for; keep one shape for callers.
  return Array.isArray(body) ? { items: body, total: body.length } : { items: body.data || [], total: body.total || 0 };
}

export async function createTask(this: ApiClient, input: TaskInput): Promise<TaskRecord> {
  const res = await this.request(`${API_BASE}/tasks`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`task-create-${input.title}-${input.dueDate}`) },
    body: JSON.stringify(input),
  });
  return res.json();
}

export async function setTaskStatus(this: ApiClient, id: string, status: TaskStatus): Promise<TaskRecord> {
  const res = await this.request(`${API_BASE}/tasks/${id}/status`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`task-status-${id}-${status}`) },
    body: JSON.stringify({ status }),
  });
  return res.json();
}

export async function assignTask(this: ApiClient, id: string, assignedTo: string | null): Promise<TaskRecord> {
  const res = await this.request(`${API_BASE}/tasks/${id}/assign`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`task-assign-${id}-${assignedTo || 'none'}`) },
    body: JSON.stringify({ assignedTo }),
  });
  return res.json();
}

export async function deleteTask(this: ApiClient, id: string): Promise<void> {
  await this.request(`${API_BASE}/tasks/${id}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': createMutationKey(`task-delete-${id}`) },
  });
}

declare module '../client' {
  interface ApiClient {
    getTasks(options?: { filter?: TaskFilter; assignedTo?: 'me' | string }): Promise<TaskPage>;
    createTask(input: TaskInput): Promise<TaskRecord>;
    setTaskStatus(id: string, status: TaskStatus): Promise<TaskRecord>;
    assignTask(id: string, assignedTo: string | null): Promise<TaskRecord>;
    deleteTask(id: string): Promise<void>;
  }
}

export const taskMethods = {
  getTasks,
  createTask,
  setTaskStatus,
  assignTask,
  deleteTask,
};
