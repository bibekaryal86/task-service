import type { Member } from '@/api/members/members.types'
import type { Profile } from '@/lib/authsvc'
import { logger } from '@/lib/logger'

/**
 * Size-capped in-memory cache with a single, cache-wide TTL.
 *
 * All entries share one expiry window. When the window elapses, the whole
 * cache is dropped and a new window starts on the next access. Writing an
 * entry does NOT extend the window; only `clear()` (or the first access
 * after expiry) restarts it.
 *
 * Why cache-wide instead of per-entry: the cached data is refreshed as a
 * single snapshot, so entries should go stale together. This keeps the cache
 * consistent (it is either fully populated from one snapshot or empty, never
 * a mix of old and new entries), and keeps expiry O(1) with no per-entry
 * timestamps or sweeps. If entries ever need to be added independently with
 * their own lifetimes, switch to per-entry TTL.
 *
 * Multiple instances: an in-process cache is invisible to other processes.
 * With more than one server instance, a write on one leaves the others stale until a TTL expires.
 * If that matters, use a short TTL or a shared cache like Redis.
 */

type CacheKey = string | number | bigint

interface TTLMap<K extends CacheKey, T> {
  set(key: K, value: T): void
  getAll(): T[]
  get(key: K): T | undefined
  has(key: K): boolean
  delete(key: K): boolean
  clear(): void
  readonly size: number
  readonly expiresIn: number
}

function createTTLMap<K extends CacheKey, T>(name: string, max = 1000, ttl = 60 * 60 * 1000): TTLMap<K, T> {
  const map = new Map<K, T>()
  let expiresAt = Date.now() + ttl

  function evictIfExpired(): void {
    if (Date.now() > expiresAt) {
      map.clear()
      expiresAt = Date.now() + ttl
    }
  }

  return {
    set(key, value) {
      evictIfExpired()
      if (!map.has(key) && map.size >= max) {
        logger.warn(`Cache [${name}] max size [${max}] reached. Skipping set for key: [${key}]`)
        return
      }
      map.set(key, value)
    },

    getAll(): T[] {
      evictIfExpired()
      return Array.from(map.values())
    },

    get(key) {
      evictIfExpired()
      return map.get(key)
    },

    has(key) {
      evictIfExpired()
      return map.has(key)
    },

    delete(key) {
      evictIfExpired()
      return map.delete(key)
    },

    clear() {
      map.clear()
      expiresAt = Date.now() + ttl
    },

    get size() {
      evictIfExpired()
      return map.size
    },

    get expiresIn() {
      return Math.max(0, expiresAt - Date.now())
    },
  }
}

export const membersCache = createTTLMap<bigint, Member>('members', 1000, 60 * 60 * 1000)
export const usersCache = createTTLMap<number, Profile>('profiles', 1000, 60 * 60 * 1000)
