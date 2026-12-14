// Gives someone who is locked out a temporary password, and ends their other sign-ins.
// Check who is asking before you run this. Usage: npm run reset-password -- person@example.com
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import '../src/patientConnect'
import { hashPassword } from '../src/auth'

const email = process.argv[2]?.trim().toLowerCase()
const url = process.env.DATABASE_URL
if (!url) { console.error('Set DATABASE_URL in .env first.'); process.exit(1) }
if (!email) { console.error('Give their email, for example: npm run reset-password -- person@example.com'); process.exit(1) }

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  const password = randomBytes(12).toString('base64url')
  const { rowCount } = await client.query(`UPDATE auth.users SET password_hash = $2, token_version = token_version + 1 WHERE email = $1`, [email, await hashPassword(password)])
  if (!rowCount) { console.error(`No account uses ${email}.`); process.exitCode = 1 }
  else console.log(`Temporary password for ${email}: ${password}\nAsk them to change it under Account after they sign in.`)
} finally {
  await client.end()
}
