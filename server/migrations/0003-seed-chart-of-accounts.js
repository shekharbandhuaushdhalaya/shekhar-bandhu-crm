/**
 * Seeds the chart of accounts every firm starts with, so an invoice can post to the
 * ledger on day one instead of failing because the firm has not been set up.
 *
 * Idempotent: an account that already exists by code is left untouched, so a firm that
 * renamed "Sundry debtors" keeps its name on re-run.
 */

const { ACCOUNTS } = require('./chartOfAccounts');

module.exports = {
  id: '0003-seed-chart-of-accounts',
  description: 'Seed the standard chart of accounts for every firm',
  ACCOUNTS,
  async up({ mongoose, log }) {
    const db = mongoose.connection.db;
    const firms = await db.collection('firms').find({}, { projection: { _id: 1 } }).toArray();
    const now = new Date();
    let inserted = 0;
    for (const firm of firms) {
      for (const account of ACCOUNTS) {
        const result = await db.collection('ledgeraccounts').updateOne(
          { firmId: firm._id, code: account.code },
          {
            $setOnInsert: {
              code: account.code,
              name: account.name,
              type: account.type,
              ...(account.systemKey ? { systemKey: account.systemKey } : {}),
              isGroup: Boolean(account.isGroup),
              parentCode: account.parentCode || '',
              isActive: true,
              description: '',
              firmId: firm._id,
              createdAt: now,
              updatedAt: now,
            },
          },
          { upsert: true },
        );
        if (result.upsertedCount) inserted += 1;
      }
    }
    if (log) log(`seeded ${inserted} ledger account(s) across ${firms.length} firm(s)`);
    return { firms: firms.length, inserted };
  },
};
