const { measure } = require('../scripts/route-coverage-audit');

// Coverage ratchet: route modules that no test references at all. A module
// leaves this list when it gains a test - remove it from BASELINE_FILES and
// lower BASELINE by one. Never raise either.
const BASELINE = 24;

// Snapshot of the modules counted by BASELINE, so a route that is renamed or
// deleted is noticed instead of quietly changing the denominator.
const BASELINE_FILES = [
  'routes/analytics/customReports.js',
  'routes/analytics/reportDigests.js',
  'routes/crm/contacts.js',
  'routes/crm/mrGovernance.js',
  'routes/crm/sampleConversions.js',
  'routes/finance/ewayBills.js',
  'routes/finance/generalExpenses.js',
  'routes/finance/tallySync.js',
  'routes/finance/tdsTcs.js',
  'routes/manufacturing/drugLicenses.js',
  'routes/manufacturing/manufacturingUnits.js',
  'routes/marketing/campaigns.js',
  'routes/marketing/dripCampaigns.js',
  'routes/marketing/social.js',
  'routes/marketing/whatsappCampaigns.js',
  'routes/operations/courierTracking.js',
  'routes/operations/samples.js',
  'routes/operations/stockMovements.js',
  'routes/sales/loyaltySchemes.js',
  'routes/sales/parties.js',
  'routes/sales/recurringInvoices.js',
  'routes/sales/salesFlex.js',
  'routes/system/swaggerDoc.js',
  'routes/system/trace.js',
];

describe('route test coverage ratchet', () => {
  test('no route module loses its last test reference', () => {
    const newlyUncovered = measure().filter(file => !BASELINE_FILES.includes(file));
    expect(newlyUncovered).toEqual([]);
  });

  test('the baseline only shrinks', () => {
    expect(measure().length).toBeLessThanOrEqual(BASELINE);
  });
});
