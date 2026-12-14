// Applies db/migrations/*.sql to the database in DATABASE_URL, in name order, each one once, each in a transaction.
import { readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'
import '../src/patientConnect'

const url = process.env.DATABASE_URL
if (!url) { console.error('Set DATABASE_URL in .env first (your Neon connection string).'); process.exit(1) }

const dir = new URL('../../../db/migrations/', import.meta.url)
const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  await client.query(`CREATE SCHEMA IF NOT EXISTS migrations; CREATE TABLE IF NOT EXISTS migrations.applied (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
  const done = new Set((await client.query(`SELECT name FROM migrations.applied`)).rows.map((r) => r.name as string))
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  let count = 0
  for (const f of files) {
    if (done.has(f)) continue
    process.stdout.write(`Applying ${f} ... `)
    try {
      await client.query('BEGIN')
      await client.query(readFileSync(new URL(f, dir), 'utf8'))
      await client.query(`INSERT INTO migrations.applied (name) VALUES ($1)`, [f])
      await client.query('COMMIT')
      console.log('done')
      count++
    } catch (e) {
      await client.query('ROLLBACK')
      console.log('FAILED')
      throw e
    }
  }
  console.log(count ? `\n${count} migration(s) applied.` : 'The database is up to date.')
} finally {
  await client.end()
}
