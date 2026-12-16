import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { offlineQueue, QueuedWrite } from './offlineQueue';

export async function sendQueuedWrite(write: QueuedWrite): Promise<void> {
  await api.requestJson(write.path, {
    method: write.method,
    body: JSON.stringify(write.body),
    headers: { 'Idempotency-Key': write.idempotencyKey },
  });
}

export function useOfflineWrites() {
  const [pending, setPending] = useState<QueuedWrite[]>([]);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    setPending(await offlineQueue.list());
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await offlineQueue.flush(sendQueuedWrite);
      setPending(result.pending);
      return result;
    } finally {
      setSyncing(false);
    }
  }, []);

  // Reading the queue on mount is a subscription to local storage, not a fetch the hook
  // owns; the promise writes the rows when it lands.
  useEffect(() => {
    let active = true;
    void offlineQueue.list().then(rows => {
      if (active) setPending(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  return { pending, syncing, sync, refresh };
}
