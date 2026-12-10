const router = require('../routes/system/notifications');
const Notification = require('../models/Notification');

jest.mock('../models/Notification', () => ({
  findOne: jest.fn()
}));

describe('notification read socket privacy', () => {
  afterEach(() => jest.clearAllMocks());

  test('emits read-state changes only to the authenticated user room', async () => {
    const userId = '64b000000000000000000001';
    const notification = {
      _id: '64b000000000000000000002',
      userId,
      isRead: false,
      save: jest.fn().mockResolvedValue(undefined)
    };
    Notification.findOne.mockResolvedValue(notification);

    const route = router.stack.find(layer => layer.route?.path === '/:id/read' && layer.route.methods.patch);
    const handler = route.route.stack[0].handle;
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    const globalEmit = jest.fn();
    const req = { user: { id: userId }, params: { id: notification._id }, io: { to, emit: globalEmit } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await handler(req, res);

    expect(Notification.findOne).toHaveBeenCalledWith({
      _id: notification._id,
      $or: [{ userId }, { userId: null }]
    });
    expect(notification.isRead).toBe(true);
    expect(notification.save).toHaveBeenCalledTimes(1);
    expect(to).toHaveBeenCalledWith(`user:${userId}`);
    expect(emit).toHaveBeenCalledWith('notification_updated', { type: 'read', id: notification._id });
    expect(globalEmit).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(notification);
  });
});
