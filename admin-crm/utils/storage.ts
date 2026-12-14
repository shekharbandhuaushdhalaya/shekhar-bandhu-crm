import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Browser authentication material remains memory-only. Persistent JavaScript-readable
// storage would expose access and refresh tokens to any successful XSS payload.
const webSession = new Map<string, string>();

type SecureVault = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

// Loaded lazily so a build without the native module (or a Node test run) falls
// back to AsyncStorage instead of crashing at import time.
function loadSecureVault(): SecureVault | null {
  try {
    const secureStore = require('expo-secure-store');
    return typeof secureStore?.getItemAsync === 'function' ? secureStore : null;
  } catch {
    return null;
  }
}

const vault = Platform.OS === 'web' ? null : loadSecureVault();

// Keychain entries are size limited and can be unavailable on a locked device, so
// a vault failure must degrade to plain storage rather than sign the user out.
async function readNative(key: string): Promise<string | null> {
  if (vault) {
    try {
      const secured = await vault.getItemAsync(key);
      if (secured !== null) return secured;
      // One-time move of tokens written before the keychain existed. Without it
      // every installed app would be signed out by the upgrade.
      const legacy = await AsyncStorage.getItem(key);
      if (legacy !== null) {
        await vault.setItemAsync(key, legacy);
        await AsyncStorage.removeItem(key);
        return legacy;
      }
      return null;
    } catch {
      // fall through to plain storage
    }
  }
  return AsyncStorage.getItem(key);
}

async function writeNative(key: string, value: string): Promise<void> {
  if (vault) {
    try {
      await vault.setItemAsync(key, value);
      // A stale copy in plain storage would survive the move to the keychain.
      await AsyncStorage.removeItem(key);
      return;
    } catch {
      // fall through to plain storage
    }
  }
  await AsyncStorage.setItem(key, value);
}

async function deleteNative(key: string): Promise<void> {
  if (vault) {
    try {
      await vault.deleteItemAsync(key);
    } catch {
      // fall through: the plain copy is removed below either way
    }
  }
  await AsyncStorage.removeItem(key);
}

export const authStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return webSession.get(key) ?? null;
    }
    return readNative(key);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      webSession.set(key, value);
      return;
    }
    return writeNative(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      webSession.delete(key);
      return;
    }
    return deleteNative(key);
  }
};
