import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const KEYLEN = 64
const COST = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password.normalize('NFKC'), salt, KEYLEN, COST, (e, key) => (e ? reject(e) : resolve(key))))

/** scrypt$<salt>$<hash>, both base64url. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64url')}$${(await derive(password, salt)).toString('base64url')}`
}

export async function checkPassword(password: string, stored: string) {
  const [kind, salt, hash] = stored.split('$')
  if (kind !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64url')
  const actual = await derive(password, Buffer.from(salt, 'base64url'))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

/** A hash to compare against when the email is unknown, so both cases take the same time. */
export const decoyHash = await hashPassword(randomBytes(12).toString('hex'))

const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url')
const TOKEN_DAYS = 30

/** Who a token is for, and which password version it was issued under. */
export interface TokenUser { id: string; version: number }

/** A signed token (HS256 JWT) that says who this is, valid for 30 days or until the password changes. */
export function signToken({ id, version }: TokenUser, secret: string) {
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify({ sub: id, v: version, iat: now, exp: now + TOKEN_DAYS * 86400 }))}`
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
}

/** The user in a correctly signed, unexpired token, or null. */
export function readToken(token: string, secret: string): TokenUser | null {
  const [header, payload, signature] = token.split('.')
  if (!header || !payload || !signature) return null
  const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest()
  const given = Buffer.from(signature, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const { alg } = JSON.parse(Buffer.from(header, 'base64url').toString()) as { alg?: string }
    const { sub, exp, v = 0 } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string; exp?: number; v?: number }
    if (alg !== 'HS256' || typeof sub !== 'string' || typeof exp !== 'number' || exp < Date.now() / 1000) return null
    return { id: sub, version: v }
  } catch {
    return null
  }
}

/** At most `limit` tries per key in each window. Kept in memory: enough for one server. */
export function rateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; until: number }>()
  return (key: string) => {
    const now = Date.now()
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.until < now) hits.delete(k)
    const h = hits.get(key)
    if (!h || h.until < now) { hits.set(key, { count: 1, until: now + windowMs }); return true }
    h.count++
    return h.count <= limit
  }
}
