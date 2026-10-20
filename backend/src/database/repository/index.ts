import { type PaginatedResult } from '@/types'

export interface Repository<TEntity, TCreate, TUpdate, TId> {
  create(data: TCreate): Promise<TEntity>
  readAll(): Promise<TEntity[]>
  read(pageNumber: number, perPage: number): Promise<PaginatedResult<TEntity>>
  readOne(id: TId): Promise<TEntity | null>
  update(id: TId, changes: TUpdate): Promise<TEntity | null>
  delete(id: TId): Promise<boolean>
}
