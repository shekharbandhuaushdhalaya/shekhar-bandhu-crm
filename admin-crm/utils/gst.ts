import { GST_STATE_CODES, stateCodeFor } from '../constants/indianStates';

export { GST_STATE_CODES };

/**
 * "Uttar Pradesh (09)" for anything that names a state, the text itself when it names one we do not
 * know, and an em dash when nothing was supplied - a document that names no state should not print
 * the firm's own state as though the buyer had.
 */
export const getStateStrWithCode = (stateName?: string) => {
  if (!stateName || !stateName.trim()) return '—';
  const code = stateCodeFor(stateName);
  return code ? `${GST_STATE_CODES[code]} (${code})` : stateName;
};

/**
 * Validates a GSTIN string and cross-checks state code compatibility.
 * Returns { valid: boolean, stateCode?: string, expectedState?: string, error?: string }
 */
export const validateGstinWithState = (gstin?: string, selectedStateName?: string): { valid: boolean; stateCode?: string; expectedState?: string; error?: string } => {
  if (!gstin || !gstin.trim()) {
    return { valid: true }; // Empty GSTIN is allowed for unregistered/cash parties
  }

  const clean = gstin.trim().toUpperCase();

  // 1. Standard Indian 15-digit GSTIN Regex
  const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  if (!gstinRegex.test(clean)) {
    return {
      valid: false,
      error: `Invalid GSTIN format "${clean}". Must be 15 characters (e.g. 09AAAAA1111A1Z1).`
    };
  }

  // 2. Extract State Code (First 2 digits)
  const stateCode = clean.substring(0, 2);
  const expectedState = GST_STATE_CODES[stateCode];

  if (!expectedState) {
    return {
      valid: false,
      stateCode,
      error: `Invalid GST State Code "${stateCode}" in GSTIN.`
    };
  }

  // 3. Cross-validate state code against the selected state. Both sides resolve to a code, so an
  //    alias, a spelling and a code compare the same way; text we cannot place is not a reason to
  //    call the GSTIN wrong.
  const selectedCode = stateCodeFor(selectedStateName);
  if (selectedCode && selectedCode !== stateCode) {
    return {
      valid: false,
      stateCode,
      expectedState,
      error: `GSTIN state code "${stateCode}" belongs to ${expectedState}, but the state is set to "${selectedStateName}" (state code "${selectedCode}").`
    };
  }

  return {
    valid: true,
    stateCode,
    expectedState
  };
};

/**
 * Formats a phone number with country code (+91 by default for 10-digit Indian numbers)
 */
export const formatPhoneWithCountryCode = (phone?: string, defaultCode = '+91') => {
  if (!phone || !phone.trim()) return '—';
  const clean = phone.trim();
  
  // If already starts with '+', return clean
  if (clean.startsWith('+')) return clean;

  // Extract digits
  const digits = clean.replace(/\D/g, '');

  if (digits.length === 10) {
    return `${defaultCode} ${digits.substring(0, 5)} ${digits.substring(5)}`;
  }

  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.substring(2, 7)} ${digits.substring(7)}`;
  }

  return clean;
};

/**
 * Converts text string to Upper Camel Case (Title Case with Capitalized Words)
 * e.g. "shekhar bandhu crm" -> "Shekhar Bandhu Crm"
 */
export const toTitleCase = (str?: string | null): string => {
  if (!str) return '';
  return str
    .toLowerCase()
    .split(/[\s_]+/)
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};
