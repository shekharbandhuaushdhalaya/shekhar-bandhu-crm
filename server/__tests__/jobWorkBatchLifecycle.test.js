const fs = require('node:fs');
const path = require('node:path');

describe('job-work batch lifecycle safeguards', () => {
  const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/batchProductions.js'), 'utf8');
  const dispatch = route.slice(route.indexOf("router.post('/:id/job-work/dispatch'"), route.indexOf("// POST /api/batch-productions/:id/job-work/receive"));
  const receive = route.slice(route.indexOf("router.post('/:id/job-work/receive'"), route.indexOf("// ─── Controlled two-person electronic signature"));

  test('dispatch validates vendor, quantities and state before conditional transition', () => {
    expect(dispatch).toContain("code: 'INVALID_BATCH_ID'");
    expect(dispatch).toContain("code: 'INVALID_JOB_WORKER'");
    expect(dispatch).toContain("code: 'JOB_WORKER_NOT_FOUND'");
    expect(dispatch).toContain("code: 'INVALID_JOB_WORK_QUANTITY'");
    expect(dispatch).toContain("{ _id: batch._id, jobWorkStatus: 'pending' }");
    expect(dispatch).toContain("code: 'JOB_WORK_DISPATCH_CONCURRENT_UPDATE'");
    expect(dispatch.indexOf("code: 'INVALID_JOB_WORK_QUANTITY'")).toBeLessThan(dispatch.indexOf('generateAtomicDocumentNumber('));
  });

  test('receipt validates cumulative quantity, derives status and prevents stale concurrent writes', () => {
    expect(receive).toContain("code: 'INVALID_RECEIVED_YIELD'");
    expect(receive).toContain("code: 'INVALID_JOB_WORK_STATUS'");
    expect(receive).toContain("code: 'JOB_WORK_RECEIPT_CANNOT_DECREASE'");
    expect(receive).toContain("['dispatched_to_vendor', 'received_partially']");
    expect(receive).toContain("received >= expected ? 'received_fully' : 'received_partially'");
    expect(receive).toContain('receivedYieldQty: previousReceived');
    expect(receive).toContain("code: 'JOB_WORK_RECEIPT_CONCURRENT_UPDATE'");
    expect(receive).not.toContain('jobWorkStatus: status');
  });
});
