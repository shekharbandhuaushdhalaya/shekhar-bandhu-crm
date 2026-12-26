import { ApiClient } from './client';
import { sessionMethods } from './domains/session';
import { crmMethods } from './domains/crm';
import { salesMethods } from './domains/sales';
import { inventoryMethods } from './domains/inventory';
import { purchasingMethods } from './domains/purchasing';
import { financeMethods } from './domains/finance';
import { manufacturingMethods } from './domains/manufacturing';
import { fieldforceMethods } from './domains/fieldforce';
import { approvalsMethods } from './domains/approvals';
import { decisionMethods } from './domains/decisions';
import { automationMethods } from './domains/automation';
import { accountingMethods } from './domains/accounting';
import { consentMethods } from './domains/consent';
import { taskMethods } from './domains/tasks';
import { feedbackMethods } from './domains/feedback';
import { privacyMethods } from './domains/privacy';

// Each domain module owns a slice of the client and augments its interface;
// the prototype merge keeps `api.<method>()` a single flat surface for callers.
Object.assign(
  ApiClient.prototype,
  sessionMethods,
  crmMethods,
  salesMethods,
  inventoryMethods,
  purchasingMethods,
  financeMethods,
  manufacturingMethods,
  fieldforceMethods,
  approvalsMethods,
  decisionMethods,
  automationMethods,
  accountingMethods,
  consentMethods,
  taskMethods,
  feedbackMethods,
  privacyMethods,
);
