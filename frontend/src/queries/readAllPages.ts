import type { ApiResponse, PaginationQuery } from 'task-service-common'

/**
 * The server returns a limited number of records per page. This reads, for each of the given lists, the requested page
 * and all pages after it, and joins them. It fails as a whole, so a partial list is never mistaken for a complete one.
 */
export const readAllPages = async <T extends { id: string }, P extends PaginationQuery>(
  read: (params: P) => Promise<ApiResponse<T>>,
  ...lists: P[]
): Promise<T[]> => {
  const readList = async (params: P): Promise<T[]> => {
    const first = await read(params)
    const { totalPages } = first.metadata.responsePageInfo
    const nextPages = Array.from({ length: Math.max(0, totalPages - params.page) }, (_, i) => params.page + 1 + i)
    const rest = await Promise.all(nextPages.map((page) => read({ ...params, page })))
    return [first, ...rest].flatMap((response) => response.data)
  }

  const records = (await Promise.all(lists.map(readList))).flat()
  // A record that changes while the pages are read can be on two of them
  return [...new Map(records.map((record) => [record.id, record])).values()]
}
