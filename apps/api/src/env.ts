/** Settings from the environment (the .env file in the project root when running locally). */
function required(name: string, hint: string) {
  const v = process.env[name]?.trim()
  if (!v) {
    console.error(`\nMissing ${name}. ${hint}\nCopy .env.example to .env in the project root and fill it in.\n`)
    process.exit(1)
  }
  return v
}

export const env = {
  databaseUrl: required('DATABASE_URL', 'Use the connection string from your Neon project (Dashboard > Connect).'),
  jwtSecret: (() => {
    const s = required('JWT_SECRET', 'Set it to a long random string, for example from: node -e "console.log(crypto.randomBytes(48).toString(\'base64url\'))"')
    if (s.length < 32) { console.error('\nJWT_SECRET must be at least 32 characters.\n'); process.exit(1) }
    return s
  })(),
  port: Number(process.env.PORT ?? 8787),
  /** Web addresses allowed to call the API from a browser. Phones are not limited by this. */
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:8081').split(',').map((s) => s.trim()).filter(Boolean),
}
