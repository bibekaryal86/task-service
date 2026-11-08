import { readdir, readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { drizzle } from 'drizzle-orm/pglite'

let pg: PGlite | undefined
let database: ReturnType<typeof drizzle> | undefined

export async function initializeTestDatabase(): Promise<void> {
  pg = await PGlite.create({ extensions: { citext } })
  await pg.exec(
    `CREATE SCHEMA ${process.env.PGSCHEMA_SANDBOX}; SET search_path TO ${process.env.PGSCHEMA_SANDBOX}, public`,
  )

  const schema = await import('../../src/database/schema')
  database = drizzle(pg, { schema })

  const dir = new URL('../../migrations/', import.meta.url)
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
  if (files.length === 0) throw new Error('No migrations found')

  for (const file of files) {
    const up = (await readFile(new URL(file, dir), 'utf8')).split('-- Down Migration')[0]
    if (!up) throw new Error(`Could not locate the up migration in ${file}`)
    await pg.exec(up)
  }
}

export function getTestDatabase(): ReturnType<typeof drizzle> {
  if (!database) throw new Error('Test database has not been initialized')
  return database
}

export async function resetTestDatabase(): Promise<void> {
  if (!pg) throw new Error('Test database has not been initialized')
  const { rows } = await pg.query<{ tablename: string }>('SELECT tablename FROM pg_tables WHERE schemaname = $1', [
    process.env.PGSCHEMA_SANDBOX,
  ])
  if (rows.length === 0) return
  await pg.exec(`TRUNCATE TABLE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`)
}

export async function readAuditRows(
  tableName: string,
  recordId: string,
): Promise<{ action: string; changedBy: string | null }[]> {
  if (!pg) throw new Error('Test database has not been initialized')
  const { rows } = await pg.query<{ action: string; changed_by: string | number | bigint | null }>(
    'SELECT action, changed_by FROM audit_logs WHERE table_name = $1 AND record_id = $2 ORDER BY id',
    [tableName, recordId],
  )
  return rows.map((r) => ({ action: r.action, changedBy: r.changed_by === null ? null : String(r.changed_by) }))
}

export async function queryTestDatabase<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (!pg) throw new Error('Test database has not been initialized')
  const { rows } = await pg.query<T>(sql, params)
  return rows
}

export async function closeTestDatabase(): Promise<void> {
  if (pg) await pg.close()
}
