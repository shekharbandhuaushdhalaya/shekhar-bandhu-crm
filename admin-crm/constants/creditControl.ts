/**
 * Labels for the credit hold release flow. The Hindi wording is the owner's to confirm;
 * until it is, both languages ship from here so nothing is hard-coded in a screen.
 */
export const creditControlLabels = {
  askToRelease: { en: 'Ask to release this order', hi: 'इस ऑर्डर की रोक हटाने के लिए कहें' },
  confirmTitle: { en: 'Ask the owner to release this order?', hi: 'मालिक से इस ऑर्डर की रोक हटाने के लिए कहें?' },
  confirmBody: {
    en: 'The owner will see the reason and decide. A person cannot release their own order.',
    hi: 'मालिक कारण देखकर फैसला करेंगे। कोई अपने ही ऑर्डर की रोक नहीं हटा सकता।',
  },
  confirmAction: { en: 'Ask for release', hi: 'रोक हटाने की विनती भेजें' },
  asked: { en: 'Asked. The owner will see it in Approvals.', hi: 'विनती भेज दी गई। मालिक को मंज़ूरी में दिखेगी।' },
  failed: { en: 'Could not ask for a release', hi: 'रोक हटाने की विनती नहीं भेजी जा सकी' },
  blockedTitle: { en: 'This dispatch is on hold', hi: 'यह भेजना रोका गया है' },
} as const;

export type CreditControlLabelKey = keyof typeof creditControlLabels;

export function label(key: CreditControlLabelKey): string {
  return creditControlLabels[key].en;
}
