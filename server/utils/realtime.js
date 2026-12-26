/**
 * Every emit in the server goes through here, so "does this reach the other instance" is answered
 * in one place instead of at five call sites.
 */
const { createFanout } = require('./socketFanout');
const logger = require('./logger');

let io = null;
let fanout = null;

function setRealtime(nextIO, { store } = {}) {
  io = nextIO;
  fanout = store && store.kind === 'redis' ? createFanout({ store }) : null;
  if (fanout) fanout.start(() => io).catch((error) => logger.warn('realtime fanout failed to start:', error.message));
}

function emitRoom(room, event, payload) {
  if (fanout) return fanout.emit(room, event, payload);
  if (io) io.to(room).emit(event, payload);
  return undefined;
}

const isConfigured = () => Boolean(io || fanout);
const emitFirm = (firmId, event, payload) => emitRoom(`firm:${String(firmId)}`, event, payload);
const emitUser = (userId, event, payload) => emitRoom(`user:${String(userId)}`, event, payload);

module.exports = { emitFirm, emitRoom, emitUser, isConfigured, setRealtime };
