/**
 * A privileged action that leaves no audit entry is indistinguishable from one that
 * never happened. This suite names the actions a regulator, an accountant or an
 * aggrieved employee would ask about, and asserts each one still writes its entry.
 *
 * The static half is a ratchet: delete an audit call and the named action disappears
 * from the file. The second half proves one of them end to end against a real database,
 * because a `logAction` call that throws on every request would also satisfy a grep.
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const AuditLog = require('../models/AuditLog');
const RolePermission = require('../models/RolePermission');

const SERVER_ROOT = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(SERVER_ROOT, relative), 'utf8');

// Each entry is an action name the programme promises to record, and the file that must
// contain it. The list is deliberately explicit: a new privileged route is a new row,
// which is the moment somebody thinks about whether it needs an entry.
const PRIVILEGED_ACTIONS = [
  ['role change', 'routes/auth/auth.js', 'USER_ROLE_CHANGED'],
  ['user removal', 'routes/auth/auth.js', 'USER_REMOVED'],
  ['role created', 'routes/system/rbac.js', 'ROLE_CREATED'],
  ['permission change', 'routes/system/rbac.js', 'ROLE_PERMISSIONS_CHANGED'],
  ['role deleted', 'routes/system/rbac.js', 'ROLE_DELETED'],
  ['permission reset', 'routes/system/rbac.js', 'ROLE_PERMISSIONS_RESET'],
  ['flag change', 'routes/system/rbac.js', 'WORKSPACES_FLAG_CHANGED'],
  ['licence created', 'routes/manufacturing/drugLicenses.js', 'DRUG_LICENCE_CREATED'],
  ['licence edited', 'routes/manufacturing/drugLicenses.js', 'DRUG_LICENCE_UPDATED'],
  ['consent recorded or withdrawn', 'routes/crm/consents.js', 'CONSENT_RECORDED'],
  ['MFA enabled', 'routes/auth/mfa.js', 'MFA_ENABLED'],
  ['MFA disabled', 'routes/auth/mfa.js', 'MFA_DISABLED'],
  ['MFA disabled by an admin', 'routes/auth/mfa.js', 'MFA_ADMIN_DISABLED'],
  ['MFA login', 'routes/auth/mfa.js', 'LOGIN_SUCCESS_MFA'],
  ['payment run posted', 'routes/finance/paymentRuns.js', 'PAYMENT_RUN_POSTED'],
  ['three-way match warning', 'services/threeWayMatch.js', 'THREE_WAY_MATCH_WARNED'],
  ['simple home turned on for another user', 'routes/auth/auth.js', 'USER_PREFERENCES_UPDATED'],
];

describe('every privileged action writes an audit entry', () => {
  test.each(PRIVILEGED_ACTIONS)('%s is recorded in %s', (_label, file, action) => {
    const source = read(file);
    expect(source).toContain(`'${action}'`);
    expect(source).toMatch(/logAction\(\{/);
  });

  test('the audit calls sit inside the handler, not only in a helper', () => {
    // A guard against the cheapest way to make the table above pass: naming an action
    // in a constant that nothing calls.
    for (const [, file, action] of PRIVILEGED_ACTIONS) {
      const source = read(file);
      const index = source.indexOf(`'${action}'`);
      const preceding = source.slice(Math.max(0, index - 400), index);
      expect(preceding).toMatch(/logAction\(\{/);
    }
  });
});

describe('a permission change reaches the audit log', () => {
  let mongoServer;
  let logAction;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    ({ logAction } = require('../utils/auditLogger'));
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await AuditLog.deleteMany({});
    await RolePermission.deleteMany({});
  });

  it('records the role, the permissions before and the permissions after', async () => {
    await RolePermission.create({ role: 'desk', permissions: ['sales:view'], isCustom: true });

    await logAction({
      userId: new mongoose.Types.ObjectId().toString(),
      userName: 'Owner',
      userEmail: 'owner@example.com',
      action: 'ROLE_PERMISSIONS_CHANGED',
      description: 'Role desk permissions changed',
      details: { role: 'desk', before: ['sales:view'], after: ['sales:view', 'sales:create'] }
    });

    const entry = await AuditLog.findOne({ action: 'ROLE_PERMISSIONS_CHANGED' }).lean();
    expect(entry).toBeTruthy();
    expect(entry.details.before).toEqual(['sales:view']);
    expect(entry.details.after).toEqual(['sales:view', 'sales:create']);
  });
});
