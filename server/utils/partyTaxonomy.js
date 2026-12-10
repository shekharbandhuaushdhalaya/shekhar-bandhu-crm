// A party's descriptive subtype is what the operator picks; the trade category is the
// pricing bucket the trade discount matrix is keyed by. Keeping the two as independent
// fields let them disagree, so the category is derived here and nowhere else.

const TRADE_CATEGORY_BY_PARTY_SUBTYPE = {
  individual: 'direct',
  retailer: 'retailer',
  pharmacy: 'retailer',
  distributor: 'distributor',
  super_stockist: 'super_stockist',
  wholesaler: 'distributor',
  stockist: 'distributor',
  hospital: 'hospital',
  clinic: 'hospital',
  institution: 'hospital',
  doctor: 'other',
  other: 'other',
};

const DEFAULT_PARTY_SUBTYPE = 'distributor';

function tradeCategoryForPartySubType(partySubType) {
  return TRADE_CATEGORY_BY_PARTY_SUBTYPE[partySubType] || TRADE_CATEGORY_BY_PARTY_SUBTYPE[DEFAULT_PARTY_SUBTYPE];
}

module.exports = {
  TRADE_CATEGORY_BY_PARTY_SUBTYPE,
  DEFAULT_PARTY_SUBTYPE,
  tradeCategoryForPartySubType,
};
