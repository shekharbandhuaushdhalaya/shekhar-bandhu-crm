'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/crm/mrFieldIntelligence.js'),
  'utf8'
);

describe('MR field intelligence read parallelisation', () => {
  test('loads coverage assignments and visit evidence concurrently', () => {
    const route = source.match(/router\.get\('\/:mrId\/coverage'[\s\S]*?\n\}\);/);
    expect(route).not.toBeNull();
    expect(route[0]).toMatch(/Promise\.all\(\[/);
    expect(route[0]).toMatch(/MrAssignment\.find\(\{mrId:\{\$eq:req\.params\.mrId\},isActive:true\}\)/);
    expect(route[0]).toMatch(/MrVisit\.find\(\{mrId:\{\$eq:req\.params\.mrId\},date:\{\$gte:from,\$lte:to\},status:\{\$ne:'cancelled'\}\}\)/);
  });

  test('loads focus-product, visit and order evidence concurrently with shared month boundary', () => {
    const route = source.match(/router\.get\('\/:mrId\/focus-products'[\s\S]*?\n\}\);/);
    expect(route).not.toBeNull();
    expect(route[0]).toMatch(/const monthStart=new Date\(now\.getFullYear\(\),now\.getMonth\(\),1\)/);
    expect(route[0]).toMatch(/Promise\.all\(\[/);
    expect(route[0]).toMatch(/FocusProduct\.find\(/);
    expect(route[0]).toMatch(/MrVisit\.find\(\{mrId:\{\$eq:req\.params\.mrId\},date:\{\$gte:monthStart\}\}\)/);
    expect(route[0]).toMatch(/Order\.find\(\{sourcePersonId:\{\$eq:req\.params\.mrId\},createdAt:\{\$gte:monthStart\},status:\{\$nin:\['draft','cancelled'\]\}\}\)/);
  });
});
