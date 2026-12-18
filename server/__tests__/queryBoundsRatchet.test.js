'use strict';

const { scanTree } = require('../scripts/performance-query-inventory');

// A read with no limit() leaves the page size to the data, so the cost of a
// screen grows with the firm's history. The count is pinned rather than capped:
// paying one down without lowering the pin fails, so the number can only fall.
// Raising it needs a reviewer to agree the read is bounded by something the
// scanner cannot see (a unique key, a single-document lookup, a capped array).
const UNBOUNDED_READS = 162;

describe('query bounds ratchet', () => {
  test('the number of unbounded Model.find reads only falls', () => {
    const { rows } = scanTree();
    const unbounded = rows.filter((row) => !row.limit);

    if (unbounded.length > UNBOUNDED_READS) {
      const added = unbounded.slice(-5).map((row) => `${row.file}:${row.line}`);
      throw new Error(
        `Unbounded Model.find grew from ${UNBOUNDED_READS} to ${unbounded.length}. ` +
        `Add a limit() or pass a bounded filter; newest reads: ${added.join(', ')}`,
      );
    }

    if (unbounded.length < UNBOUNDED_READS) {
      throw new Error(
        `Unbounded Model.find fell from ${UNBOUNDED_READS} to ${unbounded.length}. ` +
        `Lower UNBOUNDED_READS in ${__filename} to ${unbounded.length} so the gain is kept.`,
      );
    }

    expect(unbounded).toHaveLength(UNBOUNDED_READS);
  });
});
