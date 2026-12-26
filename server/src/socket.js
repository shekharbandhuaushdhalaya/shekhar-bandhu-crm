/**
 * Socket.IO wiring: staff token authentication, firm and user rooms, and the
 * development connection log. The HTTP server owns the port; this owns the
 * realtime channel attached to it.
 */

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const UserFirm = require('../models/UserFirm');
const config = require('./config');
const logger = require('../utils/logger');
const { sharedStore } = require('../utils/sharedStore');

function createSocket(httpServer, { corsOptions, store = sharedStore() }) {
  const io = new Server(httpServer, { cors: corsOptions });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Unauthorized: No authentication token provided'));
      const user = jwt.verify(token, config.jwtSecret);
      // Customer portal tokens use the same signing secret but must never enter staff realtime channels.
      if (user.scope === 'customer-portal' || !user.id || !user.firmId) {
        return next(new Error('Unauthorized: Staff token required'));
      }
      const membership = await UserFirm.findOne({ userId: user.id, firmId: user.firmId, active: true }).lean();
      if (!membership) return next(new Error('Unauthorized: Firm membership not found'));
      socket.user = { ...user, firmRole: membership.role };
      socket.firmId = String(user.firmId);
      return next();
    } catch {
      return next(new Error('Unauthorized: Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`firm:${socket.firmId}`);
    // User rooms allow private notifications without exposing recipient content to the whole firm.
    socket.join(`user:${String(socket.user.id)}`);
    if (config.isDevelopment) {
      logger.info('⚡ Authenticated client connected via WebSocket:', socket.id, `(Firm: ${socket.firmId})`);
      socket.on('disconnect', () => logger.info('🔌 Client disconnected:', socket.id));
    }
  });

  // Cross-instance emits are wired by the caller through utils/realtime (app.js `setIo`);
  // this only owns authentication and room membership.
  io.sharedStore = store;
  return io;
}

module.exports = { createSocket };
