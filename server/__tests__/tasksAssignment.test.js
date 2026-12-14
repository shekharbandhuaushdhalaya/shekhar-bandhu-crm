const Task = require('../models/Task');
const Notification = require('../models/Notification');
const Firm = require('../models/Firm');
const { checkOverdueTasks } = require('../utils/taskOverdueChecker');

jest.mock('../models/Notification');
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn(), find: jest.fn() }));
jest.mock('../models/RolePermission', () => ({ getEffectivePermissions: jest.fn() }));
const UserFirm = require('../models/UserFirm');
const RolePermission = require('../models/RolePermission');
// checkOverdueTasks now iterates every active tenant (Firm.find) and runs the
// per-firm check inside runWithTenant, instead of doing one global scan. Mock
// Firm so that outer loop doesn't hang on a real unconnected Mongoose model,
// and so the per-firm body below still runs exactly once.
jest.mock('../models/Firm');

describe('Task Assignment and Overdue Detection Logic', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('computes isOverdue virtual correctly when uncompleted and past due', () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const overdueTask = new Task({ title: 'Overdue Task', completed: false, dueDate: yesterday });
    const pendingTask = new Task({ title: 'Upcoming Task', completed: false, dueDate: tomorrow });
    const completedTask = new Task({ title: 'Done Task', completed: true, dueDate: yesterday });

    expect(overdueTask.isOverdue).toBe(true);
    expect(pendingTask.isOverdue).toBe(false);
    expect(completedTask.isOverdue).toBe(false);
  });

  it('creates overdue notifications for assigned uncompleted tasks', async () => {
    const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const mockTask = {
      _id: '507f1f77bcf86cd799439011',
      title: 'Prepare GST Return',
      dueDate: pastDate,
      assignedTo: 'user_123',
      assignedBy: 'user_456',
      completed: false,
      overdueNotifiedAt: null
    };

    jest.spyOn(Task, 'find')
      .mockResolvedValueOnce([mockTask])
      .mockResolvedValueOnce([]);
    const updateOne = jest.spyOn(Task, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    Notification.create.mockResolvedValue({ _id: 'notif_1' });
    UserFirm.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{ userId: 'user_123', role: 'agent' }])
    });
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['task:view'] });
    Firm.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: 'firm_1' }]) }) });

    await checkOverdueTasks(null);

    expect(Task.find).toHaveBeenCalledWith({
      completed: false,
      dueDate: { $lt: expect.any(Date) },
      overdueNotifiedAt: null,
      assignedTo: { $ne: null }
    });

    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Task overdue',
      message: expect.stringContaining('Prepare GST Return'),
      type: 'alert',
      userId: 'user_123',
      link: '/tasks',
      dedupeKey: expect.stringContaining('task-overdue:507f1f77bcf86cd799439011:user_123:')
    }));

    expect(updateOne).toHaveBeenCalledWith(
      { _id: mockTask._id, overdueNotifiedAt: null },
      { $set: expect.objectContaining({
        overdueNotifiedAt: expect.any(Date),
        overdueReminderPolicyVersion: expect.any(String)
      }) }
    );

    Task.find.mockRestore();
    updateOne.mockRestore();
  });
});
