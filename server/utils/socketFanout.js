/**
 * Socket.IO's in-process broadcast reaches the sockets connected to this instance. With a shared
 * store, an emit is published once and every instance replays it into its own rooms — which is the
 * part of a Redis adapter this app actually uses: no namespaces, no fetchSockets, no acks.
 */
const CHANNEL = 'realtime:emit';

function createFanout({ store, logger = console }) {
  return {
    emit(room, event, payload) {
      return store.publish(CHANNEL, JSON.stringify({ room, event, payload }));
    },
    async start(getIO) {
      await store.subscribe(CHANNEL, (message) => {
        let parsed;
        try {
          parsed = JSON.parse(message);
        } catch {
          logger.warn?.('realtime: dropped a message that was not JSON');
          return;
        }
        const io = getIO();
        if (io && parsed && parsed.room) io.to(parsed.room).emit(parsed.event, parsed.payload);
      });
    },
  };
}

module.exports = { CHANNEL, createFanout };
