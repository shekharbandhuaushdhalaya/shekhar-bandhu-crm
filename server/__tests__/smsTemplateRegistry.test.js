const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const SmsTemplate = require('../models/SmsTemplate');
const smsTemplateService = require('../services/smsTemplateService');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await SmsTemplate.deleteMany({});
});

const makeTemplate = overrides => SmsTemplate.create({
  name: 'order-dispatched',
  body: 'Your order {{#var#}} has been dispatched. - Shekhar Bandhu Aushadhalaya',
  category: 'service',
  status: 'approved',
  templateId: '1107160000000001',
  ...overrides,
});

describe('the DLT register decides what may be sent', () => {
  test('a message with no template name is refused', async () => {
    await expect(smsTemplateService.approvedTemplateFor({ purpose: 'service' }))
      .rejects.toMatchObject({ code: 'DLT_TEMPLATE_REQUIRED' });
  });

  test('an unregistered name is refused', async () => {
    await expect(smsTemplateService.approvedTemplateFor({ templateName: 'nope', purpose: 'service' }))
      .rejects.toMatchObject({ code: 'DLT_TEMPLATE_NOT_FOUND' });
  });

  test('a draft is refused even though it is registered', async () => {
    await makeTemplate({ status: 'draft' });
    await expect(smsTemplateService.approvedTemplateFor({ templateName: 'order-dispatched', purpose: 'service' }))
      .rejects.toMatchObject({ code: 'DLT_TEMPLATE_NOT_APPROVED' });
  });

  test('an approved template of the wrong category is refused', async () => {
    await makeTemplate({ category: 'promotional' });
    await expect(smsTemplateService.approvedTemplateFor({ templateName: 'order-dispatched', purpose: 'service' }))
      .rejects.toMatchObject({ code: 'DLT_TEMPLATE_CATEGORY_MISMATCH' });
  });

  test('an approved template of the right category is returned', async () => {
    await makeTemplate();
    const template = await smsTemplateService.approvedTemplateFor({ templateName: 'order-dispatched', purpose: 'service' });
    expect(template.name).toBe('order-dispatched');
    expect(template.templateId).toBe('1107160000000001');
  });

  test('recording approval clears a previous rejection and stamps the date', async () => {
    await makeTemplate({ status: 'rejected', rejectedReason: 'Variable count does not match' });
    const template = await smsTemplateService.recordOperatorDecision({
      templateName: 'order-dispatched', status: 'approved', templateId: '1107160000000002', actor: 'owner',
    });
    expect(template.status).toBe('approved');
    expect(template.rejectedReason).toBe('');
    expect(template.approvedAt).toBeInstanceOf(Date);
    expect(template.templateId).toBe('1107160000000002');
  });

  test('an unknown status is refused rather than stored', async () => {
    await makeTemplate();
    await expect(smsTemplateService.recordOperatorDecision({ templateName: 'order-dispatched', status: 'live' }))
      .rejects.toMatchObject({ code: 'DLT_TEMPLATE_BAD_STATUS' });
  });
});
