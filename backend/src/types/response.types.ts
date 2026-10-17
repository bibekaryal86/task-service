export type ResponseStatusInfo = { errMsg: string }

export type ResponseCrudInfo = {
  insertedRowsCount: number
  updatedRowsCount: number
  deletedRowsCount: number
  restoredRowsCount: number
}

export type ResponsePageInfo = {
  totalItems: number
  totalPages: number
  pageNumber: number
  perPage: number
}

export type ResponseMetadata = {
  responseStatusInfo: ResponseStatusInfo
  responseCrudInfo: ResponseCrudInfo
  responsePageInfo: ResponsePageInfo
}

export type ApiResponse<T> = {
  data: T[]
  metadata: ResponseMetadata
}
