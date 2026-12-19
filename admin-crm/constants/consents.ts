/**
 * The words a doctor is agreeing to, kept with a version so a record captured today can be
 * shown back exactly as it was read out. Changing the wording means a new version: a grant
 * recorded under v1 is not a grant of v2.
 */
export const MARKETING_CONSENT_WORDING = {
  version: 'v1-2026-12',
  text: 'I agree to receive WhatsApp and SMS messages from Shekhar Bandhu Aushadhalaya about products, offers and clinic visits. I can withdraw this at any time by telling my representative.',
};

export type ConsentChannelKey = 'whatsapp' | 'sms';

export const CONSENT_CHANNELS: Array<{ key: ConsentChannelKey; label: string }> = [
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'sms', label: 'SMS' },
];

/** What to show for one channel, in the fewest words that are still true. */
export function consentStanding(record?: { marketingStatus: string; serviceStatus: string } | null): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (!record) return { label: 'Not asked', tone: 'neutral' };
  if (record.serviceStatus === 'withdrawn') return { label: 'Asked not to be contacted', tone: 'danger' };
  if (record.marketingStatus === 'granted') return { label: 'Agreed', tone: 'success' };
  if (record.marketingStatus === 'withdrawn') return { label: 'Withdrawn', tone: 'danger' };
  return { label: 'Not asked', tone: 'neutral' };
}
