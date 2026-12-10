export type PincodeLookup = { city: string; state: string };
export type IfscLookup = { bankName: string; branch: string };

const LOOKUP_TIMEOUT_MS = 6000;
const DEFAULT_STATE = 'Maharashtra';

export const isCompletePincode = (value: string): boolean => /^\d{6}$/.test(value.trim());

export const normalizeIfsc = (value: string): string => value.trim().toUpperCase();

export const isCompleteIfsc = (value: string): boolean => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalizeIfsc(value));

const BANK_NAMES_BY_IFSC_PREFIX: Record<string, string> = {
  SBIN: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICIC: 'ICICI Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  UBIN: 'Union Bank of India',
  BKID: 'Bank of India',
  IDIB: 'Indian Bank',
  KKBK: 'Kotak Mahindra Bank',
  UTIB: 'Axis Bank',
  YESB: 'Yes Bank',
  MAHB: 'Bank of Maharashtra',
};

/** Offline guess used when the IFSC service is unavailable. */
export function bankNameFromIfscPrefix(ifsc: string): string {
  return BANK_NAMES_BY_IFSC_PREFIX[normalizeIfsc(ifsc).slice(0, 4)] || '';
}

const fetchWithTimeout = async (url: string): Promise<Response | null> => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), LOOKUP_TIMEOUT_MS);
  try {
    return await fetch(url, controller ? { signal: controller.signal } : undefined);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Resolves a postal PIN to city/state. These lookups are a typing convenience:
 * they never throw, so callers can keep manual address entry available.
 */
export async function lookupPincode(pincode: string): Promise<PincodeLookup | null> {
  if (!isCompletePincode(pincode)) return null;
  const res = await fetchWithTimeout(`https://api.postalpincode.in/pincode/${pincode.trim()}`);
  if (!res?.ok) return null;
  try {
    const data = await res.json();
    const postOffice = Array.isArray(data) && data[0]?.Status === 'Success' ? data[0].PostOffice?.[0] : undefined;
    if (!postOffice) return null;
    return {
      city: postOffice.District || postOffice.Name || '',
      state: postOffice.State || DEFAULT_STATE,
    };
  } catch {
    return null;
  }
}

/** Resolves an IFSC to bank and branch, falling back to a prefix guess on outage. */
export async function lookupIfsc(ifsc: string): Promise<IfscLookup | null> {
  const code = normalizeIfsc(ifsc);
  if (!isCompleteIfsc(code)) return null;
  const res = await fetchWithTimeout(`https://ifsc.razorpay.com/${code}`);
  if (res?.ok) {
    try {
      const data = await res.json();
      if (data?.BANK || data?.BRANCH) {
        return { bankName: data.BANK || '', branch: data.BRANCH || '' };
      }
    } catch {
      // Fall through to the prefix guess.
    }
  }
  const guess = bankNameFromIfscPrefix(code);
  return guess ? { bankName: guess, branch: '' } : null;
}
