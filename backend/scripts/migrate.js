import { spawn } from 'node:child_process'
import dotenv from 'dotenv'

dotenv.config() // no-op if .env is missing; never overrides existing env vars

const target = (process.env.DB_ENV || 'sandbox').toLowerCase()
if (!['sandbox', 'prod'].includes(target)) {
  console.error(`DB_ENV must be "sandbox" or "prod" (got "${target}")`)
  process.exit(1)
}
const sfx = target.toUpperCase()
const get = (name, fallback) => process.env[`${name}_${sfx}`] || fallback
const need = (name) => {
  const v = get(name)
  if (!v) {
    console.error(`Missing ${name}_${sfx}`)
    process.exit(1)
  }
  return v
}

const [direction, ...extraArgs] = process.argv.slice(2)
if (!['up', 'down'].includes(direction)) {
  console.error('Usage: node scripts/migrate.js <up|down> [node-pg-migrate args]')
  process.exit(1)
}
if (target === 'prod' && direction === 'down' && process.env.ALLOW_PROD_DOWN !== 'true') {
  console.error('Refusing to run "down" on prod. Set ALLOW_PROD_DOWN=true to override.')
  process.exit(1)
}

const user = encodeURIComponent(need('PGUSER'))
const password = encodeURIComponent(need('PGPASSWORD'))
const host = get('PGHOST', 'localhost')
const port = get('PGPORT', '5432')
const database = need('PGDATABASE')
const schema = get('PGSCHEMA', 'public')
const ssl = get('PGSSL', 'false') === 'true'

const databaseUrl = `postgres://${user}:${password}@${host}:${port}/${database}` + (ssl ? '?sslmode=no-verify' : '')

const args = [
  'node-pg-migrate',
  direction,
  '--schema',
  schema,
  '--migrations-schema',
  schema,
  // '--create-schema',
  ...extraArgs,
]

console.log(
  `Running "${direction}" against ${target} (${host}:${port}/${database}, schema ${schema}, ssl ${ssl ? 'on' : 'off'})`,
)
const child = spawn('npx', args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DATABASE_URL: databaseUrl },
})

child.on('exit', (code) => process.exit(code ?? 1))
