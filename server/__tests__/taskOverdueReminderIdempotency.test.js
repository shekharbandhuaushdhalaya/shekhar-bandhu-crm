const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const UserFirm = require('../models/UserFirm');
const Task = require('../models/Task');
const Notification = require('../models/Notification');
const { checkOverdueTasks } = require('../utils/taskOverdueChecker');

let mongoServer;

describe('overdue task reminder idempotency', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Notification.syncIndexes();
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  async function activateMembers(firmId, userIds) {
    await UserFirm.insertMany([...new Set(userIds.filter(Boolean).map(String))].map(userId => ({
      userId, firmId, role: 'agent', active: true
    })));
  }

  beforeEach(async () => {
    await Notification.deleteMany({});
    await Task.deleteMany({});
    await UserFirm.deleteMany({});
    await Firm.deleteMany({});
  });

  test('overlapping scheduler runs create one firm-scoped reminder and mark the task notified', async () => {
    const firm = await Firm.create({ name: 'Reminder Idempotency Firm' });
    const task = await Task.create({
      firmId: firm._id,
      title: 'Follow up with distributor',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      completed: false,
      assignedTo: new mongoose.Types.ObjectId()
    });

    await activateMembers(firm._id, [task.assignedTo]);
    await Promise.all([
      checkOverdueTasks(),
      checkOverdueTasks()
    ]);

    const reminders = await Notification.find({
      firmId: firm._id,
      dedupeKey: { $regex: `^task-overdue:${String(task._id)}:` }
    }).lean();
    const refreshedTask = await Task.findById(task._id).lean();

    expect(reminders).toHaveLength(1);
    expect(reminders[0].userId.toString()).toBe(task.assignedTo.toString());
    expect(refreshedTask.overdueNotifiedAt).toBeInstanceOf(Date);
  });

  test('does not notify users whose firm membership is inactive or missing', async () => {
    const firm = await Firm.create({ name: 'Inactive Member Reminder Firm' });
    const inactiveUser = new mongoose.Types.ObjectId();
    await UserFirm.create({ userId: inactiveUser, firmId: firm._id, role: 'agent', active: false });
    const task = await Task.create({
      firmId: firm._id,
      title: 'Former member follow-up',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      assignedTo: inactiveUser
    });

    await checkOverdueTasks();

    expect(await Notification.countDocuments({ firmId: firm._id })).toBe(0);
    const refreshed = await Task.findById(task._id).lean();
    expect(refreshed.overdueNotifiedAt).toBeNull();
  });


  test('does not notify an active member whose current firm role lacks task:view', async () => {
    const RolePermission = require('../models/RolePermission');
    const firm = await Firm.create({ name: 'Restricted Reminder Firm' });
    const restrictedUser = new mongoose.Types.ObjectId();
    await UserFirm.create({ userId: restrictedUser, firmId: firm._id, role: 'restricted-task-role', active: true });
    const { runWithTenant } = require('../utils/tenantContext');
    await runWithTenant({ firmId: firm._id }, async () => await RolePermission.create({ role: 'restricted-task-role', permissions: ['customer:view'], isCustom: true }));
    const task = await Task.create({
      firmId: firm._id,
      title: 'Restricted task follow-up',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      assignedTo: restrictedUser
    });

    await checkOverdueTasks();

    expect(await Notification.countDocuments({ firmId: firm._id })).toBe(0);
    const refreshed = await Task.findById(task._id).lean();
    expect(refreshed.overdueNotifiedAt).toBeNull();
  });

  test('does not escalate to an active assigning user without current task:view permission', async () => {
    const RolePermission = require('../models/RolePermission');
    const firm = await Firm.create({ name: 'Restricted Escalation Recipient Firm' });
    const assignee = new mongoose.Types.ObjectId();
    const assigner = new mongoose.Types.ObjectId();
    await activateMembers(firm._id, [assignee]);
    await UserFirm.create({ userId: assigner, firmId: firm._id, role: 'restricted-escalation-role', active: true });
    const { runWithTenant } = require('../utils/tenantContext');
    await runWithTenant({ firmId: firm._id }, async () => await RolePermission.create({
      role: 'restricted-escalation-role',
      permissions: ['customer:view'],
      isCustom: true
    }));
    const task = await Task.create({
      firmId: firm._id,
      title: 'Escalation recipient permission check',
      dueDate: new Date(Date.now() - 96 * 60 * 60 * 1000),
      assignedTo: assignee,
      assignedBy: assigner
    });

    await checkOverdueTasks();

    const notifications = await Notification.find({ firmId: firm._id }).lean();
    const refreshed = await Task.findById(task._id).lean();
    expect(notifications).toHaveLength(1);
    expect(String(notifications[0].userId)).toBe(String(assignee));
    expect(refreshed.overdueNotifiedAt).toBeInstanceOf(Date);
    expect(refreshed.overdueEscalatedAt).toBeNull();
  });
  test('emits task reminders only to the authenticated recipient socket room', async () => {
    const firm = await Firm.create({ name: 'Private Reminder Socket Firm' });
    const assignee = new mongoose.Types.ObjectId();
    await activateMembers(firm._id, [assignee]);
    await Task.create({
      firmId: firm._id,
      title: 'Private overdue task',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      assignedTo: assignee
    });
    const emit = jest.fn();
    const io = { to: jest.fn(() => ({ emit })) };

    await checkOverdueTasks(io);

    expect(io.to.mock.calls.map(([room]) => room)).toEqual([
      `user:${String(assignee)}`,
      `user:${String(assignee)}`
    ]);
    expect(io.to).not.toHaveBeenCalledWith(`firm:${String(firm._id)}`);
    expect(emit).toHaveBeenCalledWith('notification_updated', expect.objectContaining({
      userId: assignee,
      title: 'Task overdue'
    }));
    expect(emit).toHaveBeenCalledWith('task_updated', expect.objectContaining({
      type: 'overdue_alert'
    }));
  });

  test('does not create reminders for completed tasks', async () => {
    const firm = await Firm.create({ name: 'Completed Task Firm' });
    await Task.create({
      firmId: firm._id,
      title: 'Already completed follow-up',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      completed: true,
      status: 'completed',
      assignedTo: new mongoose.Types.ObjectId()
    });

    await checkOverdueTasks();

    expect(await Notification.countDocuments({ firmId: firm._id })).toBe(0);
  });

  test('escalates a task after 72 hours to its assigning user exactly once', async () => {
    const firm = await Firm.create({ name: 'Task Escalation Firm' });
    const assignee = new mongoose.Types.ObjectId();
    const assigner = new mongoose.Types.ObjectId();
    const task = await Task.create({
      firmId: firm._id,
      title: 'Urgent distributor follow-up',
      dueDate: new Date(Date.now() - 96 * 60 * 60 * 1000),
      completed: false,
      assignedTo: assignee,
      assignedBy: assigner
    });

    await activateMembers(firm._id, [assignee, assigner]);

    await Promise.all([
      checkOverdueTasks(),
      checkOverdueTasks()
    ]);

    const reminders = await Notification.find({
      firmId: firm._id,
      $or: [
        { dedupeKey: { $regex: `^task-overdue:${String(task._id)}:` } },
        { dedupeKey: { $regex: `^task-overdue-escalation:${String(task._id)}:` } }
      ]
    }).lean();
    const refreshedTask = await Task.findById(task._id).lean();

    expect(reminders).toHaveLength(2);
    expect(reminders.find(item => item.dedupeKey.startsWith('task-overdue-escalation:')).userId.toString())
      .toBe(assigner.toString());
    expect(refreshedTask.overdueEscalatedAt).toBeInstanceOf(Date);
    expect(refreshedTask.overdueReminderPolicyVersion).toBe('1.0.0');
    expect(refreshedTask.overdueEscalationPolicyVersion).toBe('1.0.0');
  });


  test('keeps reminders and escalations isolated across active firms', async () => {
    const firmA = await Firm.create({ name: 'Reminder Tenant A' });
    const firmB = await Firm.create({ name: 'Reminder Tenant B' });
    const assigneeA = new mongoose.Types.ObjectId();
    const assignerA = new mongoose.Types.ObjectId();
    const assigneeB = new mongoose.Types.ObjectId();
    const assignerB = new mongoose.Types.ObjectId();
    const dueDate = new Date(Date.now() - 96 * 60 * 60 * 1000);
    const taskA = await Task.create({
      firmId: firmA._id, title: 'Firm A overdue task', dueDate,
      assignedTo: assigneeA, assignedBy: assignerA
    });
    const taskB = await Task.create({
      firmId: firmB._id, title: 'Firm B overdue task', dueDate,
      assignedTo: assigneeB, assignedBy: assignerB
    });

    await activateMembers(firmA._id, [assigneeA, assignerA]);
    await activateMembers(firmB._id, [assigneeB, assignerB]);
    await checkOverdueTasks();

    const { runWithTenant } = require('../utils/tenantContext');
    const [firmANotifications, firmBNotifications] = await Promise.all([
      runWithTenant({ firmId: firmA._id }, async () => await Notification.find({}).lean()),
      runWithTenant({ firmId: firmB._id }, async () => await Notification.find({}).lean())
    ]);

    expect(firmANotifications).toHaveLength(2);
    expect(firmBNotifications).toHaveLength(2);
    expect(firmANotifications.every(item => String(item.firmId) === String(firmA._id))).toBe(true);
    expect(firmBNotifications.every(item => String(item.firmId) === String(firmB._id))).toBe(true);
    expect(firmANotifications.some(item => String(item.userId) === String(assigneeB) || String(item.userId) === String(assignerB))).toBe(false);
    expect(firmBNotifications.some(item => String(item.userId) === String(assigneeA) || String(item.userId) === String(assignerA))).toBe(false);

    const [refreshedA, refreshedB] = await Promise.all([
      runWithTenant({ firmId: firmA._id }, async () => await Task.findById(taskA._id).lean()),
      runWithTenant({ firmId: firmB._id }, async () => await Task.findById(taskB._id).lean())
    ]);
    expect(refreshedA.overdueEscalatedAt).toBeInstanceOf(Date);
    expect(refreshedB.overdueEscalatedAt).toBeInstanceOf(Date);
  });



  test('honors a firm policy that disables overdue reminders', async () => {
    const firm = await Firm.create({
      name: 'Disabled Reminder Policy Firm',
      settings: { taskOverduePolicy: { enabled: false, escalationAfterHours: 72, revision: 1 } }
    });
    await Task.create({
      firmId: firm._id,
      title: 'Do not notify',
      dueDate: new Date(Date.now() - 96 * 60 * 60 * 1000),
      assignedTo: new mongoose.Types.ObjectId(),
      assignedBy: new mongoose.Types.ObjectId()
    });

    await checkOverdueTasks();

    expect(await Notification.countDocuments({ firmId: firm._id })).toBe(0);
  });

  test('uses the firm-configured escalation window', async () => {
    const firm = await Firm.create({
      name: 'Custom Reminder Window Firm',
      settings: { taskOverduePolicy: { enabled: true, escalationAfterHours: 24, revision: 2 } }
    });
    const assignee = new mongoose.Types.ObjectId();
    const assigner = new mongoose.Types.ObjectId();
    const task = await Task.create({
      firmId: firm._id,
      title: 'Escalate after one day',
      dueDate: new Date(Date.now() - 30 * 60 * 60 * 1000),
      assignedTo: assignee,
      assignedBy: assigner
    });

    await activateMembers(firm._id, [assignee, assigner]);
    await checkOverdueTasks();

    const notifications = await Notification.find({ firmId: firm._id }).lean();
    const refreshed = await Task.findById(task._id).lean();
    expect(notifications).toHaveLength(2);
    expect(refreshed.overdueEscalationPolicyVersion).toBe('1.1.2');
  });

  test('does not escalate when the assignee is also the assigning user', async () => {
    const firm = await Firm.create({ name: 'Self Assigned Task Firm' });
    const userId = new mongoose.Types.ObjectId();
    const task = await Task.create({
      firmId: firm._id,
      title: 'Self-assigned overdue follow-up',
      dueDate: new Date(Date.now() - 96 * 60 * 60 * 1000),
      assignedTo: userId,
      assignedBy: userId
    });

    await activateMembers(firm._id, [userId]);
    await checkOverdueTasks();

    const refreshedTask = await Task.findById(task._id).lean();
    const notifications = await Notification.find({ firmId: firm._id }).lean();
    expect(notifications).toHaveLength(1);
    expect(notifications[0].dedupeKey).toMatch(/^task-overdue:/);
    expect(refreshedTask.overdueNotifiedAt).toBeInstanceOf(Date);
    expect(refreshedTask.overdueEscalatedAt).toBeNull();
  });

  test('recovers and re-emits an existing reminder after a prior worker stopped before delivery', async () => {
    const firm = await Firm.create({ name: 'Reminder Delivery Recovery Firm' });
    const assignee = new mongoose.Types.ObjectId();
    const dueDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const task = await Task.create({
      firmId: firm._id,
      title: 'Recover pending reminder delivery',
      dueDate,
      assignedTo: assignee
    });
    await activateMembers(firm._id, [assignee]);
    const dedupeKey = `task-overdue:${String(task._id)}:${String(assignee)}:${dueDate.getTime()}`;
    const { runWithTenant } = require('../utils/tenantContext');
    await runWithTenant({ firmId: firm._id }, async () => await Notification.create({
      title: 'Task overdue',
      message: 'Previously persisted reminder',
      type: 'alert',
      userId: assignee,
      link: '/tasks',
      dedupeKey
    }));
    const emit = jest.fn();
    const io = { to: jest.fn(() => ({ emit })) };

    await checkOverdueTasks(io);

    expect(io.to).toHaveBeenCalledWith(`user:${String(assignee)}`);
    expect(emit).toHaveBeenCalledWith('notification_updated', expect.objectContaining({
      dedupeKey,
      userId: assignee
    }));
    const refreshed = await Task.findById(task._id).lean();
    expect(refreshed.overdueNotifiedAt).toBeInstanceOf(Date);
  });


  test('reports a firm failure without aborting the scheduler summary', async () => {
    const firm = await Firm.create({ name: 'Reminder Failure Reporting Firm' });
    const findSpy = jest.spyOn(Task, 'find').mockImplementationOnce(() => {
      throw new Error('simulated task query failure');
    });

    try {
      const summary = await checkOverdueTasks();
      expect(summary.checkedFirms).toBe(1);
      expect(summary.failedFirms).toEqual([String(firm._id)]);
    } finally {
      findSpy.mockRestore();
    }
  });

  test('continues checking later firms after an earlier firm query fails', async () => {
    const firmA = await Firm.create({ name: 'Reminder Failure Isolation A' });
    const firmB = await Firm.create({ name: 'Reminder Failure Isolation B' });
    const assigneeB = new mongoose.Types.ObjectId();
    const taskB = await Task.create({
      firmId: firmB._id,
      title: 'Firm B must still receive its reminder',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      assignedTo: assigneeB
    });
    await activateMembers(firmB._id, [assigneeB]);

    const findSpy = jest.spyOn(Task, 'find').mockImplementationOnce(() => {
      throw new Error('simulated first-firm task query failure');
    });

    try {
      const summary = await checkOverdueTasks();
      expect(summary.checkedFirms).toBe(2);
      expect(summary.failedFirms).toEqual([String(firmA._id)]);
      const reminder = await Notification.findOne({
        firmId: firmB._id,
        dedupeKey: { $regex: `^task-overdue:${String(taskB._id)}:` }
      }).lean();
      expect(reminder).not.toBeNull();
      expect(String(reminder.userId)).toBe(String(assigneeB));
    } finally {
      findSpy.mockRestore();
    }
  });

});
