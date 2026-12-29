/**
 * The GST state codes, and the ways a state arrives in this application.
 *
 * A state reaches the server as a code ("09"), as a code with a name ("09-Uttar Pradesh"), or as
 * a name typed by a person ("Uttar Pradesh", "up", "U.P."). Every one of those is the same state,
 * and deciding whether a supply is inside the state or across a border depends on resolving them
 * all to the two-digit code.
 *
 * Nothing here invents a state. A value this file cannot resolve returns null, and the caller says
 * so, rather than falling back to a home state that happens to be Uttar Pradesh.
 */

const STATE_NAMES = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman and Diu',
  '26': 'Dadra and Nagar Haveli',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (pre-2014)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
};

// Names the public calls a state by, and older spellings still in the books.
const ALIASES = {
  up: '09',
  jk: '01',
  hp: '02',
  uk: '05',
  ua: '05',
  uttaranchal: '05',
  orissa: '21',
  pondicherry: '34',
  ap: '37',
  ts: '36',
  tg: '36',
};

const normaliseName = value =>
  String(value || '')
    .slice(0, 120)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim();

// "U.P." arrives as three letters and a stop; the spaces the normaliser leaves behind are not
// a difference between one state and another.
const lookupName = value => {
  const compact = normaliseName(value);
  return (
    ALIASES[compact] ||
    ALIASES[compact.replace(/ /g, '')] ||
    CODE_BY_NAME.get(compact) ||
    null
  );
};

const CODE_BY_NAME = new Map(
  Object.entries(STATE_NAMES).map(([code, name]) => [normaliseName(name), code])
);

/** The two-digit code for anything that names a state, or null. */
function stateCode(value) {
  // A state name is short by nature; bounding it keeps every parse below linear in the input.
  const text = String(value ?? '').trim().slice(0, 120);
  if (!text) return null;

  if (/^\d{2}$/.test(text)) return STATE_NAMES[text] ? text : null;

  // "09-Uttar Pradesh": the code, then whatever names the state. Parsed with slices rather than a
  // regex with two open-ended quantifiers, which a long run of separators can make quadratic.
  if (/^\d{2}[\s-]/.test(text)) {
    // A code carrying a name is only usable when the name agrees with it; a name nobody
    // recognises is not a reason to trust the code that came beside it.
    const code = text.slice(0, 2);
    const named = lookupName(text.slice(2).replace(/^[\s-]+/, ''));
    if (!STATE_NAMES[code] || !named || named !== code) return named;
    return code;
  }

  return lookupName(text);
}

/** The name for a code, or null. */
function stateName(code) {
  return STATE_NAMES[String(code ?? '').trim()] || null;
}

module.exports = {
  STATE_NAMES,
  stateCode,
  stateName,
};
