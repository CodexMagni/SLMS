// Puts an existing account on the platform team, so it can approve schools.
// Usage: npm run make-admin -- you@example.com
import pg from 'pg'
import '../src/patientConnect'

const email = process.argv[2]?.trim().toLowerCase()
const url = process.env.DATABASE_URL
if (!url) { console.error('Set DATABASE_URL in .env first.'); process.exit(1) }
if (!email) { console.error('Give the email of an account that has signed up, for example: npm run make-admin -- you@example.com'); process.exit(1) }

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  const { rows: [u] } = await client.query(`SELECT id FROM auth.users WHERE email = $1`, [email])
  if (!u) { console.error(`No account uses ${email}. Sign up in the app first, then run this again.`); process.exitCode = 1 }
  else {
    await client.query(`INSERT INTO platform_admins (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [u.id])
    console.log(`${email} is on the platform team. Sign out and in again to see the Platform portal.`)
  }
} finally {
  await client.end()
}
