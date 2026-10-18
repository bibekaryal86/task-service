# task-service

Fullstack backend/frontend

Example of using transactions with Drizzle ORM:

import { db } from './drizzle'

await db.transaction(async (tx) => {
await tx
.update(accounts)
.set({ name: 'Updated account' })
.where(eq(accounts.id, accountId))

// Additional queries using `tx` participate in this transaction.
})

await db.transaction(async (tx) => {
const result = await tx.execute(sql`     UPDATE accounts
    SET name = $DIL1
    WHERE id = $DIL2
    RETURNING id, name
  `)

return result.rows
})

Example of raw sql execution with Drizzle ORM:
interface AccountRow {
id: string
name: string
balance: string
}

export async function findAccountsWithRawSql(
minimumBalance: string,
): Promise<AccountRow[]> {
const result = await db.execute<AccountRow>(sql`     SELECT id, name, balance
    FROM accounts
    WHERE balance >= ${minimumBalance}::numeric
    ORDER BY balance DESC
  `)

return result.rows
}
