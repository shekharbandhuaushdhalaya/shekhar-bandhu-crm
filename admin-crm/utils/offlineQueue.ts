import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export type QueuedWrite = {
  id: string;
  label: string;
  path: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: unknown;
  idempotencyKey: string;
  createdAt: number;
  attempts: number;
  lastError?: string;
};

export type NewQueuedWrite = Omit<QueuedWrite, 'id' | 'createdAt' | 'attempts' | 'lastError'>;

export type WriteSender = (write: QueuedWrite) => Promise<void>;

export type QueueStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export type FlushResult = {
  sent: number;
  pending: QueuedWrite[];
  discarded: { write: QueuedWrite; error: string }[];
};

export const OFFLINE_QUEUE_KEY = 'vp_crm_offline_writes';
export const MAX_ATTEMPTS = 5;
export const MAX_QUEUED_WRITES = 200;

/**
 * A failed write is worth replaying when the server never answered (offline,
 * timeout, DNS) or answered with a status that means "try again". A 4xx means
 * the payload or the session is wrong, so replaying it would fail forever.
 */
export function isRetryableWrite(error: unknown): boolean {
  const status = typeof (error as { status?: unknown })?.status === 'number'
    ? (error as { status: number }).status
    : null;
  if (status === null) return true;
  return status === 408 || status === 429 || status >= 500;
}

export function createDefaultQueueStorage(): QueueStorage {
  if (Platform.OS === 'web') {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (store) {
      return {
        getItem: async key => store.getItem(key),
        setItem: async (key, value) => { store.setItem(key, value); },
      };
    }
  }
  return {
    getItem: key => AsyncStorage.getItem(key),
    setItem: (key, value) => AsyncStorage.setItem(key, value),
  };
}

export function createOfflineQueue(options: {
  storage: QueueStorage;
  key?: string;
  now?: () => number;
  createId?: () => string;
} = { storage: createDefaultQueueStorage() }) {
  const key = options.key || OFFLINE_QUEUE_KEY;
  const now = options.now || (() => Date.now());
  const createId = options.createId || (() => `w_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  async function read(): Promise<QueuedWrite[]> {
    try {
      const raw = await options.storage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.path === 'string') : [];
    } catch {
      return [];
    }
  }

  async function write(items: QueuedWrite[]): Promise<QueuedWrite[]> {
    await options.storage.setItem(key, JSON.stringify(items));
    return items;
  }

  async function list(): Promise<QueuedWrite[]> {
    return read();
  }

  async function enqueue(input: NewQueuedWrite): Promise<QueuedWrite[]> {
    const items = await read();
    if (items.length >= MAX_QUEUED_WRITES) {
      throw new Error('Too many visits are waiting to sync. Connect to the internet to send them first.');
    }
    const entry: QueuedWrite = { ...input, id: createId(), createdAt: now(), attempts: 0 };
    return write([...items, entry]);
  }

  async function remove(id: string): Promise<QueuedWrite[]> {
    const items = await read();
    return write(items.filter(item => item.id !== id));
  }

  async function clear(): Promise<void> {
    await write([]);
  }

  /** Replays oldest-first. A retryable failure stops the run so order is kept. */
  async function flush(send: WriteSender): Promise<FlushResult> {
    const items = await read();
    const remaining: QueuedWrite[] = [];
    const discarded: FlushResult['discarded'] = [];
    let sent = 0;
    let blocked = false;

    for (const item of items) {
      if (blocked) {
        remaining.push(item);
        continue;
      }
      try {
        await send(item);
        sent += 1;
      } catch (error) {
        const message = (error as Error)?.message || 'Sync failed';
        if (isRetryableWrite(error) && item.attempts + 1 < MAX_ATTEMPTS) {
          blocked = true;
          remaining.push({ ...item, attempts: item.attempts + 1, lastError: message });
        } else {
          discarded.push({ write: item, error: message });
        }
      }
    }

    await write(remaining);
    return { sent, pending: remaining, discarded };
  }

  return { list, enqueue, remove, clear, flush };
}

export type OfflineQueue = ReturnType<typeof createOfflineQueue>;

export const offlineQueue: OfflineQueue = createOfflineQueue();

export type SubmitOutcome<T> = { queued: true } | { queued: false; value: T };

/**
 * Sends a write, and parks it on the device only when the failure means the
 * server never got a verdict (offline, timeout, 5xx). A rejected payload still
 * throws so the caller can show the server's reason instead of hiding it in a
 * queue that will fail again on replay.
 */
export function createSubmitOrQueue(queue: Pick<OfflineQueue, 'enqueue'>) {
  return async function submitOrQueue<T>(write: NewQueuedWrite, send: () => Promise<T>): Promise<SubmitOutcome<T>> {
    try {
      return { queued: false, value: await send() };
    } catch (error) {
      if (!isRetryableWrite(error)) throw error;
      await queue.enqueue(write);
      return { queued: true };
    }
  };
}

export const submitOrQueue = createSubmitOrQueue(offlineQueue);
