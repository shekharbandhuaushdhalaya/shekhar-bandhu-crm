const { loadBmrPharmacopoeiaReadData } = require('../services/bmrPharmacopoeiaReadService');

function makeModel(entries) {
  const find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue(entries) }));
  return { find, model: { find } };
}

describe('BMR pharmacopoeia read service', () => {
  it('loads matching monographs in one query and maps exact case-insensitive names per material', async () => {
    const rawMaterials = [
      { _id: 'rm-1', name: 'Ashwagandha', botanicalName: 'Withania somnifera' },
      { _id: 'rm-2', name: 'Guduchi', botanicalName: 'Tinospora cordifolia' },
      { _id: 'rm-3', name: 'No Monograph', botanicalName: '' }
    ];
    const entries = [
      { ayurvedicName: 'ashwagandha', botanicalName: 'Withania somnifera', verified: false },
      { ayurvedicName: 'Guduchi', botanicalName: 'Tinospora cordifolia', verified: true }
    ];
    const { model, find } = makeModel(entries);

    const result = await loadBmrPharmacopoeiaReadData({ rawMaterials, PharmacopoeiaEntry: model });

    expect(find).toHaveBeenCalledTimes(1);
    const filter = find.mock.calls[0][0];
    expect(filter.$or).toHaveLength(5);
    expect(result.get('rm-1')).toBe(entries[0]);
    expect(result.get('rm-2')).toBe(entries[1]);
    expect(result.has('rm-3')).toBe(false);
  });

  it('does not query when no raw material has a searchable name', async () => {
    const { model, find } = makeModel([]);
    const result = await loadBmrPharmacopoeiaReadData({
      rawMaterials: [{ _id: 'rm-1', name: ' ', botanicalName: 'Withania somnifera' }],
      PharmacopoeiaEntry: model
    });
    expect(find).not.toHaveBeenCalled();
    expect(result.size).toBe(0);
  });

  it('resolves a material that carries only a name, as an unpopulated ingredient does', async () => {
    const entry = { ayurvedicName: 'Ashwagandha', verified: false };
    const { model } = makeModel([entry]);
    const result = await loadBmrPharmacopoeiaReadData({
      rawMaterials: [{ name: 'Ashwagandha' }],
      PharmacopoeiaEntry: model
    });
    expect(result.get('Ashwagandha')).toBe(entry);
  });

  it('escapes regex metacharacters in material names', async () => {
    const entry = { ayurvedicName: 'A+B', verified: false };
    const { model, find } = makeModel([entry]);
    const result = await loadBmrPharmacopoeiaReadData({
      rawMaterials: [{ _id: 'rm-1', name: 'A+B' }],
      PharmacopoeiaEntry: model
    });
    expect(find.mock.calls[0][0].$or[0].ayurvedicName.test('A+B')).toBe(true);
    expect(find.mock.calls[0][0].$or[0].ayurvedicName.test('AAAB')).toBe(false);
    expect(result.get('rm-1')).toBe(entry);
  });
});
