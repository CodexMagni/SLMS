import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import { createClient, type KeyValueStorage } from '@slms/shared'

/**
 * The API address. Set EXPO_PUBLIC_API_URL in apps/mobile/.env to your computer's network address
 * (for example http://192.168.1.20:8787) so a phone on the same Wi-Fi can reach it.
 */
const baseUrl = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://localhost:8787')

// Keychain or Keystore on phones; localStorage when the app runs in a browser.
const storage: KeyValueStorage = Platform.OS === 'web'
  ? { get: (k) => globalThis.localStorage?.getItem(k) ?? null, set: (k, v) => (v === null ? globalThis.localStorage?.removeItem(k) : globalThis.localStorage?.setItem(k, v)) }
  : { get: (k) => SecureStore.getItemAsync(k), set: (k, v) => (v === null ? SecureStore.deleteItemAsync(k) : SecureStore.setItemAsync(k, v)) }

export const client = createClient({ baseUrl, storage })
void client.start()

export const useClient = () => useSyncExternalStore(client.subscribe, client.getState, client.getState)
export const useData = () => useClient().data
