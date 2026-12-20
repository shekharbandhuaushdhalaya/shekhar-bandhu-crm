const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

// A control that renders without its permission is a 403 the user discovers by tapping. Each
// test below pins three things together: the client checks a permission, the client calls the
// route that needs it, and the server route really asks for that permission.

test('cancelling an order is gated on order:cancel and uses the dedicated route', () => {
  const drawer = read('features/orders/OrderDetailDrawer.tsx');
  assert.match(drawer, /perm\.can\('order:cancel'\)/, 'the drawer must check order:cancel');
  assert.match(drawer, /onCancelOrder/, 'the drawer must offer the cancel action it gates');

  const screen = read('screens/integrated/RouteScreen_orders.tsx');
  assert.match(screen, /api\.cancelOrder\(/, 'the confirm must call the cancel endpoint');
  assert.match(screen, /destructive: true/, 'cancelling is destructive and must say so');

  const domain = read('utils/api/domains/crm.ts');
  assert.match(domain, /orders\/\$\{id\}\/cancel/, 'the client must call PATCH /orders/:id/cancel');
  assert.match(
    read('../server/routes/sales/orders.js'),
    /router\.patch\('\/:id\/cancel', authorize\('order:cancel'\)/,
    'the route the control calls must require order:cancel',
  );
});

test('deleting a task is gated on task:delete and uses the delete route', () => {
  const screen = read('features/tasks/TasksScreen.tsx');
  assert.match(screen, /can\('task:delete'\)/, 'the task list must check task:delete');
  assert.match(screen, /api\.deleteTask\(/, 'the gated control must call deleteTask');
  assert.match(screen, /destructive: true/, 'deleting is destructive and must say so');

  assert.match(
    read('../server/routes/crm/tasks.js'),
    /router\.delete\('\/:id', authorize\('task:delete'\)/,
    'the route the control calls must require task:delete',
  );
});

test('a stage is verified only by someone who did not perform it, gated on manufacturing:verify', () => {
  const tab = read('features/manufacturing/components/BatchProductionsTab.tsx');
  assert.match(tab, /canVerifyStage/, 'the stage log must accept the permission flag');
  assert.match(tab, /performedBy/, 'the performer must be excluded, because the server rejects self-verification');
  assert.match(tab, /verifiedByName/, 'a verified stage must show who signed it');

  const content = read('features/manufacturing/components/ManufacturingTabContent.tsx');
  assert.match(content, /can\('manufacturing:verify'\)/, 'the permission flag must come from the catalogue');
  assert.match(content, /user\?\.id/, 'the performer check needs the signed-in user');

  assert.match(
    read('utils/api/domains/manufacturing.ts'),
    /batch-productions\/\$\{id\}\/stage\/\$\{stageIndex\}\/verify/,
    'the client must call the stage verify route',
  );
  assert.match(
    read('../server/routes/manufacturing/batchProductions/lifecycle.js'),
    /router\.patch\('\/:id\/stage\/:stageIndex\/verify', authorize\('manufacturing:verify'\)/,
    'the route the control calls must require manufacturing:verify',
  );
});

test('editing a draft challan is gated on challan:edit and only offered while it is a draft', () => {
  const screen = read('screens/integrated/RouteScreen_sales-workspace.tsx');
  assert.match(screen, /perm\.can\('challan:edit'\)/, 'the challan row must check challan:edit');
  assert.match(screen, /setEditingChallan\(ch\)/, 'the gated control must open the editor');
  assert.match(screen, /EditDraftChallanModal/, 'the editor must be mounted');

  const modal = read('features/sales-workspace/EditDraftChallanModal.tsx');
  assert.match(modal, /api\.updateChallan\(/, 'saving must call the update endpoint');
  assert.match(modal, /destinationWarehouseId/, 'a transfer must be able to move its destination');

  const domain = read('utils/api/domains/sales.ts');
  assert.match(domain, /challans\/\$\{id\}`[\s\S]{0,120}method: 'PUT'/, 'the client must call PUT /challans/:id');
  assert.match(
    read('../server/routes/sales/challans.js'),
    /router\.put\('\/:id', authorize\('challan:edit'\)/,
    'the route the control calls must require challan:edit',
  );
});

test('a customer special price is gated on pricing:delete and deletes through the item route', () => {
  const modal = read('features/parties/customers/modals/CustomerDetailModal.tsx');
  assert.match(modal, /perm\.can\('pricing:delete'\)/, 'the pricing list must check pricing:delete');
  assert.match(modal, /handleDeletePricing/, 'the gated control must be wired to the handler');
  assert.match(modal, /destructive: true/, 'removing a price is destructive and must say so');
  assert.match(modal, /pays the list price/, 'the confirm must name what returns');

  const editor = read('features/parties/customers/modals/CustomerPricingModal.tsx');
  assert.match(editor, /api\.saveCustomerPricing\(/, 'the editor must upsert through the pricing route');

  const domain = read('utils/api/domains/sales.ts');
  assert.match(domain, /customer-pricing\/\$\{encodeURIComponent\(customerId\)\}\/\$\{itemType\}\/\$\{encodeURIComponent\(itemId\)\}/, 'the client must call DELETE /customer-pricing/:customerId/:itemType/:itemId');
  assert.match(domain, /customer-pricing\/\$\{encodeURIComponent\(customerId\)\}`/, 'the client must call PUT /customer-pricing/:customerId');

  const route = read('../server/routes/sales/customerPricing.js');
  assert.match(route, /router\.delete\('\/:customerId\/:itemType\/:itemId', authorize\('pricing:delete'\)/, 'the route the control calls must require pricing:delete');
  assert.match(route, /router\.put\('\/:customerId', authorize\('pricing:edit'\)/, 'the upsert the editor calls must require pricing:edit');
  assert.match(route, /\.\.\.\(productId \? \{ productId \} : \{ rawMaterialId \}\)/, 'the upsert must write the item, or the inserted rule prices nothing');
});

test('commission policy approval is gated on commission:approve and refuses the proposer', () => {
  const panel = read('features/sales-workspace/CommissionPoliciesPanel.tsx');
  assert.match(panel, /perm\.can\('commission:approve'\)/, 'the policy list must check commission:approve');
  assert.match(panel, /perm\.can\('commission:manage'\)/, 'proposing a policy must check commission:manage');
  assert.match(panel, /api\.approveCommissionPolicy\(/, 'the gated control must call the approve route');
  assert.match(panel, /api\.rejectCommissionPolicy\(/, 'the gated control must call the reject route');
  assert.match(panel, /createdByUserId/, 'the proposer must be readable so the same person is not offered approve');
  assert.match(panel, /mine/, 'approve and reject must be withheld from the proposer');
  assert.match(panel, /destructive: true|Reject/, 'rejecting must be offered as the negative decision');

  const screen = read('screens/integrated/RouteScreen_sales-workspace.tsx');
  assert.match(screen, /perm\.can\('commission:view'\)/, 'the policies section must be behind commission:view');
  assert.match(screen, /CommissionPoliciesPanel/, 'the gated section must be mounted');

  const domain = read('utils/api/domains/fieldforce.ts');
  assert.match(domain, /mr-incentives\/commission-policies`/, 'the client must call GET /mr-incentives/commission-policies');
  assert.match(domain, /commission-policies\/\$\{encodeURIComponent\(id\)\}\/approve/, 'the client must call POST .../:id/approve');
  assert.match(domain, /commission-policies\/\$\{encodeURIComponent\(id\)\}\/reject/, 'the client must call POST .../:id/reject');

  const route = read('../server/routes/crm/mrIncentives.js');
  assert.match(route, /router\.post\('\/commission-policies', authorize\('commission:manage'\)/, 'creating must require commission:manage');
  assert.match(route, /router\.post\('\/commission-policies\/:id\/approve', authorize\('commission:approve'\)/, 'approving must require commission:approve');
  assert.match(route, /router\.post\('\/commission-policies\/:id\/reject', authorize\('commission:approve'\)/, 'rejecting is the negative half of commission:approve');
});

test('internal audits and training records are gated on manufacturing:audit', () => {
  const panel = read('features/compliance/QualityAuditsPanel.tsx');
  assert.match(panel, /api\.createInternalAudit\(/, 'scheduling must call the audit create route');
  assert.match(panel, /api\.updateInternalAudit\(/, 'starting and completing must call the audit update route');
  assert.match(panel, /api\.createTrainingRecord\(/, 'recording training must call the training create route');
  assert.match(panel, /api\.getFirmOperators\(/, 'the operator picker must resolve colleagues inside the firm');

  const screen = read('screens/integrated/RouteScreen_compliance.tsx');
  assert.match(screen, /perm\.can\('manufacturing:audit'\)/, 'the registers must be behind manufacturing:audit');
  assert.match(screen, /<AuditRegisterPanel units=\{warehouses\} \/>/, 'the audit register must be mounted behind the gate');
  assert.match(screen, /<TrainingRegisterPanel currentUserId=\{user\?\.id\} \/>/, 'the training register must be mounted behind the gate');
  assert.match(screen, /tab === 'audits' && canAudit/, 'the audit tab must render only for a caller holding manufacturing:audit');
  assert.match(screen, /tab === 'training' && canAudit/, 'the training tab must render only for a caller holding manufacturing:audit');

  const domain = read('utils/api/domains/manufacturing.ts');
  assert.match(domain, /quality-audits\/internal-audits/, 'the client must call the internal audit route');
  assert.match(domain, /quality-audits\/training-records/, 'the client must call the training record route');
  assert.match(domain, /quality-audits\/operators/, 'the client must call the operator list route');

  assert.match(panel, /can\('manufacturing:edit'\)/, 'verifying training evidence must check manufacturing:edit');
  assert.match(panel, /api\.verifyTrainingRecord\(/, 'the review control must call the verify route');
  assert.match(panel, /trainedByUser/, 'the trainer must be excluded, because the server rejects self-verification');
  assert.match(
    read('utils/api/domains/manufacturing.ts'),
    /manufacturing\/training-records\/\$\{encodeURIComponent\(id\)\}\/verify/,
    'the client must call PATCH /manufacturing/training-records/:id/verify',
  );
  assert.match(
    read('../server/routes/manufacturing/trainingRecords.js'),
    /router\.patch\('\/:id\/verify', authorize\('manufacturing:edit'\)/,
    'the verify route must require manufacturing:edit',
  );

  const route = read('../server/routes/manufacturing/qualityAudits.js');
  assert.match(route, /router\.post\('\/internal-audits', authorize\('manufacturing:audit'\)/, 'creating an audit must require manufacturing:audit');
  assert.match(route, /router\.patch\('\/internal-audits\/:id', authorize\('manufacturing:audit'\)/, 'updating an audit must require manufacturing:audit');
  assert.match(route, /router\.post\('\/training-records', authorize\('manufacturing:audit'\)/, 'recording training must require manufacturing:audit');
  assert.match(route, /router\.get\('\/operators', authorize\('manufacturing:audit'\)/, 'the operator list must need only the audit permission');
});

test('correcting a released batch is gated on manufacturing:correctReleased and asks for a reason', () => {
  const tab = read('features/manufacturing/components/BatchProductionsTab.tsx');
  assert.match(tab, /canCorrectReleased/, 'the released batch must accept the permission flag');
  assert.match(tab, /onCorrectReleased\(batch\)/, 'the gated control must open the correction dialog');

  const content = read('features/manufacturing/components/ManufacturingTabContent.tsx');
  assert.match(content, /can\('manufacturing:correctReleased'\)/, 'the permission flag must come from the catalogue');
  assert.match(content, /CorrectReleasedBatchModal/, 'the correction dialog must be mounted');

  const modal = read('features/manufacturing/modals/CorrectReleasedBatchModal.tsx');
  assert.match(modal, /api\.correctReleasedBatch\(/, 'saving must call the correction route');
  assert.match(modal, /reason/, 'a released batch cannot be corrected without a reason');
  assert.match(modal, /Change at least one value/, 'a correction that changes nothing must be refused client-side');

  assert.match(
    read('utils/api/domains/manufacturing.ts'),
    /batch-productions\/\$\{encodeURIComponent\(id\)\}\/correct/,
    'the client must call PATCH /batch-productions/:id/correct',
  );
  assert.match(
    read('../server/routes/manufacturing/batchProductions/corrections.js'),
    /router\.patch\('\/:id\/correct', authorize\('manufacturing:correctReleased'\)/,
    'the route the control calls must require manufacturing:correctReleased',
  );
});

test('a cancelled order cannot be reached through the status endpoint', () => {
  const orders = read('../server/routes/sales/orders.js');
  assert.match(orders, /USE_CANCEL_ENDPOINT/, 'the status route must keep refusing cancellation');
  assert.doesNotMatch(
    read('screens/integrated/RouteScreen_orders.tsx'),
    /updateOrderStatus\([^)]*'cancelled'/,
    'no screen may cancel through the status route',
  );
});
