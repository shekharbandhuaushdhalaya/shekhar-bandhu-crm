import { DeviceEventEmitter, EmitterSubscription } from 'react-native';
import type { AppEvents } from './appEventNames';

export * from './appEventNames';

export function emit<K extends keyof AppEvents>(event: K, payload?: AppEvents[K]): void {
  DeviceEventEmitter.emit(event, payload);
}

export function on<K extends keyof AppEvents>(
  event: K,
  listener: (payload: AppEvents[K]) => void,
): EmitterSubscription {
  return DeviceEventEmitter.addListener(event, listener as (payload: unknown) => void);
}
