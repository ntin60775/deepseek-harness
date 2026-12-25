// Keyless e2e scenario: the session tab strip stays one full-width row above
// every right panel and the session panel, keeps fixed 220x55px cards under
// width pressure, and is inert while the left navigation drawer is open.
// Seeded Sessions open without model calls; later tickets extend this file.
// spec: docs/plans/session-tabs-management.md (Г1, Г6)
// invariant: the tab strip is always 60px high with 220x55px cards, every right
// panel and the session panel start below it, and the open drawer makes it inert.
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, seedSession, watchConsole, type WebScaffold } from './scaffold.ts'
import { newEnglishPage, revealNavigationDrawer, saveFailureShot } from './support.ts'

const SEED = fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url))
const SEEDED = Array.from({ length: 14 }, (_, index) =>
  brandString<SessionId>(`session-tabs-management-${index + 1}`))
const TAB_COUNT = SEEDED.length + 1

describe('web e2e: session tab strip layout and right-panel placement', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let workspaceId: string

  const strip = () => page.locator('[data-main-tabs]')
  const cards = () => page.locator('[data-active-tab]')
  const rightPanel = () => page.locator('[data-rightbar-col] [data-sidebar-right-panel]')
  const rightPanelOpen = () => page.locator('[data-rightbar-col] [data-sidebar-right-open]')
  const sessionPanel = () => page.locator('[data-workspace-session-panel]')

  async function closeSessionPanel(): Promise<void> {
    if (await sessionPanel().count() === 0) return
    await sessionPanel().getByRole('button', { name: 'Close panel', exact: true }).click()
    await sessionPanel().waitFor({ state: 'detached', timeout: 10_000 })
  }

  async function closeRightPanel(): Promise<void> {
    if (await rightPanelOpen().count() === 0) return
    await page.locator('[data-sidebar-right-toggle]').first().click()
    await rightPanelOpen().waitFor({ state: 'detached', timeout: 10_000 })
  }

  async function openRightPanel(): Promise<void> {
    if (await rightPanelOpen().count() > 0) return
    await page.locator('[data-sidebar-right-expand]').click()
    await rightPanelOpen().waitFor({ timeout: 15_000 })
  }

  async function ensureRightPanelTab(): Promise<void> {
    const column = page.locator('[data-rightbar-col]')
    if (await column.locator('[data-dockkit-tab]').count() > 0) return
    await column.locator('[data-sidebar-right-guide-entry="files"]').click()
    await column.locator('[data-dockkit-tab]').first().waitFor({ timeout: 15_000 })
  }

  async function ensureRightPanelMode(mode: 'push' | 'fullscreen'): Promise<void> {
    await openRightPanel()
    await ensureRightPanelTab()
    if (await rightPanel().getAttribute('data-sidebar-right-panel') !== mode) {
      await page.locator(`[data-sidebar-right-mode="${mode}"]`).click()
      await expect.poll(() => rightPanel().getAttribute('data-sidebar-right-panel'), { timeout: 10_000 }).toBe(mode)
    }
  }

  async function resetPanels(): Promise<void> {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await closeSessionPanel()
    await closeRightPanel()
  }

  async function expectCards(count: number): Promise<void> {
    await expect.poll(() => cards().count(), { timeout: 15_000 }).toBe(count)
    const sizes = await cards().evaluateAll(elements => elements.map((element) => {
      const rect = element.getBoundingClientRect()
      return { width: Math.round(rect.width), height: Math.round(rect.height) }
    }))
    expect(sizes).toEqual(Array.from({ length: count }, () => ({ width: 220, height: 55 })))
    const stripBox = await strip().boundingBox()
    expect(Math.round(stripBox?.height ?? 0)).toBe(60)
  }

  async function expectPanelBelowStrip(): Promise<void> {
    await expect.poll(async () => page.evaluate(() => {
      const tabStrip = document.querySelector('[data-main-tabs]')
      const panel = document.querySelector('[data-rightbar-col] [data-sidebar-right-panel][data-sidebar-right-open]')
      if (tabStrip === null || panel === null) return Number.NaN
      return panel.getBoundingClientRect().top - tabStrip.getBoundingClientRect().bottom
    }), { timeout: 15_000 }).toBeGreaterThanOrEqual(-1)
  }

  async function visibleCards(): Promise<{ id: string; x: number; y: number; rightHalf: boolean }[]> {
    return await page.evaluate(() => {
      const holding = document.querySelector('[data-main-tabs]')
      if (!(holding instanceof HTMLElement)) return []
      const holdingRect = holding.getBoundingClientRect()
      const first = holding.querySelector('[data-active-tab]')
      const clip = (first?.parentElement ?? holding).getBoundingClientRect()
      return [...holding.querySelectorAll('[data-active-tab]')].flatMap((element) => {
        const id = element.getAttribute('data-session-id')
        if (id === null) return []
        const rect = element.getBoundingClientRect()
        if (rect.left < clip.left - 0.5 || rect.right > clip.right + 0.5) return []
        const x = rect.left + rect.width / 2
        return [{
          id,
          x,
          y: rect.top + rect.height / 2,
          rightHalf: x >= holdingRect.left + holdingRect.width / 2,
        }]
      })
    })
  }

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    const fixture = await readFile(SEED, 'utf8')
    const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd, 'Tab management')
    workspaceId = String(workspace.id)
    for (const id of SEEDED) {
      await seedSession(scaffold, fixture, id, undefined, { createdAt: Date.now() - 3_600_000 })
      await workspace.attachSession(id)
    }
    // Startup selects the newest Workspace and creates its blank Session there,
    // so the seeded Workspace starts without an active tab.
    const startupDirectory = join(scaffold.workspaceCwd, 'startup-workspace')
    await mkdir(startupDirectory, { recursive: true })
    await scaffold.ctx.workspaceRegistry.create(startupDirectory)
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    await page.setViewportSize({ width: 1440, height: 1000 })
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    await page.locator('[data-active-strip]').waitFor({ timeout: 30_000 })
    await page.locator('[data-active-tab]').first().waitFor({ timeout: 30_000 })
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await sessionPanel().waitFor({ timeout: 15_000 })
    for (const id of SEEDED) {
      await sessionPanel().locator(`[data-row-key="session:${id}"]`).click()
      await page.locator(`[data-conversation-session="${id}"]`).waitFor({ timeout: 15_000 })
    }
    await closeSessionPanel()
    await page.waitForFunction(count => document.querySelectorAll('[data-active-tab]').length === count, TAB_COUNT, { timeout: 15_000 })
  }, 180_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('keeps every open tab card 220x55 and the strip 60px with 15 and 2 tabs, including a compressed center', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-width'))
    await resetPanels()
    await expectCards(TAB_COUNT)
    await openRightPanel()
    await ensureRightPanelTab()
    await page.setViewportSize({ width: 1100, height: 1000 })
    await expect.poll(() => rightPanelOpen().count(), { timeout: 10_000 }).toBe(1)
    await expect.poll(async () => page.evaluate(() => {
      const tabStrip = document.querySelector('[data-main-tabs]')
      const center = document.querySelector('[data-main-sessions]')?.parentElement
      if (!(tabStrip instanceof HTMLElement) || !(center instanceof HTMLElement)) return false
      return center.getBoundingClientRect().width < tabStrip.getBoundingClientRect().width
    }), { timeout: 10_000 }).toBe(true)
    await expectCards(TAB_COUNT)
    await closeRightPanel()
    await page.setViewportSize({ width: 1440, height: 1000 })

    const ids = await cards().evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')))
    for (const id of ids.slice(2)) {
      if (id === null) continue
      await page.locator(`[data-active-tab][data-session-id="${id}"] [data-tab-close]`).click()
      await expect.poll(() => page.locator(`[data-active-tab][data-session-id="${id}"]`).count(), { timeout: 10_000 }).toBe(0)
    }
    await expectCards(2)

    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await sessionPanel().waitFor({ timeout: 15_000 })
    for (const id of ids.slice(2)) {
      if (id === null) continue
      await sessionPanel().locator(`[data-row-key="session:${id}"]`).click()
      await page.locator(`[data-conversation-session="${id}"]`).waitFor({ timeout: 15_000 })
    }
    await closeSessionPanel()
    await expectCards(TAB_COUNT)
  }, 180_000)

  it('starts the push right panel below the tab strip at 1440px', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-push'))
    await resetPanels()
    await ensureRightPanelMode('push')
    await expectPanelBelowStrip()
    await closeRightPanel()
  }, 60_000)

  it('starts the fullscreen right panel and its dockkit tab strip below the session tab strip', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-fullscreen'))
    await resetPanels()
    await ensureRightPanelMode('fullscreen')
    await expectPanelBelowStrip()
    await expect.poll(async () => page.evaluate(() => {
      const tabStrip = document.querySelector('[data-main-tabs]')
      if (!(tabStrip instanceof HTMLElement)) return Number.NaN
      const tabsBottom = tabStrip.getBoundingClientRect().bottom
      const strips = [...document.querySelectorAll('[data-rightbar-col] [data-dockkit-strip]')]
      if (strips.length === 0) return Number.NaN
      return Math.min(...strips.map(element => element.getBoundingClientRect().top - tabsBottom))
    }), { timeout: 15_000 }).toBeGreaterThanOrEqual(-1)
    await page.locator('[data-sidebar-right-mode="push"]').click()
    await expect.poll(() => rightPanel().getAttribute('data-sidebar-right-panel'), { timeout: 10_000 }).toBe('push')
    await closeRightPanel()
  }, 60_000)

  it('starts the automatically fullscreen right panel below the tab strip at 720px', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-auto-fullscreen'))
    await resetPanels()
    await ensureRightPanelMode('push')
    await page.setViewportSize({ width: 720, height: 1000 })
    await expect.poll(() => rightPanel().getAttribute('data-sidebar-right-panel'), { timeout: 10_000 }).toBe('fullscreen')
    await expectPanelBelowStrip()
    await closeRightPanel()
    await page.setViewportSize({ width: 1440, height: 1000 })
  }, 60_000)

  it('lets a real click on the rightmost visible tab card pass in fullscreen', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-click'))
    await resetPanels()
    await ensureRightPanelMode('fullscreen')
    await expectPanelBelowStrip()
    const all = await visibleCards()
    const rightHalf = all.filter(card => card.rightHalf)
    expect(rightHalf.length).toBeGreaterThan(0)
    const target = rightHalf[rightHalf.length - 1]!
    const other = all.find(card => card.id !== target.id)
    expect(other).toBeDefined()
    await page.locator(`[data-active-tab][data-session-id="${other!.id}"] [role="tab"]`).click()
    await expect.poll(() => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id'), { timeout: 10_000 })
      .toBe(other!.id)
    const after = (await visibleCards()).filter(card => card.rightHalf)
    const clickTarget = after[after.length - 1] ?? target
    const hit = await page.evaluate(({ x, y }) => {
      const element = document.elementFromPoint(x, y)
      return element?.closest('[data-active-tab]')?.getAttribute('data-session-id') ?? null
    }, clickTarget)
    expect(hit).toBe(clickTarget.id)
    await page.locator(`[data-active-tab][data-session-id="${clickTarget.id}"] [role="tab"]`).click()
    await expect.poll(() => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id'), { timeout: 10_000 })
      .toBe(clickTarget.id)
    await closeRightPanel()
  }, 60_000)

  it('starts the session panel below the tab strip', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-session-panel'))
    await resetPanels()
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await sessionPanel().waitFor({ timeout: 15_000 })
    await expect.poll(async () => page.evaluate(() => {
      const tabStrip = document.querySelector('[data-main-tabs]')
      const panel = document.querySelector('[data-workspace-session-panel]')
      if (tabStrip === null || panel === null) return Number.NaN
      return panel.getBoundingClientRect().top - tabStrip.getBoundingClientRect().bottom
    }), { timeout: 10_000 }).toBeGreaterThanOrEqual(-1)
    await closeSessionPanel()
  }, 60_000)

  it('makes the tab strip inert while the navigation drawer is open at 720px', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-inert'))
    await resetPanels()
    await page.setViewportSize({ width: 720, height: 1000 })
    await revealNavigationDrawer(page, 'en')
    await expect.poll(() => strip().evaluate(element => element.hasAttribute('inert')), { timeout: 10_000 }).toBe(true)
    const focusedInside = await page.evaluate(() => {
      const tabStrip = document.querySelector('[data-main-tabs]')
      if (!(tabStrip instanceof HTMLElement)) return true
      const button = tabStrip.querySelector('button')
      if (button === null) return false
      button.focus()
      return document.activeElement === button
    })
    expect(focusedInside).toBe(false)
    await page.locator('[data-sidebar-mask]').click()
    await expect.poll(() => page.locator('[data-sidebar-drawer][data-sidebar-collapsed]').count(), { timeout: 10_000 }).toBe(1)
    await expect.poll(() => strip().evaluate(element => element.hasAttribute('inert')), { timeout: 10_000 }).toBe(false)
    await page.setViewportSize({ width: 1440, height: 1000 })
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)
})
