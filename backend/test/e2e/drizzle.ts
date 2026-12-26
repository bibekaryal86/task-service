import { getTestDatabase, queryTestDatabase } from '../support/database'

// Stands in for src/database/drizzle.ts, see server.ts. The database must be initialized before this is loaded.

export const db = getTestDatabase()

export const isDbReady = async (): Promise<boolean> => {
  await queryTestDatabase('SELECT 1')
  return true
}
