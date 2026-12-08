const Doctor = require('../models/Doctor');
const Customer = require('../models/Customer');
const DoctorApprovalRequest = require('../models/DoctorApprovalRequest');
const SalesHierarchyNode = require('../models/SalesHierarchyNode');
const DoctorAssignmentAudit = require('../models/DoctorAssignmentAudit');

describe('MR doctor governance data contracts', () => {
  test('doctor records distinguish pending nominations from active approved HCPs', () => {
    expect(Doctor.schema.path('approvalStatus').enumValues).toEqual([
      'pending', 'approved', 'returned_for_correction', 'rejected'
    ]);
    expect(Doctor.schema.path('isActive').defaultValue).toBe(true);
    expect(Doctor.schema.path('assignmentHistory')).toBeDefined();
    expect(Doctor.schema.path('approvedBy')).toBeDefined();
  });

  test('sample quotas are optional but only non-negative whole units are valid', () => {
    const quota = Doctor.schema.path('monthlySampleQuota');
    expect(quota.options.min).toBe(0);
    expect(quota.options.validate.validator(0)).toBe(true);
    expect(quota.options.validate.validator(10)).toBe(true);
    expect(quota.options.validate.validator(1.5)).toBe(false);
    expect(quota.options.validate.validator(-1)).toBe(false);
  });

  test('approval requests retain ordered, attributable steps and decisions', () => {
    expect(DoctorApprovalRequest.schema.path('status').enumValues).toEqual([
      'pending', 'approved', 'rejected', 'returned_for_correction', 'cancelled'
    ]);
    const step = DoctorApprovalRequest.schema.path('approvalChain').schema;
    expect(step.path('approverUserId').isRequired).toBe(true);
    expect(step.path('levelOrder')).toBeDefined();
    expect(step.path('delegatedToUserId')).toBeDefined();
    expect(step.path('dueAt')).toBeDefined();
    expect(DoctorApprovalRequest.schema.path('events')).toBeDefined();
    expect(DoctorApprovalRequest.schema.path('duplicateCheckStatus').enumValues).toEqual([
      'clear', 'possible_match', 'reviewed'
    ]);
  });

  test('hierarchy seats support configurable levels, parent links and territory scope', () => {
    expect(SalesHierarchyNode.schema.path('userId').isRequired).toBe(true);
    expect(SalesHierarchyNode.schema.path('title').isRequired).toBe(true);
    expect(SalesHierarchyNode.schema.path('levelKey').isRequired).toBe(true);
    expect(SalesHierarchyNode.schema.path('levelOrder').options.min).toBe(1);
    expect(SalesHierarchyNode.schema.path('parentUserId')).toBeDefined();
    expect(SalesHierarchyNode.schema.path('territories')).toBeDefined();
    expect(SalesHierarchyNode.schema.path('delegatedToUserId')).toBeDefined();
  });

  test('territory and doctor reassignment audit requires actor and reason', () => {
    expect(DoctorAssignmentAudit.schema.path('changedBy').isRequired).toBe(true);
    expect(DoctorAssignmentAudit.schema.path('reason').isRequired).toBe(true);
    expect(DoctorAssignmentAudit.schema.path('doctorChanges')).toBeDefined();
  });

  test('customer directory separates B2C, B2B and healthcare professionals', () => {
    expect(Customer.schema.path('customerSegment').enumValues).toEqual(['b2c', 'b2b', 'doctor']);
    expect(Customer.schema.path('linkedDoctorId')).toBeDefined();
    expect(Customer.schema.path('partySubType').enumValues).toContain('hospital');
    expect(Customer.schema.path('customerLifecycleStatus').enumValues).toEqual([
      'lead', 'prospect', 'active', 'dormant', 'blocked'
    ]);
  });
});
