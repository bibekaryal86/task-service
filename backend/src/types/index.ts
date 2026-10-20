export type PaginatedResult<T> = {
  content: T[]
  pagination: {
    totalItems: number
    totalPages: number
    pageNumber: number
    perPage: number
  }
}
