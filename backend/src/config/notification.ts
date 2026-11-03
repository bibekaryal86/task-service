export const MAX_ATTEMPTS = 5
export const CATCH_UP_MS = 24 * 3_600_000 // a never-attempted reminder older than this is dropped
export const STALE_PENDING_MS = 10 * 60_000 // a claim older than this means the worker died mid-send
const BACKOFF_MS = [5 * 60_000, 15 * 60_000, 3_600_000, 4 * 3_600_000]
/** Wait after the Nth failed attempt before the next one. */
export const backoffMs = (attempt: number) => BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length) - 1] ?? 4 * 3_600_000
