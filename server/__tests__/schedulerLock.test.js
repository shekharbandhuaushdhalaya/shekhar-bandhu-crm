jest.mock('../models/SchedulerLock', () => ({
  findOneAndUpdate: jest.fn(),
  deleteOne: jest.fn(),
}));

const SchedulerLock = require('../models/SchedulerLock');
const { withSchedulerLock } = require('../utils/schedulerLock');

describe('scheduler leader election', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs the job and releases the lease when it wins', async () => {
    SchedulerLock.findOneAndUpdate.mockResolvedValue({ _id: 'daily-digest' });
    SchedulerLock.deleteOne.mockResolvedValue({ deletedCount: 1 });
    const task = jest.fn().mockResolvedValue('done');

    const outcome = await withSchedulerLock('daily-digest', 60_000, task);

    expect(outcome).toEqual({ ran: true, result: 'done' });
    expect(task).toHaveBeenCalledTimes(1);
    expect(SchedulerLock.deleteOne).toHaveBeenCalledTimes(1);
  });

  it('skips the job when another instance holds a live lease', async () => {
    SchedulerLock.findOneAndUpdate.mockRejectedValue(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));
    const task = jest.fn();

    const outcome = await withSchedulerLock('daily-digest', 60_000, task);

    expect(outcome).toEqual({ ran: false });
    expect(task).not.toHaveBeenCalled();
    expect(SchedulerLock.deleteOne).not.toHaveBeenCalled();
  });

  it('releases the lease when the job fails so the next tick is not blocked', async () => {
    SchedulerLock.findOneAndUpdate.mockResolvedValue({ _id: 'daily-digest' });
    SchedulerLock.deleteOne.mockResolvedValue({ deletedCount: 1 });
    const task = jest.fn().mockRejectedValue(new Error('smtp down'));

    await expect(withSchedulerLock('daily-digest', 60_000, task)).rejects.toThrow('smtp down');
    expect(SchedulerLock.deleteOne).toHaveBeenCalledTimes(1);
  });

  it('takes over an expired lease left behind by a crashed instance', async () => {
    SchedulerLock.findOneAndUpdate.mockImplementation(async (filter) => {
      expect(filter.$or[0].expiresAt.$lte).toBeInstanceOf(Date);
      return { _id: 'expiry-alerts' };
    });
    SchedulerLock.deleteOne.mockResolvedValue({ deletedCount: 1 });
    const task = jest.fn().mockResolvedValue(undefined);

    const outcome = await withSchedulerLock('expiry-alerts', 60_000, task);

    expect(outcome.ran).toBe(true);
  });
});
