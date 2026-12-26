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

/**
 * What a withdrawal does, said where the withdrawal happens.
 *
 * Both halves are true and neither is obvious: messages stop, and the record of what the person
 * agreed to stays, because it is the evidence that the messages already sent were allowed.
 * Deleting it would look like a complete erasure and would make the firm unable to answer "who
 * said you could message me?".
 */
export function withdrawalCopy(channelLabel: string): { title: string; description: string; confirmLabel: string } {
  return {
    title: `Stop ${channelLabel} marketing messages?`,
    description:
      `${channelLabel} messages about products, offers and campaigns stop from now on. ` +
      'The record of what this doctor agreed to — the wording, the date and who recorded it — stays, ' +
      'because it is the proof that the messages already sent were allowed. ' +
      'Messages about a visit that already happened, or samples already handed over, are separate and are not affected.',
    confirmLabel: 'Withdraw agreement',
  };
}
