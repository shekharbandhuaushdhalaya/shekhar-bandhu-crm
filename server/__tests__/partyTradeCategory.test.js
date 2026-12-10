const Customer = require('../models/Customer');
const { tradeCategoryForPartySubType } = require('../utils/partyTaxonomy');

// Validation runs without a database connection, so the derivation is exercised directly.
async function validatedTradeCategory(attrs) {
  const customer = new Customer({ name: 'Derivation Party', ...attrs });
  await customer.validate();
  return customer.tradeCategory;
}

describe('Customer trade category derivation', () => {
  test.each([
    ['super_stockist', 'super_stockist'],
    ['distributor', 'distributor'],
    ['wholesaler', 'distributor'],
    ['stockist', 'distributor'],
    ['retailer', 'retailer'],
    ['pharmacy', 'retailer'],
    ['hospital', 'hospital'],
    ['clinic', 'hospital'],
    ['institution', 'hospital'],
    ['individual', 'direct'],
    ['doctor', 'other'],
    ['other', 'other'],
  ])('party subtype %s prices as %s', async (partySubType, expected) => {
    expect(tradeCategoryForPartySubType(partySubType)).toBe(expected);
    await expect(validatedTradeCategory({ partySubType })).resolves.toBe(expected);
  });

  test('a caller-supplied trade category cannot disagree with the party subtype', async () => {
    await expect(validatedTradeCategory({ partySubType: 'retailer', tradeCategory: 'super_stockist' })).resolves.toBe('retailer');
  });

  test('a party without a subtype keeps the distributor default', async () => {
    await expect(validatedTradeCategory({})).resolves.toBe('distributor');
  });

  test('editing the subtype re-derives the category on save', async () => {
    const customer = new Customer({ name: 'Edit Party', partySubType: 'distributor' });
    await customer.validate();
    expect(customer.tradeCategory).toBe('distributor');

    Object.assign(customer, { partySubType: 'pharmacy' });
    await customer.validate();
    expect(customer.tradeCategory).toBe('retailer');
  });

  test('doctor profiles stay outside the trade matrix', async () => {
    await expect(validatedTradeCategory({ partySubType: 'doctor', customerSegment: 'doctor', tradeCategory: 'distributor' })).resolves.toBe('other');
  });
});
