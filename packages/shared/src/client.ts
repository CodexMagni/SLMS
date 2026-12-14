import type { ActionInput, ActionName, ActionResult } from './actions'
import { TODAY } from './today'
import { emptyState, type AppState, type Me, type Role, type Session } from './types'

/** Somewhere to keep the sign-in token and last choices: localStorage on the web, memory or secure storage on phones. */
export interface KeyValueStorage {
  get(key: string): string | null | Promise<string | null>
  set(key: string, value: string | null): void | Promise<void>
}

export interface ClientState {
  status: 'starting' | 'signed-out' | 'signed-in'
  me: Me | null
  session: Session | null
  data: AppState
  /** True while a portal's data is loading for the first time. */
  loading: boolean
  /** The last thing that went wrong, in words for the person using the app. */
  error: string | null
}

const TOKEN = 'slms-token'

/** Portals this person can open, in menu order, with the school each one is for. */
export function availablePortals(me: Me): Session[] {
  const out: Session[] = []
  if (me.isParent || me.memberships.some((m) => m.role === 'parent')) out.push({ role: 'parent' })
  for (const role of ['learner', 'teacher', 'admin'] as Role[])
    for (const m of me.memberships.filter((x) => x.role === role)) out.push({ role, schoolId: m.schoolId })
  if (me.isPlatformAdmin) out.push({ role: 'platform' })
  return out
}

export function createClient({ baseUrl, storage }: { baseUrl: string; storage: KeyValueStorage }) {
  let token: string | null = null
  let state: ClientState = { status: 'starting', me: null, session: null, data: emptyState(TODAY), loading: false, error: null }
  const listeners = new Set<() => void>()
  const set = (patch: Partial<ClientState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }

  async function request<T>(path: string, body?: unknown): Promise<T> {
    let res: Response
    try {
      res = await fetch(baseUrl.replace(/\/$/, '') + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new Error("Can't reach the SLMS server. Check your connection and that the API is running.")
    }
    const json = (await res.json().catch(() => ({}))) as { error?: string } & T
    if (res.status === 401 && token) { await forget(); throw new Error('Your session has ended. Sign in again.') }
    if (!res.ok) throw new Error(json.error ?? `Something went wrong (${res.status}).`)
    return json
  }

  async function forget() {
    token = null
    await storage.set(TOKEN, null)
    set({ status: 'signed-out', me: null, session: null, data: emptyState(TODAY) })
  }

  async function loadMe() {
    const me = await request<Me>('/me')
    set({ status: 'signed-in', me, error: null })
    return me
  }

  async function signedIn(res: { token: string }) {
    token = res.token
    await storage.set(TOKEN, token)
    return loadMe()
  }

  /** Loads the current portal's data again, after a change or when asked. */
  async function refresh() {
    const s = state.session
    if (!s || !token) return
    const q = new URLSearchParams({ role: s.role, today: TODAY, ...(s.schoolId ? { school: s.schoolId } : {}) })
    try {
      const data = await request<AppState>(`/state?${q}`)
      if (state.session === s) set({ data, loading: false })
    } catch (e) {
      set({ error: (e as Error).message, loading: false })
    }
  }

  return {
    getState: () => state,
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },

    /** Restores a saved sign-in. Call once when the app opens. */
    async start() {
      token = await storage.get(TOKEN)
      if (!token) return set({ status: 'signed-out' })
      try { await loadMe() } catch (e) { if (state.status === 'starting') set({ status: 'signed-out', error: (e as Error).message }) }
    },
    async signIn(input: { email: string; password: string }) {
      return signedIn(await request<{ token: string }>('/auth/sign-in', input))
    },
    async signUp(input: { firstName: string; surname: string; email: string; password: string; accountType: 'parent' | 'staff' }) {
      return signedIn(await request<{ token: string }>('/auth/sign-up', input))
    },
    /** Changes the password and signs out every other device. Throws with the reason when it fails. */
    async changePassword(input: { current: string; next: string }) {
      token = (await request<{ token: string }>('/auth/change-password', input)).token
      await storage.set(TOKEN, token)
    },
    signOut: forget,
    /** Reloads who this person is, for example after a school approves them. */
    reloadMe: loadMe,

    /** Opens a portal and loads its data. */
    async open(session: Session) {
      const same = state.session?.role === session.role && state.session?.schoolId === session.schoolId
      if (same) return
      set({ session, loading: true, data: emptyState(TODAY) })
      if (session.schoolId) await storage.set(`slms-school-${session.role}`, session.schoolId)
      await refresh()
    },
    /** The school last used in a portal, if this person still belongs to it. */
    async lastSchool(role: Role) {
      const id = await storage.get(`slms-school-${role}`)
      return state.me?.memberships.find((m) => m.role === role && m.schoolId === id)?.schoolId
    },
    refresh,

    /**
     * Runs one action and reloads the portal. Returns false when it failed; the reason is in `error`.
     * Pass `quiet` to get the error thrown instead, for forms that show it beside the fields.
     */
    async run<A extends ActionName>(name: A, input: ActionInput<A>, opts: { quiet?: boolean; reload?: boolean } = {}): Promise<ActionResult<A> | false> {
      try {
        const { result } = await request<{ result: ActionResult<A> }>(`/actions/${name}`, input)
        if (opts.reload !== false) await refresh()
        return result
      } catch (e) {
        if (opts.quiet) throw e
        set({ error: (e as Error).message })
        return false
      }
    },
    clearError: () => set({ error: null }),
  }
}
export type Client = ReturnType<typeof createClient>
