import { serve } from '@hono/node-server'
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { changePasswordSchema, isValidDate, signInSchema, signUpSchema, type Role } from '@slms/shared'
import { checkPassword, decoyHash, hashPassword, rateLimiter, readToken, signToken, type TokenUser } from './auth'
import { isAction, runAction } from './actions'
import { asOwner, asUser, createPool, publicError } from './db'
import { env } from './env'
import { loadMe, loadState } from './state'

const pool = createPool(env.databaseUrl)
const app = new Hono<{ Variables: { user: TokenUser } }>()
const signInLimit = rateLimiter(10, 15 * 60_000)
const signUpLimit = rateLimiter(20, 60 * 60_000)
const roles: Role[] = ['parent', 'learner', 'teacher', 'admin', 'platform']

app.use('*', cors({ origin: env.corsOrigins, allowHeaders: ['content-type', 'authorization'], allowMethods: ['GET', 'POST'], maxAge: 600 }))
app.use('*', async (c, next) => {
  if (Number(c.req.header('content-length') ?? 0) > 512 * 1024) return c.json({ error: 'That request is too large.' }, 413)
  await next()
})

const fail = (c: Context, e: unknown) => {
  const status = (e as { status?: number }).status
  if (status) return c.json({ error: (e as Error).message }, status as 400)
  const p = publicError(e)
  if (p.status >= 500) console.error(e)
  return c.json({ error: p.message }, p.status as 400)
}
const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'

app.get('/health', async (c) => {
  try { await pool.query('SELECT 1'); return c.json({ ok: true, database: 'connected' }) } catch (e) { return c.json({ ok: false, database: (e as Error).message }, 503) }
})

app.post('/auth/sign-up', async (c) => {
  if (!signUpLimit(ip(c))) return c.json({ error: 'Too many new accounts from here. Try again later.' }, 429)
  const parsed = signUpSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]!.message }, 400)
  const { email, password, firstName, surname, accountType } = parsed.data
  try {
    const hash = await hashPassword(password)
    const id = await asOwner(pool, async (db) => {
      const { rows: [u] } = await db.query(
        `INSERT INTO auth.users (email, password_hash, raw_user_meta_data) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id`,
        [email, hash, { first_name: firstName, surname, account_type: accountType }])
      return u?.id as string | undefined
    })
    if (!id) return c.json({ error: 'An account already uses that email. Sign in instead.' }, 409)
    return c.json({ token: signToken({ id, version: 0 }, env.jwtSecret) })
  } catch (e) { return fail(c, e) }
})

app.post('/auth/sign-in', async (c) => {
  const parsed = signInSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]!.message }, 400)
  const { email, password } = parsed.data
  if (!signInLimit(`${ip(c)}|${email}`)) return c.json({ error: 'Too many tries. Wait 15 minutes, then try again.' }, 429)
  try {
    const { rows: [u] } = await pool.query(`SELECT id, password_hash, token_version FROM auth.users WHERE email = $1`, [email])
    const ok = await checkPassword(password, u?.password_hash ?? decoyHash)
    if (!u || !ok) return c.json({ error: "That email and password don't match an account." }, 401)
    return c.json({ token: signToken({ id: u.id, version: u.token_version }, env.jwtSecret) })
  } catch (e) { return fail(c, e) }
})

// Everything below needs a valid token.
app.use('/auth/change-password', requireUser)
app.use('/me', requireUser)
app.use('/state', requireUser)
app.use('/actions/*', requireUser)
async function requireUser(c: Context, next: () => Promise<void>) {
  const token = c.req.header('authorization')?.replace(/^Bearer /i, '')
  const user = token ? readToken(token, env.jwtSecret) : null
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  c.set('user', user)
  await next()
}

app.post('/auth/change-password', async (c) => {
  const user = c.get('user')
  const parsed = changePasswordSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]!.message }, 400)
  if (!signInLimit(`password|${user.id}`)) return c.json({ error: 'Too many tries. Wait 15 minutes, then try again.' }, 429)
  try {
    const { rows: [u] } = await pool.query(`SELECT password_hash FROM auth.users WHERE id = $1 AND token_version = $2`, [user.id, user.version])
    if (!u) return c.json({ error: 'Your session has ended. Sign in again.' }, 401)
    if (!(await checkPassword(parsed.data.current, u.password_hash))) return c.json({ error: "Your current password isn't right." }, 400)
    const { rows: [r] } = await pool.query(
      `UPDATE auth.users SET password_hash = $3, token_version = token_version + 1 WHERE id = $1 AND token_version = $2 RETURNING token_version`,
      [user.id, user.version, await hashPassword(parsed.data.next)])
    if (!r) return c.json({ error: 'Your session has ended. Sign in again.' }, 401)
    return c.json({ token: signToken({ id: user.id, version: r.token_version }, env.jwtSecret) })
  } catch (e) { return fail(c, e) }
})

app.get('/me', async (c) => {
  try {
    const me = await asUser(pool, c.get('user'), loadMe)
    return me ? c.json(me) : c.json({ error: 'This account no longer exists.' }, 401)
  } catch (e) { return fail(c, e) }
})

app.get('/state', async (c) => {
  const role = c.req.query('role') as Role, school = c.req.query('school') || undefined, today = c.req.query('today') ?? ''
  if (!roles.includes(role)) return c.json({ error: 'Choose a portal.' }, 400)
  if (!isValidDate(today)) return c.json({ error: 'Send today as YYYY-MM-DD.' }, 400)
  if (school && !/^[0-9a-f-]{36}$/i.test(school)) return c.json({ error: 'Unknown school.' }, 400)
  try {
    return c.json(await asUser(pool, c.get('user'), async (db) => {
      const me = await loadMe(db)
      if (!me) throw Object.assign(new Error('This account no longer exists.'), { status: 401 })
      return loadState(db, me, role, school, today)
    }))
  } catch (e) { return fail(c, e) }
})

app.post('/actions/:name', async (c) => {
  const name = c.req.param('name')
  if (!isAction(name)) return c.json({ error: 'Unknown action.' }, 404)
  const payload = await c.req.json().catch(() => ({}))
  try {
    return c.json({ result: (await asUser(pool, c.get('user'), (db) => runAction(db, name, payload))) ?? null })
  } catch (e) { return fail(c, e) }
})

app.notFound((c) => c.json({ error: 'Not found.' }, 404))

serve({ fetch: app.fetch, port: env.port }, (info) => {
  console.log(`SLMS API on http://localhost:${info.port}  (health check: /health)`)
})
