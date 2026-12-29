const fs = require('fs');
const path = require('path');
const { stateCode, stateName } = require('../constants/indianStates');
const { gstinStateCode, resolveSupplyType, isIntraStateType } = require('../utils/supplyType');
const { supplyTypeStrict } = require('../utils/featureFlags');

describe('stateCode', () => {
  test.each([
    ['09', '09'],
    ['09-Uttar Pradesh', '09'],
    ['Uttar Pradesh', '09'],
    ['uttar pradesh', '09'],
    ['U.P.', '09'],
    ['up', '09'],
    ['Maharashtra', '27'],
    ['27-Maharashtra', '27'],
    ['Orissa', '21'],
    ['Pondicherry', '34'],
    ['Jammu & Kashmir', '01'],
  ])('%p resolves to %p', (input, expected) => {
    expect(stateCode(input)).toBe(expected);
  });

  test.each([['', null], [null, null], ['Atlantis', null], ['99-nowhere', null], ['42', null]])(
    '%p resolves to nothing',
    (input, expected) => {
      expect(stateCode(input)).toBe(expected);
    }
  );

  test('a code and a name for different states does not pick one', () => {
    expect(stateCode('09-Maharashtra')).toBe('27');
  });

  test('a long run of separators is answered promptly, not parsed to death', () => {
    const started = Date.now();
    expect(stateCode('09' + '-'.repeat(5000) + 'x')).toBe(null);
    expect(stateCode(' '.repeat(5000) + 'Uttar Pradesh')).toBe('09');
    expect(Date.now() - started).toBeLessThan(200);
  });

  test('names come back from codes', () => {
    expect(stateName('09')).toBe('Uttar Pradesh');
    expect(stateName('zz')).toBe(null);
  });
});

describe('gstinStateCode', () => {
  test('reads the state out of a well-formed GSTIN', () => {
    expect(gstinStateCode('09AAACR5055K1Z5')).toBe('09');
    expect(gstinStateCode('27aaacr5055k1z5')).toBe('27');
  });

  test.each([['', null], ['09AAACR505', null], ['09AAACR5055K1Z', null], ['AAACR5055K1Z5', null]])(
    '%p has no state',
    (input, expected) => {
      expect(gstinStateCode(input)).toBe(expected);
    }
  );
});

describe('resolveSupplyType', () => {
  test('two parties in the same state are intra-state', () => {
    const result = resolveSupplyType({
      sellerGstin: '09AAACR5055K1Z5',
      buyerGstin: '09AAACR5055K1Z5',
    });
    expect(result).toMatchObject({ type: 'intra', sellerCode: '09', buyerCode: '09', reason: 'states_compared' });
  });

  test('two parties in different states are inter-state', () => {
    const result = resolveSupplyType({
      sellerGstin: '09AAACR5055K1Z5',
      buyerGstin: '27AAACR5055K1Z5',
    });
    expect(result.type).toBe('inter');
  });

  test('a firm outside Uttar Pradesh is not treated as if it were inside it', () => {
    const result = resolveSupplyType({
      sellerState: 'Bihar',
      buyerGstin: '09AAACR5055K1Z5',
    });
    expect(result).toMatchObject({ type: 'inter', sellerCode: '10', buyerCode: '09' });
  });

  test('the buyer GSTIN wins over the state name typed beside it', () => {
    const result = resolveSupplyType({
      sellerGstin: '09AAACR5055K1Z5',
      buyerGstin: '27AAACR5055K1Z5',
      buyerState: 'Uttar Pradesh',
    });
    expect(result.type).toBe('inter');
  });

  test('the place of supply stands in when the buyer has no GSTIN', () => {
    const result = resolveSupplyType({
      sellerGstin: '09AAACR5055K1Z5',
      buyerState: 'Karnataka',
      placeOfSupply: '29-Karnataka',
    });
    expect(result).toMatchObject({ type: 'inter', buyerCode: '29' });
  });

  test('a seller nobody can place is unknown, not Uttar Pradesh', () => {
    const result = resolveSupplyType({ buyerGstin: '09AAACR5055K1Z5' });
    expect(result).toMatchObject({ type: 'unknown', sellerCode: null, reason: 'seller_state_unknown' });
  });

  test('a buyer nobody can place is unknown', () => {
    const result = resolveSupplyType({ sellerGstin: '09AAACR5055K1Z5' });
    expect(result).toMatchObject({ type: 'unknown', buyerCode: null, reason: 'buyer_state_unknown' });
  });
});

describe('what an unknown supply is charged as', () => {
  const unknown = { type: 'unknown' };

  test('today: an unknown supply keeps the pre-existing intra-state charge', () => {
    expect(isIntraStateType(unknown)).toBe(true);
    expect(isIntraStateType(unknown, { strict: false })).toBe(true);
  });

  test('strict: an unknown supply is charged as inter-state', () => {
    expect(isIntraStateType(unknown, { strict: true })).toBe(false);
  });

  test('a resolved supply is answered as itself whichever way the flag is set', () => {
    expect(isIntraStateType({ type: 'intra' }, { strict: true })).toBe(true);
    expect(isIntraStateType({ type: 'inter' }, { strict: false })).toBe(false);
  });

  test('the flag is off unless the environment says exactly true', () => {
    expect(supplyTypeStrict({})).toBe(false);
    expect(supplyTypeStrict({ SUPPLY_TYPE_STRICT: 'yes' })).toBe(false);
    expect(supplyTypeStrict({ SUPPLY_TYPE_STRICT: 'true' })).toBe(true);
  });
});

describe('the sites the brief named', () => {
  const serverDir = path.join(__dirname, '..');
  const sites = [
    'routes/sales/challans.js',
    'routes/inventory/inventories.js',
    'routes/inventory/products.js',
  ];

  test.each(sites)('%s no longer defaults a state to Uttar Pradesh', file => {
    const source = fs.readFileSync(path.join(serverDir, file), 'utf8');
    expect(source).not.toMatch(/'\s*Uttar Pradesh\s*'/);
  });

  test.each(sites)('%s resolves the supply through the shared module', file => {
    const source = fs.readFileSync(path.join(serverDir, file), 'utf8');
    expect(source).toMatch(/supplyType|indianStates/);
  });
});
