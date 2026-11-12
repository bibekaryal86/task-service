import type { Tx } from '@/lib/actor'
import { type PaginatedResult } from '@/types'

export interface Repository<TEntity, TCreate, TUpdate, TId = bigint, TFilter = Record<string, unknown>> {
  create(data: TCreate, actorId: number, tx?: Tx): Promise<TEntity>
  readAll(tx?: Tx): Promise<TEntity[]>
  read(pageNumber: number, perPage: number, filter?: TFilter, tx?: Tx): Promise<PaginatedResult<TEntity>>
  readOne(id: TId, tx?: Tx): Promise<TEntity | null>
  update(id: TId, changes: TUpdate, actorId: number, tx?: Tx): Promise<TEntity | null>
  delete(id: TId, actorId: number, tx?: Tx): Promise<boolean>
}
