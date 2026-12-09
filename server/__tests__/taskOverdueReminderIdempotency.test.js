const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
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

  beforeEach(async () => {
    await Notification.deleteMany({});
    await Task.deleteMany({});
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

});
