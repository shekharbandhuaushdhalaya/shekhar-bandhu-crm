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

  useEffect(() => { void refresh(); }, [refresh]);

  return { pending, syncing, sync, refresh };
}
