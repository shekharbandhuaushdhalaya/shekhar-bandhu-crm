require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
const Firm = require('../models/Firm');
const RolePermission = require('../models/RolePermission');
const { runWithTenant } = require('../utils/tenantContext');

// Minimum bundles for the two new personas. Cash access is not a role permission at
// all: it stays the per-user flag (canAccessCash), so no bundle can hand it out.
const WORKSPACE_ROLE_BUNDLES = [
  {
    role: 'accountant',
    workspaceProfile: 'accounts',
    label: 'Accountant',
    description: 'Finance workspace: invoices, payments, ageing, GST and reports',
    permissions: [
      'invoice:view', 'payment:view', 'payment:create', 'report:view',
      'inventory:view', 'product:view', 'customer:view', 'vendor:view',
      'order:view', 'quotation:view', 'salesreturn:view', 'challan:view',
      'dispatch:view', 'stockmovement:view', 'pricing:view',
    ],
  },
  {
    role: 'factory_worker',
    workspaceProfile: 'factory',
    label: 'Factory Worker',
    description: 'Shop-floor workspace: batch stages, scanning and material issue, no prices',
    permissions: [
      'manufacturing:view', 'manufacturing:complete', 'inventory:view',
      'product:view', 'quality:view', 'stockmovement:view',
    ],
  },
];

function printPlan(plan) {
  for (const { firm, bundles } of plan) {
    console.log(`[workspace-roles] firm ${firm.name || firm._id} (${firm._id})`);
    for (const bundle of bundles) {
      console.log(`  - ${bundle.role} [${bundle.workspaceProfile}] ${bundle.action}`);
      console.log(`    ${bundle.permissions.join(', ') || '(existing role, permissions untouched)'}`);
    }
  }
}

async function planWorkspaceRoles() {
  const firms = await Firm.find({}).select('name').lean();
  const plan = [];
  for (const firm of firms) {
    const bundles = [];
    for (const bundle of WORKSPACE_ROLE_BUNDLES) {
      const existing = await runWithTenant({ firmId: firm._id }, () => RolePermission.findOne({ role: bundle.role }).lean());
      bundles.push({ ...bundle, action: existing ? 'exists (skipped)' : 'create' });
    }
    plan.push({ firm, bundles });
  }
  return plan;
}

async function applyWorkspaceRoles(plan) {
  let created = 0;
  for (const { firm, bundles } of plan) {
    for (const bundle of bundles) {
      if (bundle.action !== 'create') continue;
      await runWithTenant({ firmId: firm._id }, () => RolePermission.create({
        firmId: firm._id,
        role: bundle.role,
        permissions: bundle.permissions,
        label: bundle.label,
        description: bundle.description,
        isCustom: true,
        workspaceProfile: bundle.workspaceProfile,
      }));
      created += 1;
      console.log(`[workspace-roles] created ${bundle.role} for firm ${firm._id}`);
    }
  }
  return created;
}

if (require.main === module) {
  const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/shekhar-bandhu-crm';
  const apply = process.argv.includes('--apply');
  mongoose.connect(MONGO_URI)
    .then(async () => {
      const { host, name } = mongoose.connection;
      console.log(`[workspace-roles] Connected to ${host}/${name}`);
      const plan = await planWorkspaceRoles();
      printPlan(plan);
      if (!apply) {
        console.log('[workspace-roles] Dry run. Review the table above, then re-run with --apply.');
      } else {
        const created = await applyWorkspaceRoles(plan);
        console.log(`[workspace-roles] Created ${created} role(s).`);
      }
      await mongoose.disconnect();
    })
    .catch(err => {
      console.error('[workspace-roles] Failed:', err.message);
      process.exitCode = 1;
    });
}

module.exports = { WORKSPACE_ROLE_BUNDLES, planWorkspaceRoles, applyWorkspaceRoles };
