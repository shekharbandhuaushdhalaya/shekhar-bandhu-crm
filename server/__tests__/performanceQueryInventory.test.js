'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanFile, makeMarkdown } = require('../scripts/performance-query-inventory');

describe('performance query inventory', () => {
  let directory;
  let sourceFile;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'query-inventory-'));
    sourceFile = path.join(directory, 'productionPlanReadService.js');
    fs.writeFileSync(sourceFile, [
      'async function load(models) {',
      '  return await models.RawMaterialEntry.find({ active: true }).lean();',
      '}',
      '',
    ].join('\n'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('records service-relative paths and awaited model reads', () => {
    const rows = scanFile(sourceFile);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      file: expect.stringMatching(/productionPlanReadService\.js$/),
      model: 'models.RawMaterialEntry',
      lean: true,
      limit: false,
      loop: false,
    });
  });

  test('labels the expanded scope as server source files', () => {
    const report = makeMarkdown([
      {
        file: 'services/productionPlanReadService.js',
        line: 12,
        model: 'models.RawMaterialEntry',
        limit: false,
        lean: true,
        select: false,
        loop: false,
        loopKind: '',
      },
    ], 1);

    expect(report).toContain('server/routes/** and server/services/**');
    expect(report).toContain('| Server source files scanned | 1 |');
    expect(report).toContain('| services/productionPlanReadService.js | 12 |');
  });

  test('the committed inventory matches the tree, so drift fails the suite', () => {
    const script = path.resolve(__dirname, '..', 'scripts', 'performance-query-inventory.js');
    expect(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});
