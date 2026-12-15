'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/crm/medicalReps/journeyPlans.js'),
  'utf8'
);

describe('MR scorecard read parallelisation', () => {
  test('loads PJP, visit, conversion and incentive inputs concurrently', () => {
    const route = source.match(/router\.get\('\/:mrId\/scorecard'[\s\S]*?\n\}\);/);
    expect(route).not.toBeNull();
    expect(route[0]).toMatch(/Promise\.all\(\[/);
    expect(route[0]).toMatch(/PermanentJourneyPlan\.find\(/);
    expect(route[0]).toMatch(/MrVisit\.countDocuments\(/);
    expect(route[0]).toMatch(/SampleConversion\.find\(/);
    expect(route[0]).toMatch(/calculateMrIncentive\(mrId, targetYear, targetMonth\)/);
    expect(route[0]).toMatch(/status: \{ \$ne: 'cancelled' \}/);
    expect(route[0]).toMatch(/createdAt: \{ \$gte: startOfMonth, \$lte: endOfMonth \}/);
  });
});
