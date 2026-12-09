const express = require('express');
const request = require('supertest');

jest.mock('../models/Task');
jest.mock('../models/Contact');
jest.mock('../models/Lead');
jest.mock('../models/Notification');
jest.mock('../models/Firm');
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(true) }));
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, _res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', firmId: '507f1f77bcf86cd799439012', name: 'CRM User' };
    next();
  }
}));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());

const toUser = jest.fn();
const emit = jest.fn();

const Task = require('../models/Task');
const Notification = require('../models/Notification');
const Contact = require('../models/Contact');
const Lead = require('../models/Lead');
const Firm = require('../models/Firm');
const router = require('../routes/crm/tasks');

describe('CRM task and lead follow-up workflow', () => {
  let app;
  const id = '507f1f77bcf86cd799439011';
  let query;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.io = { toUser, emit }; next(); });
    app.use('/api/tasks', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    Task.find.mockReturnValue(query);
    Task.countDocuments.mockResolvedValue(0);
    Task.create.mockImplementation(async payload => ({ _id: id, ...payload, toObject() { return { _id: id, ...payload }; } }));
    Contact.exists.mockResolvedValue(true);
    Lead.exists.mockResolvedValue(true);
  });

  test('requires a due date and rejects malformed linked lead identifiers', async () => {
    const missingDate = await request(app).post('/api/tasks').send({ title: 'Call customer' });
    expect(missingDate.status).toBe(400);
    const malformedLink = await request(app).post('/api/tasks').send({
      title: 'Call customer', dueDate: '2026-12-10', leadId: 'not-an-id'
    });
    expect(malformedLink.status).toBe(400);
    expect(Task.create).not.toHaveBeenCalled();
  });

  test('creates a lead-linked follow-up using the persisted model field names', async () => {
    const response = await request(app).post('/api/tasks').send({
      title: 'Call distributor', description: 'Discuss the pending quotation',
      dueDate: '2026-12-10', priority: 'high', status: 'in_progress', leadId: id
    });
    expect(response.status).toBe(201);
    expect(Task.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Call distributor', desc: 'Discuss the pending quotation',
      status: 'in_progress', completed: false, leadId: id,
      assignedBy: null
    }));
    expect(Task.create.mock.calls[0][0]).not.toHaveProperty('description');
  });

  test('sends task creation and reassignment notifications only to the assigned user room', async () => {
    const assignee = '507f1f77bcf86cd799439013';
    Notification.create.mockResolvedValue({ _id: 'notification-1', userId: assignee });

    const created = await request(app).post('/api/tasks').send({
      title: 'Private assigned task',
      dueDate: '2026-12-10',
      assignedTo: assignee
    });
    expect(created.status).toBe(201);
    expect(toUser).toHaveBeenCalledWith(assignee, 'notification_updated', expect.objectContaining({
      _id: 'notification-1',
      userId: assignee
    }));

    toUser.mockClear();
    const existingTask = {
      _id: id,
      title: 'Reassigned private task',
      assignedTo: '507f1f77bcf86cd799439014',
      assignedBy: id,
      save: jest.fn().mockResolvedValue(true)
    };
    Task.findById.mockResolvedValue(existingTask);
    Notification.create.mockResolvedValue({ _id: 'notification-2', userId: assignee });

    const reassigned = await request(app).put('/api/tasks/' + id + '/assign').send({ assignedTo: assignee });
    expect(reassigned.status).toBe(200);
    expect(toUser).toHaveBeenCalledWith(assignee, 'notification_updated', expect.objectContaining({
      _id: 'notification-2',
      userId: assignee
    }));
  });

  test('rejects unsupported filters and malformed assignee filters', async () => {
    expect((await request(app).get('/api/tasks?filter[$ne]=pending')).status).toBe(400);
    expect((await request(app).get('/api/tasks?assignedTo=not-an-id')).status).toBe(400);
    expect(Task.find).not.toHaveBeenCalled();
  });

  test('supports bounded pagination and a tenant-scoped lead filter', async () => {
    const response = await request(app).get('/api/tasks?leadId=' + id + '&page=1&limit=100');
    expect(response.status).toBe(200);
    expect(Task.find).toHaveBeenCalledWith({ leadId: id });
    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(100);
  });

  test('uses explicit task status transitions and records completion time', async () => {
    const task = {
      _id: id, status: 'pending', completed: false, completedAt: null,
      save: jest.fn().mockResolvedValue(true)
    };
    Task.findById.mockResolvedValue(task);
    const response = await request(app).patch('/api/tasks/' + id + '/status').send({ status: 'completed' });
    expect(response.status).toBe(200);
    expect(task.status).toBe('completed');
    expect(task.completed).toBe(true);
    expect(task.completedAt).toBeInstanceOf(Date);
    expect(task.save).toHaveBeenCalled();
  });


  test('returns the active firm reminder policy without exposing another firm', async () => {
    const firm = { settings: { taskOverduePolicy: { enabled: false, escalationAfterHours: 48, revision: 3 } } };
    const lean = jest.fn().mockResolvedValue(firm);
    const select = jest.fn(() => ({ lean }));
    Firm.findById.mockReturnValue({ select });

    const response = await request(app).get('/api/tasks/reminder-policy');

    expect(response.status).toBe(200);
    expect(Firm.findById).toHaveBeenCalledWith('507f1f77bcf86cd799439012');
    expect(response.body).toMatchObject({
      enabled: false, escalationAfterHours: 48, escalationRecipient: 'assignedBy', version: '1.1.3'
    });
  });

  test('updates only the active firm reminder policy and rejects unbounded escalation', async () => {
    const firm = {
      settings: { existingSetting: true },
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(true)
    };
    Firm.findById.mockResolvedValue(firm);

    const invalid = await request(app).put('/api/tasks/reminder-policy').send({
      enabled: true, escalationAfterHours: 1
    });
    expect(invalid.status).toBe(400);
    expect(Firm.findById).not.toHaveBeenCalled();

    const response = await request(app).put('/api/tasks/reminder-policy').send({
      enabled: false, escalationAfterHours: 48
    });
    expect(response.status).toBe(200);
    expect(firm.settings.existingSetting).toBe(true);
    expect(firm.settings.taskOverduePolicy).toMatchObject({
      enabled: false, escalationAfterHours: 48, revision: 1
    });
    expect(firm.markModified).toHaveBeenCalledWith('settings');
    expect(firm.save).toHaveBeenCalled();
    expect(response.body.version).toBe('1.1.1');
  });

  test('rescheduling an overdue task clears both reminder and escalation claims', async () => {
    const task = {
      _id: id,
      title: 'Follow up with customer',
      dueDate: new Date('2026-12-08T10:00:00.000Z'),
      status: 'pending',
      completed: false,
      assignedTo: id,
      assignedBy: id,
      overdueNotifiedAt: new Date('2026-12-08T11:00:00.000Z'),
      overdueReminderPolicyVersion: '1.0.0',
      overdueEscalatedAt: new Date('2026-12-08T12:00:00.000Z'),
      overdueEscalationPolicyVersion: '1.0.0',
      save: jest.fn().mockResolvedValue(true),
      toObject() { return { ...this }; }
    };
    Task.findById.mockResolvedValue(task);

    const response = await request(app).put('/api/tasks/' + id).send({
      dueDate: '2026-12-12T10:00:00.000Z'
    });

    expect(response.status).toBe(200);
    expect(new Date(task.dueDate)).toEqual(new Date('2026-12-12T10:00:00.000Z'));
    expect(task.overdueNotifiedAt).toBeNull();
    expect(task.overdueReminderPolicyVersion).toBeNull();
    expect(task.overdueEscalatedAt).toBeNull();
    expect(task.overdueEscalationPolicyVersion).toBeNull();
    expect(task.save).toHaveBeenCalled();
  });

});
