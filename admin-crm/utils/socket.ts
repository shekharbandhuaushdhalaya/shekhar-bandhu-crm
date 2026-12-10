import { io, Socket } from 'socket.io-client';
import { Platform } from 'react-native';
import { getApiBaseUrl, api } from './api';
import { authStorage } from './storage';

export const getSocketUrl = (): string | null => {
  const baseUrl = getApiBaseUrl()?.trim();
  const pageOrigin = Platform.OS === 'web'
    ? (globalThis as { location?: { origin?: string } }).location?.origin
    : undefined;

  // Web apps may use a relative API path (for example, /api). Resolve it against
  // the actual app origin rather than passing a relative URL to Socket.IO.
  if (!baseUrl && !pageOrigin) return null;

  try {
    const parsed = new URL(baseUrl || pageOrigin!, pageOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

    let basePath = parsed.pathname;
    while (basePath.endsWith('/')) basePath = basePath.slice(0, -1);
    if (basePath.toLowerCase().endsWith('/api')) {
      basePath = basePath.slice(0, -4);
    }
    return `${parsed.origin}${basePath}`;
  } catch {
    // An unset or malformed endpoint must not take down the application shell.
    // The socket will be retried when the server URL is configured.
    return null;
  }
};

let socket: Socket | null = null;

export const resetSocket = (): void => {
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
};

export const getSocket = (): Socket | null => {
  if (socket) return socket;

  const socketUrl = getSocketUrl();
  if (!socketUrl) {
    console.warn('Socket.IO is disabled until a valid server URL is configured.');
    return null;
  }

  console.log('⚡ Connecting Socket.io client to:', socketUrl);
  socket = io(socketUrl, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 2000,
    auth: async (cb: (data: { token?: string }) => void) => {
      try {
        const token = (await authStorage.getItem('vp_crm_token')) || api.getAuthToken() || '';
        cb({ token });
      } catch (e) {
        cb({});
      }
    }
  });

  socket.on('connect', () => {
    console.log('⚡ Socket.io connected successfully! Socket ID:', socket?.id);
  });

  socket.on('disconnect', (reason) => {
    console.log('🔌 Socket.io disconnected:', reason);
  });

  return socket;
};
