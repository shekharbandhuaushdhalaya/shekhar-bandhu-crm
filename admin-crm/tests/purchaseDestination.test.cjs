/**
 * The purchase form's only destination is a manufacturing unit, and the draft has to carry the
 * warehouse that receives the stock. Sending the unit's id as `warehouseId` produced a bill
 * that could never be finalized (WAREHOUSE_NOT_FOUND), so the mapping lives here and the form
 * calls it before writing the payload.
 */
const test = require('node:test');
const assert = require('node:assert');

const { resolvePurchaseDestination } = require('../.test-dist/utils/purchaseDestination.js');

const units = [{ _id: 'unit-1', name: 'Demo Manufacturing Unit' }, { _id: 'unit-2', name: 'Bare Unit' }];
const warehouses = [
  { _id: 'wh-main', name: 'Main Store', manufacturingUnitId: null },
  { _id: 'wh-prod-1', name: 'Demo Manufacturing Unit Production House', manufacturingUnitId: 'unit-1' },
];

test('a unit resolves to its production house, which is what receives the stock', () => {
  assert.deepStrictEqual(resolvePurchaseDestination('unit-1', warehouses, units), {
    warehouseId: 'wh-prod-1',
    warehouseName: 'Demo Manufacturing Unit Production House',
    unitName: 'Demo Manufacturing Unit',
    missingProductionHouse: null,
  });
});

test('a plain warehouse choice is kept as it is', () => {
  assert.deepStrictEqual(resolvePurchaseDestination('wh-main', warehouses, units), {
    warehouseId: 'wh-main',
    warehouseName: 'Main Store',
    unitName: '',
    missingProductionHouse: null,
  });
});

test('a unit with no production house is named, so the form can refuse the save', () => {
  assert.deepStrictEqual(resolvePurchaseDestination('unit-2', warehouses, units), {
    warehouseId: '',
    warehouseName: '',
    unitName: 'Bare Unit',
    missingProductionHouse: 'Bare Unit',
  });
});

test('no choice yet resolves to nothing rather than to an error', () => {
  assert.deepStrictEqual(resolvePurchaseDestination('', warehouses, units), {
    warehouseId: '',
    warehouseName: '',
    unitName: '',
    missingProductionHouse: null,
  });
});
