import { type APIRequestContext, expect, type Page } from '@playwright/test'

import { APP_URL, FAKES_URL, PASSWORD, type User, users } from '../../../backend/test/e2e/config'

export { APP_URL, users }

/** Empties the database, except for one member for each user. */
export const reset = async (request: APIRequestContext) => {
  expect((await request.post(`${FAKES_URL}/reset`)).ok()).toBe(true)
}

export const signIn = async (page: Page, user: User = users.ada) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(user.email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible()
  await page.getByRole('alert').getByRole('button', { name: 'Close' }).click() // it covers part of the menu
}

export const signOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Logout' }).click()
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible()
}

/** A day counted from today, at noon. */
export const day = (offset = 0) => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  date.setHours(12, 0, 0, 0)
  return date
}
export const isoDate = (date: Date) => date.toISOString().slice(0, 10)

/** Creates a task directly on the server, for tests that are about something else. */
export const createTask = async (page: Page, fields: { title: string } & Record<string, unknown>) => {
  const token = await page.evaluate(() => localStorage.getItem('access_token'))
  const response = await page.request.post('/api/v1/tasks', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      recurrence: 0,
      priority: 'medium',
      effort: 'medium',
      assignedTo: String(users.ada.id),
      startDate: day().toISOString(),
      endDate: null,
      isActive: true,
      items: [],
      notificationConfigs: [],
      ...fields,
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
}
