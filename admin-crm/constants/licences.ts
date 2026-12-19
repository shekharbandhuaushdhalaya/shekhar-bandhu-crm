/**
 * The licence register's vocabulary. One place decides how a licence reads and how soon
 * "expiring" starts, so the list, the badge and the summary cannot disagree.
 */
import type { DrugLicence, DrugLicenceType } from '../utils/api/types/manufacturing/quality';

export const LICENCE_TYPES: Array<{ value: DrugLicenceType; label: string }> = [
  { value: 'Ayush_Form_25D', label: 'AYUSH Form 25-D (manufacture)' },
  { value: 'Ayush_Form_28D', label: 'AYUSH Form 28-D (manufacture of specified drugs)' },
  { value: 'GMP_Certificate', label: 'GMP certificate' },
  { value: 'Wholesale_20B', label: 'Wholesale licence (Form 20-B)' },
  { value: 'Retail_20', label: 'Retail licence (Form 20)' },
  { value: 'Other', label: 'Other' },
];

export function licenceTypeLabel(value: string): string {
  return LICENCE_TYPES.find((type) => type.value === value)?.label ?? value;
}

export type LicenceStanding = DrugLicence['status'];

export function standingLabel(status: string): string {
  if (status === 'expired') return 'Expired';
  if (status === 'expiring_soon') return 'Expiring soon';
  return 'Valid';
}

/** The one sentence a person needs: what it is, and how long is left. */
export function standingSentence(status: string, expiryDate: string, today = new Date()): string {
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return 'Expiry date is missing';
  const days = Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
  if (days < 0) return `Expired ${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} ago`;
  if (days === 0) return 'Expires today';
  if (status === 'expiring_soon') return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
  return `Valid for ${days} more ${days === 1 ? 'day' : 'days'}`;
}

export interface LicenceSummary {
  total: number;
  expired: number;
  expiringSoon: number;
  /** Expired first, then the soonest expiry: the order someone renews in. */
  ordered: DrugLicence[];
}

export function summarise(licences: DrugLicence[]): LicenceSummary {
  const ordered = [...licences].sort((a, b) => {
    const rank = (row: DrugLicence) => (row.status === 'expired' ? 0 : row.status === 'expiring_soon' ? 1 : 2);
    const byStanding = rank(a) - rank(b);
    if (byStanding !== 0) return byStanding;
    return new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime();
  });
  return {
    total: licences.length,
    expired: licences.filter((row) => row.status === 'expired').length,
    expiringSoon: licences.filter((row) => row.status === 'expiring_soon').length,
    ordered,
  };
}
