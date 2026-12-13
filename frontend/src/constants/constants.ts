import type { LeadTime, MemberDto } from 'task-service-common'

import type { GroupKey, ItemStatus } from '@/types'

export const BASE_URL = '/api'
export const BASE_URL_AUTH = '/auth/api'
export const APP_ID = import.meta.env.VITE_TSKSVC_APPID || '0'
export const COMMON_HEADERS = {
  'Content-Type': 'application/json',
  'x-auth-appid': APP_ID,
}

export const INVALID_SESSION = 'Your session has expired. Please log in again.'
export const ACCESS_TOKEN_KEY = 'access_token'

export const ACTION_TYPE = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  HISTORY: 'HISTORY',
} as const

export type ModalAction =
  typeof ACTION_TYPE.CREATE | typeof ACTION_TYPE.UPDATE | typeof ACTION_TYPE.DELETE | typeof ACTION_TYPE.HISTORY

export const FULL_MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
]

export const FULL_MONTHS_ONLY = FULL_MONTHS.map((month) => month.label)

// Theme Constants
export const THEME_MODES = {
  LIGHT: 'light',
  DARK: 'dark',
} as const

export type ThemeMode = (typeof THEME_MODES)[keyof typeof THEME_MODES]

// Color Constants
export const COLORS = {
  PRIMARY: {
    LIGHT: '#1976d2',
    DARK: '#90caf9',
  },
  SECONDARY: {
    LIGHT: '#dc004e',
    DARK: '#f48fb1',
  },
  BACKGROUND: {
    LIGHT: '#ffffff',
    DARK: '#121212',
    PAPER_LIGHT: '#ffffff',
    PAPER_DARK: '#1e1e1e',
  },
  APP_BAR: {
    LIGHT: '#1976d2',
    DARK: '#0d47a1',
  },
  ACCENT: {
    YELLOW: '#ffeb3b',
  },
} as const

// Storage Constants
export const STORAGE_KEYS = {
  THEME: 'theme-storage',
} as const

// Animation Constants
export const ANIMATION = {
  DURATION: {
    SHORT: '0.3s',
    MEDIUM: '0.5s',
    LONG: '1s',
  },
} as const

// Z-Index Constants
export const Z_INDEX = {
  SPINNER: 5555,
} as const

// Displays
export const DAY_MS = 864e5
export const UPCOMING_INSTANCES = 25

export const HOME_TASK_GROUPS: { key: GroupKey; label: string; danger?: boolean; empty: string }[] = [
  { key: 'over', label: 'Overdue', danger: true, empty: 'Nothing overdue' },
  { key: 'today', label: 'Today', empty: 'Nothing here' },
  { key: 'next', label: 'Next 7 days', empty: 'Nothing here' },
  { key: 'done', label: 'Done this week', empty: 'Nothing here' },
]

export const DEFAULT_LEAD_TIME: LeadTime = '00:00:00'
export const DEFAULT_SEND_TIME: LeadTime = '06:00:00'
export const LEAD_TIME_REGEX = /^(?:(\d+)\s*days?)?\s*(?:(\d+):(\d{2}):(\d{2}))?$/i
export const MAX_RECURRENCE_DAYS = 365
export const CALENDAR_WEEK_START = 1 // 1 = Monday, 0 = Sunday
export const MAX_TITLES = 3
export const MAX_DOTS = 6

// Members
export const MEMBER_PALETTE = ['#8e5cf7', '#e8590c', '#0b8f6a', '#2f6feb', '#c2255c', '#b26a00']
export const UNKNOWN_COLOR = '#98a2b3'

export const STATUS_ORDER: ItemStatus[] = ['done', 'overdue', 'pending', 'skipped']

export const STATUS_META: Record<ItemStatus, { label: string; color: string }> = {
  done: { label: 'Done', color: 'success.main' },
  overdue: { label: 'Overdue', color: 'error.main' },
  pending: { label: 'Pending', color: 'info.main' },
  skipped: { label: 'Skipped', color: 'text.disabled' },
}

export const WEEKDAYS: string[] = Array.from({ length: 7 }, (_, i) =>
  new Date(2024, 0, 7 + CALENDAR_WEEK_START + i).toLocaleDateString('en-US', { weekday: 'short' }),
)

export const unknownMember: MemberDto = {
  createdAt: '',
  createdByUser: '',
  email: 'unknown email',
  history: [],
  id: '',
  name: 'Unknown Member',
  timezone: '',
  updatedAt: '',
  updatedByUser: '',
}
