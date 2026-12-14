const test = require('node:test');
const assert = require('node:assert/strict');

const {
  activeVariantRows,
  buildChildPackagingBomPayload,
  buildPackagingIngredients,
  buildParentBomPayload,
  buildProductPayload,
  formatVariantSize,
  validateProductForm,
} = require('../.test-dist/features/products/productFormPayload.js');

const fields = {
  name: '  Ashwagandha Churna ',
  productType: 'Churn',
  minReorder: '5',
  hsnCode: ' 30049011 ',
  gstRate: '12',
  colour: 'Brown',
  shape: 'Powder',
  weight: '100',
  description: ' Root powder ',
  disease: 'Stress',
  ingredients: 'Ashwagandha',
  suggestedDosage: '3g',
  benefits: 'Calming',
  sizeUnit: 'g',
};

const variant = { size: '100', price: '250', mrp: '300', packaging: [] };

test('a size without its unit gets the product unit; one with it is untouched', () => {
  assert.equal(formatVariantSize('100', 'g'), '100 g');
  assert.equal(formatVariantSize('100 G', 'g'), '100 G');
  assert.equal(formatVariantSize(' 250 ', 'ml'), '250 ml');
  assert.equal(formatVariantSize('100', ''), '100');
});

test('a row with no size or no price is not a variant', () => {
  const rows = [
    { size: '', price: '10', mrp: '', packaging: [] },
    { size: '100', price: '', mrp: '', packaging: [] },
    { size: '100', price: '250', mrp: '', packaging: [] },
  ];
  assert.equal(activeVariantRows(rows).length, 1);
});

test('validation names the step the user has to go back to', () => {
  assert.deepEqual(validateProductForm({ ...fields, name: '  ' }, [variant]), {
    step: 'step1',
    message: 'Ayurvedic Formulation Name is required!',
  });
  assert.equal(validateProductForm(fields, []).step, 'step2');
  assert.equal(validateProductForm({ ...fields, hsnCode: '' }, [variant]).message, 'HSN Code is mandatory!');
  assert.equal(validateProductForm({ ...fields, gstRate: '' }, [variant]).message, 'Tax Slab is required!');
  assert.equal(validateProductForm(fields, [variant]), null);
});

test('parent and child payloads differ only in sku, stock and parent', () => {
  const parent = buildProductPayload(fields, { variant, sku: 'SKU-1', stockLevel: 12, parentId: null });
  const child = buildProductPayload(fields, { variant, stockLevel: 0, parentId: 'p1' });

  assert.equal(parent.name, 'Ashwagandha Churna');
  assert.equal(parent.size, '100 g');
  assert.equal(parent.hsnCode, '30049011');
  assert.equal(parent.gstRate, 12);
  assert.equal(parent.category, 'Churn');
  assert.equal(parent.minReorder, 5);
  assert.equal(parent.price, 250);
  assert.equal(parent.mrp, 300);
  assert.equal(parent.sku, 'SKU-1');
  assert.equal(parent.stockLevel, 12);
  assert.equal(parent.parentId, null);

  assert.equal(child.sku, undefined);
  assert.equal(child.stockLevel, 0);
  assert.equal(child.parentId, 'p1');
  assert.equal(child.size, parent.size);
  assert.equal(child.price, parent.price);
});

test('a blank mrp is omitted rather than sent as zero', () => {
  const payload = buildProductPayload(fields, { variant: { ...variant, mrp: '' }, stockLevel: 0, parentId: null });
  assert.equal(payload.mrp, undefined);
});

test('packaging rows need both a material and a quantity', () => {
  const ings = buildPackagingIngredients([
    { rawMaterialId: '', qtyRequired: '1' },
    { rawMaterialId: 'rm1', qtyRequired: '' },
    { rawMaterialId: 'rm2', qtyRequired: '2', stageName: 'Fill' },
  ]);
  assert.equal(ings.length, 1);
  assert.deepEqual(ings[0], { rawMaterialId: 'rm2', qtyRequired: 2, itemType: 'packaging', stageName: 'Fill' });
});

test('job-work defaults are stored as neutral for an in-house batch', () => {
  const payload = buildParentBomPayload({
    productId: 'p1',
    batchYield: '100',
    formulationBasis: '100',
    formulationBasisUnit: 'g',
    formulationBasisFallback: 100,
    formulation: [{ rawMaterialId: 'rm1', qtyRequired: '50', itemType: 'formulation' }],
    packaging: [{ rawMaterialId: 'pm1', qtyRequired: '1' }],
    isActive: true,
    notes: ' Standard ',
    overhead: '25',
    stages: [{ name: ' Mix ', targetDurationDays: '2' }, { name: '  ', targetDurationDays: '1' }],
    defaults: { productionType: 'in_house', jobWorkMode: 'direct_purchase', packagingMode: 'packed_by_vendor', jobWorkerId: 'jw1' },
  });

  assert.equal(payload.ingredients.length, 2);
  assert.deepEqual(payload.stages, [{ name: 'Mix', targetDurationDays: 2 }]);
  assert.equal(payload.overheadCost, 25);
  assert.equal(payload.productionNotes, 'Standard');
  assert.equal(payload.defaultJobWorkMode, 'none');
  assert.equal(payload.defaultPackagingMode, 'self_packed');
  assert.equal(payload.defaultJobWorkerId, null);
  assert.equal(payload.isEmpty, false);
});

test('a job-work batch keeps the mode, packaging mode and worker', () => {
  const payload = buildParentBomPayload({
    productId: 'p1',
    batchYield: '',
    formulationBasis: '',
    formulationBasisUnit: 'g',
    formulationBasisFallback: 500,
    formulation: [],
    packaging: [],
    isActive: true,
    notes: '',
    overhead: '',
    stages: [],
    defaults: { productionType: 'job_work', jobWorkMode: 'direct_purchase', packagingMode: 'packed_by_vendor', jobWorkerId: 'jw1' },
  });

  assert.equal(payload.batchYieldSize, 100);
  assert.equal(payload.formulationBasis, 500);
  assert.equal(payload.defaultJobWorkMode, 'direct_purchase');
  assert.equal(payload.defaultPackagingMode, 'packed_by_vendor');
  assert.equal(payload.defaultJobWorkerId, 'jw1');
  assert.equal(payload.isEmpty, true);
});

test('a child packaging recipe with no rows is empty and must not be sent', () => {
  const payload = buildChildPackagingBomPayload('c1', [{ rawMaterialId: '', qtyRequired: '1' }]);
  assert.equal(payload.isEmpty, true);
  assert.equal(payload.batchYieldSize, 1);
  assert.equal(buildChildPackagingBomPayload('c1', [{ rawMaterialId: 'pm1', qtyRequired: '3' }]).isEmpty, false);
});

test('a stored size loses its unit so the editor shows the number alone', () => {
  const { variantSizeWithoutUnit } = require('../.test-dist/features/products/productFormPayload.js');
  assert.equal(variantSizeWithoutUnit('100 g'), '100');
  assert.equal(variantSizeWithoutUnit('250 ml'), '250');
  assert.equal(variantSizeWithoutUnit('10 Tablets'), '10');
  assert.equal(variantSizeWithoutUnit(''), '');
  assert.equal(variantSizeWithoutUnit(undefined), '');
  assert.equal(variantSizeWithoutUnit('100'), '100');
});

test('a BOM splits into the two lists the dialog edits', () => {
  const { splitBomIngredients } = require('../.test-dist/features/products/productFormPayload.js');
  const materials = [
    { _id: 'rm1', category: 'Raw Material' },
    { _id: 'pm1', category: 'Packaging' },
  ];
  const split = splitBomIngredients({
    ingredients: [
      { rawMaterialId: { _id: 'rm1' }, qtyRequired: 50 },
      { rawMaterialId: 'pm1', qtyRequired: 1, stageName: 'Fill' },
      { rawMaterialId: 'pm2', qtyRequired: 2, itemType: 'packaging' },
    ],
  }, materials);

  assert.deepEqual(split.formulation, [{ rawMaterialId: 'rm1', qtyRequired: '50', itemType: 'formulation', stageName: '' }]);
  assert.equal(split.packaging.length, 2);
  assert.deepEqual(split.packaging[0], { rawMaterialId: 'pm1', qtyRequired: '1', stageName: 'Fill' });
});

test('an empty BOM yields one blank row in each list rather than nothing', () => {
  const { splitBomIngredients } = require('../.test-dist/features/products/productFormPayload.js');
  const split = splitBomIngredients(null, []);
  assert.deepEqual(split.packaging, [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }]);
  assert.equal(split.formulation.length, 1);
  assert.equal(split.formulation[0].rawMaterialId, '');
});

test('a BOM without a basis falls back to the family default', () => {
  const { bomFormFromBom } = require('../.test-dist/features/products/productFormPayload.js');
  assert.equal(bomFormFromBom(null, 'Asava & Arishta').formulationBasis, '450');
  assert.equal(bomFormFromBom(null, 'Syrups').formulationBasis, '100');
  assert.equal(bomFormFromBom({ formulationBasis: 250 }, 'Syrups').formulationBasis, '250');
});

test('stages read hours first, then days, then one', () => {
  const { bomFormFromBom } = require('../.test-dist/features/products/productFormPayload.js');
  const form = bomFormFromBom({
    stages: [
      { name: 'Boil', targetDurationHours: 12 },
      { name: 'Cool', targetDurationDays: 2 },
      { name: 'Rest' },
    ],
  }, 'Churn');
  assert.deepEqual(form.bomStages, [
    { name: 'Boil', targetDurationDays: '12' },
    { name: 'Cool', targetDurationDays: '2' },
    { name: 'Rest', targetDurationDays: '1' },
  ]);
});

test('a job worker stored as a populated document yields its id', () => {
  const { bomFormFromBom } = require('../.test-dist/features/products/productFormPayload.js');
  assert.equal(bomFormFromBom({ defaultJobWorkerId: { _id: 'jw1' } }, 'Churn').bomDefaultJobWorkerId, 'jw1');
  assert.equal(bomFormFromBom({ defaultJobWorkerId: 'jw2' }, 'Churn').bomDefaultJobWorkerId, 'jw2');
  assert.equal(bomFormFromBom(null, 'Churn').bomDefaultJobWorkerId, '');
});
