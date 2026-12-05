const { getOpenBatchDeviationReleaseSummary } = require('../services/batchDeviationReleaseGate');

describe('batch market-release deviation gate', () => {
  test('blocks every non-closed batch deviation, not only QC failures', () => {
    const summary = getOpenBatchDeviationReleaseSummary([
      { _id: 'd1', deviationNo: 'DEV-1', deviationType: 'qc_failure', status: 'open', sourceTestCode: 'IDENTITY' },
      { _id: 'd2', deviationNo: 'DEV-2', deviationType: 'temp_excursion', status: 'under_investigation' },
      { _id: 'd3', deviationNo: 'DEV-3', deviationType: 'equipment_breakdown', status: 'resolved' },
      { _id: 'd4', deviationNo: 'DEV-4', deviationType: 'material_mismatch', status: 'closed' }
    ]);

    expect(summary).toEqual([
      { id: 'd1', deviationNo: 'DEV-1', deviationType: 'qc_failure', sourceTestCode: 'IDENTITY' },
      { id: 'd2', deviationNo: 'DEV-2', deviationType: 'temp_excursion', sourceTestCode: '' },
      { id: 'd3', deviationNo: 'DEV-3', deviationType: 'equipment_breakdown', sourceTestCode: '' }
    ]);
  });

  test('does not block release for an empty or fully closed deviation list', () => {
    expect(getOpenBatchDeviationReleaseSummary([])).toEqual([]);
    expect(getOpenBatchDeviationReleaseSummary([
      { _id: 'd1', deviationNo: 'DEV-1', deviationType: 'qc_failure', status: 'closed' }
    ])).toEqual([]);
  });

  test('fails closed for malformed input by returning no untrusted summaries', () => {
    expect(getOpenBatchDeviationReleaseSummary(null)).toEqual([]);
    expect(getOpenBatchDeviationReleaseSummary([{ status: 'closed' }, null])).toEqual([]);
  });
});
