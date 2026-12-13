export type Page<T> = { items: T[]; page: number; totalPages: number };

export type MrTab = 'dashboard' | 'mrs' | 'portfolio' | 'attendance' | 'visits' | 'expenses' | 'hierarchy';
export type MrActivityTab = 'portfolio' | 'attendance' | 'visits' | 'expenses';
export type MrActivityKey = MrActivityTab | 'dashboard' | 'hierarchy';

export type MrMasterForm = {
  name: string;
  phone: string;
  email: string;
  code: string;
  territory: string;
  monthlyTarget: number;
  address: string;
  notes: string;
};

export type MrCheckInForm = { location: string; startKmReading: number; latitude?: number; longitude?: number };
export type MrCheckOutForm = { location: string; endKmReading: number; latitude?: number; longitude?: number };
export type MrSampleDetail = { productId: string; name: string; qty: number };
export type MrExpenseForm = { category: string; amount: number; description: string };
export type GpsCoordinates = { latitude?: number; longitude?: number };

export type MrVisitForm = {
  doctorId?: string;
  doctorName: string;
  clinicName: string;
  specialization: string;
  city: string;
  purpose: string;
  orderTaken: boolean;
  orderAmount: number;
  sampleDetails: MrSampleDetail[];
  feedback: string;
  notes: string;
  latitude?: number;
  longitude?: number;
};

export const EMPTY_MR_FORM: MrMasterForm = {
  name: '', phone: '', email: '', code: '', territory: '', monthlyTarget: 0, address: '', notes: '',
};

export const EMPTY_VISIT_FORM: MrVisitForm = {
  doctorId: undefined, doctorName: '', clinicName: '', specialization: '', city: '',
  purpose: 'promotion', orderTaken: false, orderAmount: 0, sampleDetails: [],
  feedback: '', notes: '', latitude: undefined, longitude: undefined,
};

export const EMPTY_EXPENSE_FORM: MrExpenseForm = { category: 'travel', amount: 0, description: '' };

/** The list endpoints answer either a bare array or a paged envelope; the callers only ever read three fields. */
export function toPage<T>(value: unknown): Page<T> {
  const paged = value as Partial<Page<T>> | null;
  if (paged && Array.isArray(paged.items)) {
    return { items: paged.items, page: paged.page ?? 1, totalPages: paged.totalPages ?? 1 };
  }
  return { items: Array.isArray(value) ? (value as T[]) : [], page: 1, totalPages: 1 };
}

export function appendPage<T extends { _id: string }>(previous: T[], incoming: T[]): T[] {
  const seen = new Set(previous.map((item) => item._id));
  return [...previous, ...incoming.filter((item) => !seen.has(item._id))];
}

export function messageOf(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : fallback;
}
