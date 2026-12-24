/**
 * C3: the DLT register becomes observable before it becomes enforced.
 *
 * The audit found that no send path names a template, so `approvedTemplateFor` was never
 * consulted on a real send. These tests pin the three modes and — importantly — that the
 * default changes nothing: `off` must behave exactly as the code did before C3.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../utils/whatsappService', () => ({
  sendWhatsAppNotification: jest.fn(),
}));

const SmsTemplate = require('../models/SmsTemplate');
const { sendWhatsAppNotification } = require('../utils/whatsappService');
const logger = require('../utils/logger');
const { dltTemplateMode } = require('../utils/featureFlags');
const smsTemplateService = require('../services/smsTemplateService');
const { sendMultiChannelNotification } = require('../services/smsFallbackService');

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
  jest.clearAllMocks();
  delete process.env.DLT_TEMPLATE_MODE;
  delete process.env.NODE_ENV;
  await SmsTemplate.deleteMany({});
  // WhatsApp fails so every call reaches the SMS fallback, which is where the gate lives.
  sendWhatsAppNotification.mockResolvedValue({ success: false, error: 'not configured' });
  jest.spyOn(logger, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

const approved = (overrides = {}) => SmsTemplate.create({
  name: 'visit-summary',
  body: 'Your visit summary is ready.',
  category: 'service',
  status: 'approved',
  templateId: '1107160000000009',
  ...overrides,
});

describe('the flag', () => {
  test('is off unless the deployment says warn or block', () => {
    expect(dltTemplateMode({})).toBe('off');
    expect(dltTemplateMode({ DLT_TEMPLATE_MODE: '' })).toBe('off');
    expect(dltTemplateMode({ DLT_TEMPLATE_MODE: ' BLOCK ' })).toBe('block');
    expect(dltTemplateMode({ DLT_TEMPLATE_MODE: 'Warn' })).toBe('warn');
  });

  test('a misspelt value falls back to off, never to block', () => {
    expect(dltTemplateMode({ DLT_TEMPLATE_MODE: 'blok' })).toBe('off');
    expect(dltTemplateMode({ DLT_TEMPLATE_MODE: 'true' })).toBe('off');
  });
});

describe('off (the default)', () => {
  test('a send that names no template is not looked at, as before C3', async () => {
    const findOne = jest.spyOn(SmsTemplate, 'findOne');
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', source: 'visit_summary' });
    expect(result).toMatchObject({ success: true, simulated: true, channel: 'sms_fallback' });
    expect(findOne).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining('[DLT'));
  });

  test('a send that names a template is still refused when the template is not approved', async () => {
    await approved({ status: 'draft' });
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', templateName: 'visit-summary' });
    expect(result).toMatchObject({ success: false, code: 'DLT_TEMPLATE_NOT_APPROVED' });
  });

  test('a send that names an approved template goes through', async () => {
    await approved();
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', templateName: 'visit-summary' });
    expect(result).toMatchObject({ success: true, simulated: true });
  });
});

describe('warn', () => {
  beforeEach(() => { process.env.DLT_TEMPLATE_MODE = 'warn'; });

  test('names the call site, the purpose and the missing template in one line', async () => {
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'marketing', source: 'campaign' });
    expect(result).toMatchObject({ success: true, simulated: true });
    const line = logger.warn.mock.calls.map(([message]) => message).find((message) => message.includes('[DLT warn]'));
    expect(line).toContain('site=campaign');
    expect(line).toContain('purpose=marketing');
    expect(line).toContain('template=(none named)');
    expect(line).toContain('verdict=DLT_TEMPLATE_REQUIRED');
  });

  test('refuses exactly what off refuses, and says why in the log', async () => {
    await approved({ status: 'draft' });
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', templateName: 'visit-summary' });
    expect(result).toMatchObject({ success: false, code: 'DLT_TEMPLATE_NOT_APPROVED' });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('verdict=DLT_TEMPLATE_NOT_APPROVED'));
  });

  test('an approved template logs ok and sends', async () => {
    await approved();
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', templateName: 'visit-summary' });
    expect(result).toMatchObject({ success: true, simulated: true });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('verdict=ok'));
  });

  test('a site that passes no source is named rather than guessed', async () => {
    await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service' });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('site=unspecified'));
  });
});

describe('block', () => {
  beforeEach(() => { process.env.DLT_TEMPLATE_MODE = 'block'; });

  test('refuses a fallback that names no template', async () => {
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', source: 'visit_summary' });
    expect(result).toMatchObject({ success: false, channel: 'sms_fallback', code: 'DLT_TEMPLATE_REQUIRED' });
    expect(result.simulated).toBeUndefined();
  });

  test('still sends when the named template is approved', async () => {
    await approved();
    const result = await sendMultiChannelNotification('9876543210', 'Hello', { purpose: 'service', templateName: 'visit-summary' });
    expect(result).toMatchObject({ success: true, simulated: true });
  });
});

describe('the classifier', () => {
  test('reports the same codes the throwing helper raises', async () => {
    await approved({ category: 'promotional' });
    const verdict = await smsTemplateService.classifyTemplate({ templateName: 'visit-summary', purpose: 'service' });
    expect(verdict).toMatchObject({ ok: false, code: 'DLT_TEMPLATE_CATEGORY_MISMATCH' });
    await expect(smsTemplateService.approvedTemplateFor({ templateName: 'visit-summary', purpose: 'service' }))
      .rejects.toMatchObject({ code: 'DLT_TEMPLATE_CATEGORY_MISMATCH' });
  });

  test('off with no template name returns without a database query', async () => {
    const findOne = jest.spyOn(SmsTemplate, 'findOne');
    await expect(smsTemplateService.dltGate({ mode: 'off', site: 'x', purpose: 'service' })).resolves.toBeNull();
    expect(findOne).not.toHaveBeenCalled();
  });
});
