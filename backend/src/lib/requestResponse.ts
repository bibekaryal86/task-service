import type { Request, RequestHandler, Response } from 'express'
import type {
  ApiResponse,
  ResponseCrudInfo,
  ResponsePageInfo,
  ResponseStatusInfo,
  PaginationQuery,
  ApiSingleResponse,
} from 'task-service-common'

export function parsePagination(query: PaginationQuery) {
  const page = Math.max(1, query.page || 1)
  const limit = Math.min(1000, query.limit || 100)
  return { page, limit }
}

type MetadataInput = {
  crud?: Partial<ResponseCrudInfo>
  page?: Partial<ResponsePageInfo>
}

const emptyStatus = (): ResponseStatusInfo => ({ errMsg: '' })

const emptyCrud = (): ResponseCrudInfo => ({
  insertedRowsCount: 0,
  updatedRowsCount: 0,
  deletedRowsCount: 0,
  restoredRowsCount: 0,
})

const emptyPage = (): ResponsePageInfo => ({
  totalItems: 0,
  totalPages: 0,
  pageNumber: 0,
  perPage: 0,
})

/** Success envelope. Unspecified metadata fields default to zero/empty. */
export function okResponse<T>(data: T[], meta: MetadataInput = {}): ApiResponse<T> {
  return {
    data,
    metadata: {
      responseStatusInfo: emptyStatus(),
      responseCrudInfo: { ...emptyCrud(), ...meta.crud },
      responsePageInfo: { ...emptyPage(), ...meta.page },
    },
  }
}

/** Success envelope, single with history. Unspecified metadata fields default to zero/empty. */
export function okSingleResponse<T, H>(data: T, history: H[], meta: MetadataInput = {}): ApiSingleResponse<T, H> {
  return {
    data,
    history,
    metadata: {
      responseStatusInfo: emptyStatus(),
      responseCrudInfo: { ...emptyCrud(), ...meta.crud },
      responsePageInfo: { ...emptyPage(), ...meta.page },
    },
  }
}

/** Error envelope: empty data, message only. */
export function failResponse(errMsg: string): ApiResponse<never> {
  return {
    data: [],
    metadata: {
      responseStatusInfo: { errMsg },
      responseCrudInfo: emptyCrud(),
      responsePageInfo: emptyPage(),
    },
  }
}

/** Error envelope: empty data, message only. */
export function failSingleResponse(errMsg: string): ApiSingleResponse<never> {
  return {
    data: undefined,
    history: [],
    metadata: {
      responseStatusInfo: { errMsg },
      responseCrudInfo: emptyCrud(),
      responsePageInfo: emptyPage(),
    },
  }
}

/**
 * Wraps a route so that:
 *  - it must return an ApiResponse (enforced by the compiler),
 *  - sync throws and rejected promises are forwarded to the error handler
 */
export const handleRoute =
  <T>(fn: (req: Request, res: Response) => Promise<ApiResponse<T>> | ApiResponse<T>, status?: number): RequestHandler =>
  async (req, res, next) => {
    try {
      const body = await fn(req, res)
      if (status) res.status(status)
      res.json(body)
    } catch (err) {
      next(err)
    }
  }

export const handleRouteSingleResponse =
  <T, H>(
    fn: (req: Request, res: Response) => Promise<ApiSingleResponse<T, H>> | ApiSingleResponse<T, H>,
    status?: number,
  ): RequestHandler =>
  async (req, res, next) => {
    try {
      const body = await fn(req, res)
      if (status) res.status(status)
      res.json(body)
    } catch (err) {
      next(err)
    }
  }
