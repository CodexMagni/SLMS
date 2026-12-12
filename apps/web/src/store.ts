import { useSyncExternalStore } from 'react'
import { createClient } from '@slms/shared'

/** The API address. Set VITE_API_URL in .env for anything other than the local server. */
const baseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:8787'

export const client = createClient({
  baseUrl,
  storage: { get: (k) => localStorage.getItem(k), set: (k, v) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)) },
})
void client.start()

/** Sign-in status, the open portal, and its data. */
export const useClient = () => useSyncExternalStore(client.subscribe, client.getState)
/** The open portal's data. */
export const useData = () => useClient().data
/** The open portal's school id (teacher, admin and learner portals). */
export const useSchoolId = () => useClient().session?.schoolId ?? ''
