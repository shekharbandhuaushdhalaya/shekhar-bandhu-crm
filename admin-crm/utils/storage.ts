import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Browser authentication material remains memory-only. Persistent JavaScript-readable
// storage would expose access and refresh tokens to any successful XSS payload.
const webSession = new Map<string, string>();

export const authStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return webSession.get(key) ?? null;
    }
    return AsyncStorage.getItem(key);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      webSession.set(key, value);
      return;
    }
    return AsyncStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      webSession.delete(key);
      return;
    }
    return AsyncStorage.removeItem(key);
  }
};
