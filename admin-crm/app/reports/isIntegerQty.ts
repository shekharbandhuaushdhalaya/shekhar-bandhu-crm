import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export const isIntegerQty = (unit?: string, category?: string) => {
  const u = (unit || '').toLowerCase().trim();
  const c = (category || '').toLowerCase().trim();
  return u === 'pcs' && (c === 'packing' || c === 'packaging');
};
