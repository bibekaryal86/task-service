export interface Repository<TEntity, TCreate, TUpdate, TId> {
  create(data: TCreate): Promise<TEntity>
  readAll(): Promise<TEntity[]>
  readOne(id: TId): Promise<TEntity | null>
  update(id: TId, changes: TUpdate): Promise<TEntity | null>
  delete(id: TId): Promise<boolean>
}
