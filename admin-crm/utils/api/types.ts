// Split by domain so one change touches one file; the barrel keeps every
// existing `from '../types'` import working.
export * from './types/accounting';
export * from './types/commercial';
export * from './types/fieldforce';
export * from './types/finance';
export * from './types/manufacturing';
export * from './types/operations';
export * from './types/purchasing';
export * from './types/sales';
export * from './types/session';
