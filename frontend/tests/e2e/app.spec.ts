import { expect, type Page, test } from '@playwright/test'

import { faintTexts } from './contrast'
import { APP_URL, createTask, day, isoDate, reset, signIn, signOut, users } from './support'

test.beforeEach(async ({ page, request }) => {
  await page.route(
    (url) => url.origin !== APP_URL,
    (route) => route.abort(),
  ) // the web font, for one
  await reset(request)
})

const drawer = (page: Page) => page.locator('.MuiDrawer-paper')
const group = (page: Page, key: 'over' | 'today' | 'next' | 'done') => page.locator(`#g-${key}`).locator('..')
const menu = (page: Page) => page.getByRole('banner').getByRole('link')

test('signs in, stays signed in after a reload, and signs out', async ({ page }) => {
  await page.goto('/tasks')
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible()

  await signIn(page)
  await expect(page).toHaveURL('/home')
  await expect(page.getByRole('banner')).toContainText(users.ada.name)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible()

  await signOut(page)
  await page.goto('/home')
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible()
})

test('creates a task and completes it on the home page', async ({ page }) => {
  await signIn(page)
  await menu(page).filter({ hasText: 'Tasks' }).last().click()
  await page.getByRole('button', { name: 'New task' }).click()
  const form = drawer(page)
  await form.getByLabel(/^Title/).fill('Water the plants')
  await form.getByLabel(/^Repeat every/).fill('0')
  await form.getByLabel(/^Start/).fill(`${isoDate(day())}T12:00`)
  await form.getByRole('button', { name: 'Create task' }).click()
  await expect(page.getByText('WATER THE PLANTS', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: /Tasks Mgmt System/ }).click()
  await expect(group(page, 'today')).toContainText('WATER THE PLANTS')
  await group(page, 'today').getByRole('checkbox').click()

  await expect(page.getByText('Completed “WATER THE PLANTS”')).toBeVisible()
  await expect(group(page, 'today')).not.toContainText('WATER THE PLANTS')

  await page.reload() // it was stored, not just shown
  await page.locator('#g-done').click()
  await expect(group(page, 'done')).toContainText('WATER THE PLANTS')
})

test('reschedules a task with the date picker, which moves it in the calendar', async ({ page }) => {
  await signIn(page)
  await createTask(page, { title: 'Bins' })
  await page.reload()
  const target = day(3)

  await page.getByRole('button', { name: 'BINS' }).click()
  await drawer(page).getByRole('button', { name: 'Reschedule' }).click()
  const picker = page.locator('.MuiPopover-paper')
  await picker.locator('input[type=date]').fill(isoDate(target))
  await picker.getByRole('button', { name: 'Reschedule' }).click()
  await expect(page.getByText(`Rescheduled to ${isoDate(target)} 12:00`)).toBeVisible()
  await drawer(page).getByRole('button', { name: 'Close' }).click()

  await menu(page).filter({ hasText: 'Calendar' }).click()
  if (target.getMonth() !== day().getMonth()) await page.getByRole('button', { name: 'Next month' }).click()
  const name = target.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  await expect(page.getByRole('button', { name: `${name}: 0 of 1 done` })).toContainText('BINS')
})

test('narrows the tasks to those in any of the chosen areas', async ({ page }) => {
  await signIn(page)
  await createTask(page, { title: 'Bins', taskArea: ['Outside'] })
  await createTask(page, { title: 'Boiler', taskArea: ['Garage'] })
  await createTask(page, { title: 'Dishes', taskArea: ['Kitchen'] })
  await page.goto('/tasks')
  const shown = page.getByText(/^(BINS|BOILER|DISHES)$/)
  await expect(shown).toHaveCount(3)
  const showFilters = page.getByRole('button', { name: 'Show filters' })
  if (await showFilters.isVisible()) await showFilters.click()
  const pick = async (area: string) => {
    await page.getByLabel('Task Areas').click()
    await page.getByRole('option', { name: area }).click()
  }

  await pick('GARAGE')
  await expect(shown).toHaveText(['BOILER'])

  await pick('OUTSIDE')
  await expect(shown).toHaveText(['BINS', 'BOILER'])
})

test('shows why the server refuses a member', async ({ page }) => {
  await signIn(page)
  await page.goto('/members')
  await page.getByRole('button', { name: 'Create New Member' }).click()
  const form = page.getByRole('dialog', { name: 'Create Member' })
  await form.getByLabel('Name').fill('Another Ada')
  await form.getByLabel('Email').fill(users.ada.email.toUpperCase())
  await form.getByLabel('Timezone').fill('Nowhere')

  await form.getByRole('button', { name: 'Create Member' }).click()
  await expect(page.getByText('Invalid timezone', { exact: true })).toBeVisible()

  await form.getByLabel('Timezone').fill('UTC')
  await form.getByRole('button', { name: 'Create Member' }).click()
  await expect(page.getByText('Duplicate value: email', { exact: true })).toBeVisible()
  await expect(form).toBeVisible()
})

test('offers each user only what they may do', async ({ page }) => {
  const labels = async () => (await menu(page).allTextContents()).slice(1) // the first is the title

  await signIn(page, users.ada)
  expect(await labels()).toEqual(['Tasks', 'Calendar', 'Logs', 'Members'])
  await page.goto('/tasks')
  await expect(page.getByRole('button', { name: 'New task' })).toBeVisible()
  await signOut(page)

  await signIn(page, users.bob)
  expect(await labels()).toEqual(['Tasks', 'Calendar'])
  await page.goto('/tasks')
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New task' })).toBeHidden()
})

const PAGES = [
  ['/home', 'Home'],
  ['/tasks', 'Tasks'],
  ['/calendar', /\d{4}$/],
  ['/logs', 'Notification Logs'],
  ['/members', 'Members'],
  ['/no-such-page', '404'],
] as const

test.describe('on a phone', () => {
  const WIDTH = 390
  test.use({ viewport: { width: WIDTH, height: 844 }, hasTouch: true, isMobile: true })

  test('fits every page in the width of the screen', async ({ page }) => {
    await signIn(page)
    await createTask(page, { title: 'Take the garden waste to the recycling centre', taskArea: ['Outside'] })

    for (const [path, heading] of PAGES) {
      await test.step(path, async () => {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
        await page.waitForLoadState('networkidle')
        const width = await page.evaluate(() => document.documentElement.scrollWidth)
        expect.soft(width, `the width of ${path}`).toBeLessThanOrEqual(WIDTH)
      })
    }
  })

  test('keeps the actions of a member in reach', async ({ page }) => {
    const email = 'a.rather.long.address.that.does.not.fit@subdomain.example.com'
    await signIn(page)
    await page.goto('/members')
    await page.getByRole('button', { name: 'Create New Member' }).click()
    const form = page.getByRole('dialog', { name: 'Create Member' })
    await form.getByLabel('Name').fill('Grace Hopper')
    await form.getByLabel('Email').fill(email)
    await form.getByLabel('Timezone').fill('America/Argentina/Buenos_Aires')
    await form.getByRole('button', { name: 'Create Member' }).click()

    const actions = page.getByRole('row').filter({ hasText: email }).getByRole('button')
    await expect(actions).toHaveCount(3)
    for (const action of await actions.all()) {
      const { x, width } = (await action.boundingBox())!
      expect(x + width).toBeLessThanOrEqual(WIDTH)
    }
  })

  test('offers the pages in a menu', async ({ page }) => {
    await signIn(page)

    await page.getByRole('banner').getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Calendar' }).click()

    await expect(page).toHaveURL('/calendar')
    await expect(page.getByRole('menu')).toBeHidden()
  })
})

const READABLE = 2.5 // text on a gradient is judged by the least favourable end, so this is a little below the usual 3

test('is readable on every page, in light and in dark mode', async ({ page }) => {
  await signIn(page)
  await createTask(page, { title: 'Bins', taskArea: ['Outside'], priority: 'high' })
  await createTask(page, { title: 'Boiler', priority: 'low', startDate: day(1).toISOString() })

  for (const mode of ['light', 'dark']) {
    if (mode === 'dark') await page.getByRole('button', { name: 'Switch to dark mode' }).click()

    for (const [path, heading] of PAGES) {
      await test.step(`${path} in ${mode} mode`, async () => {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
        await page.waitForLoadState('networkidle')
        expect.soft(await faintTexts(page, READABLE), `${path} in ${mode} mode`).toEqual([])
      })
    }
    await page.goto('/home')
  }
})
