const { loadQcRetestCapaReadData } = require('../services/qcRetestCapaReadService');

function query(value) {
  return {
    select: jest.fn().mockReturnThis(),
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('QC retest CAPA read batching', () => {
  test('loads unique linked CAPAs in one session-bound query', async () => {
    const capaQuery = query([
      { _id: 'capa-1', status: 'closed' },
      { _id: 'capa-2', status: 'open' }
    ]);
    const DeviationCapa = { find: jest.fn().mockReturnValue(capaQuery) };
    const session = { id: 'qc-retest-session' };
    const result = await loadQcRetestCapaReadData({
      failedTests: [
        { deviationCapaId: 'capa-1' },
        { deviationCapaId: 'capa-2' },
        { deviationCapaId: 'capa-1' },
        { deviationCapaId: null }
      ],
      DeviationCapa,
      session
    });

    expect(DeviationCapa.find).toHaveBeenCalledTimes(1);
    expect(DeviationCapa.find).toHaveBeenCalledWith({ _id: { $in: ['capa-1', 'capa-2'] } });
    expect(capaQuery.select).toHaveBeenCalledWith('_id status');
    expect(capaQuery.session).toHaveBeenCalledWith(session);
    expect(capaQuery.lean).toHaveBeenCalledTimes(1);
    expect(result.get('capa-1').status).toBe('closed');
    expect(result.get('capa-2').status).toBe('open');
  });

  test('skips the database read when there are no linked CAPA ids', async () => {
    const DeviationCapa = { find: jest.fn() };
    const result = await loadQcRetestCapaReadData({
      failedTests: [{ deviationCapaId: null }],
      DeviationCapa
    });
    expect(DeviationCapa.find).not.toHaveBeenCalled();
    expect(result.size).toBe(0);
  });
});
