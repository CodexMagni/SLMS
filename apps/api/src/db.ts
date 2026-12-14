import pg from 'pg'
import './patientConnect'
import type { TokenUser } from './auth'

// Dates stay as 'YYYY-MM-DD' (no time zone shifts) and numeric columns come back as numbers.
pg.types.setTypeParser(1082, (v) => v)
pg.types.setTypeParser(1700, (v) => Number(v))
pg.types.setTypeParser(20, (v) => Number(v))

export type Db = pg.PoolClient

export function createPool(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 })
  pool.on('error', (e) => console.error('Idle database connection failed:', e.message))
  return pool
}

/** Runs `fn` in one transaction as the given user, with every row-level rule applied. */
export async function asUser<T>(pool: pg.Pool, user: TokenUser, fn: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const { rows: [r] } = await db.query(`SELECT set_config('request.user_id', $1, true), (SELECT token_version FROM auth.users WHERE id = $1::uuid) AS version`, [user.id])
    if (r.version !== user.version) throw Object.assign(new Error('Your session has ended. Sign in again.'), { status: 401 })
    await db.query('SET LOCAL ROLE authenticated')
    const result = await fn(db)
    await db.query('COMMIT')
    return result
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    db.release()
  }
}

/** Runs `fn` as the database owner. Only for sign-in and sign-up, which happen before anyone is known. */
export async function asOwner<T>(pool: pg.Pool, fn: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await fn(db)
    await db.query('COMMIT')
    return result
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    db.release()
  }
}

/** A message safe to show the person, from a database error. */
export function publicError(e: unknown): { status: number; message: string } {
  const err = e as { code?: string; message?: string }
  switch (err.code) {
    case 'P0001': return { status: 400, message: err.message ?? 'Not allowed' } // RAISE EXCEPTION in our functions: written for people
    case '42501': return { status: 403, message: "You're not allowed to do that." }
    case '23505': return { status: 409, message: 'That already exists.' }
    case '23503': return { status: 400, message: 'Something this refers to no longer exists. Refresh and try again.' }
    case '42P01': case '42703': case '42883': return { status: 500, message: 'The database is missing the latest update. Run: npm run db:migrate' }
    case '23514': case '22P02': case '22007': case '22008': return { status: 400, message: 'Check the values you entered.' }
    default: return { status: 500, message: 'Something went wrong on the server. Try again.' }
  }
}
