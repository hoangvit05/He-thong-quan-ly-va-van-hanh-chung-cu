import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { TokenStorage } from './tokenStore';

// Expo SecureStore keys only permit [A-Za-z0-9._-] (never '@' or '/').
export const SECURE_AUTH_TOKEN_KEY = 'apartment_management.auth_token';
export const LEGACY_ASYNC_AUTH_TOKEN_KEY = '@apartment-management/auth-token';

/**
 * Lưu JWT vào Keychain/Keystore thông qua expo-secure-store trên thiết bị native,
 * tự động di trú dữ liệu từ AsyncStorage cũ và xóa bản plaintext cũ khi đọc/ghi/xóa.
 */
export function createSecureTokenStorage(): TokenStorage {
  const canUseSecureStore = async (): Promise<boolean> => {
    if (Platform.OS === 'web') return false;
    try {
      if (typeof SecureStore.isAvailableAsync === 'function') {
        return await SecureStore.isAvailableAsync();
      }
      return true;
    } catch {
      return false;
    }
  };

  return {
    async getItem(): Promise<string | null> {
      if (!(await canUseSecureStore())) {
        return AsyncStorage.getItem(LEGACY_ASYNC_AUTH_TOKEN_KEY);
      }
      const secureToken = await SecureStore.getItemAsync(SECURE_AUTH_TOKEN_KEY);
      if (secureToken) {
        try {
          await AsyncStorage.removeItem(LEGACY_ASYNC_AUTH_TOKEN_KEY);
        } catch {
          // best-effort cleanup of legacy plaintext copy
        }
        return secureToken;
      }

      const legacyToken = await AsyncStorage.getItem(LEGACY_ASYNC_AUTH_TOKEN_KEY);
      if (legacyToken) {
        try {
          await SecureStore.setItemAsync(SECURE_AUTH_TOKEN_KEY, legacyToken);
          await AsyncStorage.removeItem(LEGACY_ASYNC_AUTH_TOKEN_KEY);
        } catch {
          // If migration to SecureStore fails, surface legacy token cleanly for this read
        }
        return legacyToken;
      }
      return null;
    },

    async setItem(_key: string, value: string): Promise<void> {
      if (!(await canUseSecureStore())) {
        await AsyncStorage.setItem(LEGACY_ASYNC_AUTH_TOKEN_KEY, value);
        return;
      }
      await SecureStore.setItemAsync(SECURE_AUTH_TOKEN_KEY, value);
      try {
        await AsyncStorage.removeItem(LEGACY_ASYNC_AUTH_TOKEN_KEY);
      } catch {
        // best-effort cleanup
      }
    },

    async removeItem(): Promise<void> {
      const errors: unknown[] = [];
      if (await canUseSecureStore()) {
        try {
          await SecureStore.deleteItemAsync(SECURE_AUTH_TOKEN_KEY);
        } catch (err) {
          errors.push(err);
        }
      }
      try {
        await AsyncStorage.removeItem(LEGACY_ASYNC_AUTH_TOKEN_KEY);
      } catch (err) {
        errors.push(err);
      }
      if (errors.length > 0) {
        throw errors[0];
      }
    },
  };
}
