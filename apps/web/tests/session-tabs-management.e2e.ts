// Keyless e2e scenario: the session tab strip stays one full-width row above
// every right panel and the session panel, keeps fixed 220x55px cards under
// width pressure, and is inert while the left navigation drawer is open.
// Seeded Sessions open without model calls; later tickets extend this file.
// spec: docs/plans/session-tabs-management.md (Г1, Г6)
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
  const tabsScroll = () => page.locator('[data-active-tabs]')
  const scrollLeftButton = () => strip().getByRole('button', { name: 'Scroll tabs left', exact: true })
  const scrollRightButton = () => strip().getByRole('button', { name: 'Scroll tabs right', exact: true })
  const allTabsButton = () => strip().getByRole('button', { name: 'All open tabs', exact: true })
  const newSessionButton = () => strip().getByRole('button', { name: 'New session', exact: true })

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

  // spec: docs/plans/session-tabs-management.md (Г1, Г2)
  it('reveals card actions on hover and keyboard focus while keeping the space title clear, and omits them on the blank card', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-card-actions'))
    await resetPanels()
    const target = page.locator('[data-active-tab]:not([data-selected]):has([data-tab-actions])').first()
    await target.hover()
    const hovered = await target.evaluate((card) => {
      const main = card.querySelector('[data-tab-main]')
      const actions = card.querySelector('[data-tab-actions]')
      const meta = main?.children[1]
      const space = meta?.children[0]
      const time = meta?.children[2]
      if (!(main instanceof HTMLElement) || !(actions instanceof HTMLElement)
        || !(space instanceof HTMLElement) || !(time instanceof HTMLElement)) return null
      const actionsRect = actions.getBoundingClientRect()
      const spaceRect = space.getBoundingClientRect()
      return {
        visibility: getComputedStyle(actions).visibility,
        spaceRight: spaceRect.right,
        actionsLeft: actionsRect.left,
        spaceWidth: spaceRect.width,
        timeDisplay: getComputedStyle(time).display,
      }
    })
    expect(hovered).not.toBeNull()
    expect(hovered?.visibility).toBe('visible')
    expect(hovered?.timeDisplay).toBe('none')
    expect(hovered?.spaceWidth).toBeGreaterThanOrEqual(130)
    expect(hovered?.spaceRight ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(hovered?.actionsLeft ?? 0)

    await page.mouse.move(0, 0)
    const main = target.locator('[data-tab-main]')
    const targetId = await target.getAttribute('data-session-id')
    if (targetId === null) throw new Error('missing target session id')
    const tabIds = await cards().evaluateAll(nodes => nodes.map(node => node.getAttribute('data-session-id')))
    const expectedId = tabIds[(tabIds.indexOf(targetId) + 1) % tabIds.length]
    expect(expectedId).toBeTruthy()
    await main.focus()
    await page.keyboard.press('ArrowRight')
    const focused = await page.evaluate(() => {
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || !active.hasAttribute('data-tab-main')) return null
      const card = active.closest('[data-active-tab]')
      const actions = card?.querySelector('[data-tab-actions]')
      const meta = active.children[1]
      const space = meta?.children[0]
      const time = meta?.children[2]
      if (!(card instanceof HTMLElement) || !(actions instanceof HTMLElement)
        || !(space instanceof HTMLElement) || !(time instanceof HTMLElement)) return null
      const actionsRect = actions.getBoundingClientRect()
      const spaceRect = space.getBoundingClientRect()
      return {
        focusedSessionId: card.getAttribute('data-session-id'),
        focusWithin: card.matches(':focus-within'),
        visibility: getComputedStyle(actions).visibility,
        spaceRight: spaceRect.right,
        actionsLeft: actionsRect.left,
        spaceWidth: spaceRect.width,
        timeDisplay: getComputedStyle(time).display,
      }
    })
    expect(focused).not.toBeNull()
    expect(focused?.focusedSessionId).toBe(expectedId)
    expect(focused?.focusWithin).toBe(true)
    expect(focused?.visibility).toBe('visible')
    expect(focused?.timeDisplay).toBe('none')
    expect(focused?.spaceWidth).toBeGreaterThanOrEqual(130)
    expect(focused?.spaceRight ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(focused?.actionsLeft ?? 0)

    const blankCards = page.locator('[data-active-tab]:not(:has([data-tab-actions]))')
    await expect.poll(() => blankCards.count(), { timeout: 10_000 }).toBe(1)
    expect(await blankCards.locator('[data-tab-main]').innerText()).toContain('New Session')
    await blankCards.first().hover()
    const blankHover = await blankCards.first().evaluate((card) => {
      const main = card.querySelector('[data-tab-main]')
      const meta = main?.children[1]
      const time = meta?.children[2]
      if (!(time instanceof HTMLElement)) return null
      return { timeDisplay: getComputedStyle(time).display }
    })
    expect(blankHover?.timeDisplay).not.toBe('none')
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('pages and wheels the tab strip, selects a hidden tab from the menu, and starts a blank session from plus', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-overflow'))
    await resetPanels()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    try {
      const scroller = tabsScroll()
      const geometry = await scroller.evaluate(element => ({
        scrollLeft: element.scrollLeft,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }))
      expect(geometry.scrollWidth).toBeGreaterThan(geometry.clientWidth)
      const stripBox = await strip().boundingBox()
      const menuBox = await allTabsButton().boundingBox()
      const plusBox = await newSessionButton().boundingBox()
      expect((menuBox?.x ?? Number.POSITIVE_INFINITY) + (menuBox?.width ?? 0))
        .toBeLessThanOrEqual((stripBox?.x ?? 0) + (stripBox?.width ?? 0) + 1)
      expect((plusBox?.x ?? Number.POSITIVE_INFINITY) + (plusBox?.width ?? 0))
        .toBeLessThanOrEqual((stripBox?.x ?? 0) + (stripBox?.width ?? 0) + 1)

      await scroller.evaluate((element) => { element.scrollLeft = 0 })
      await expect.poll(() => scroller.evaluate(element => element.scrollLeft), { timeout: 10_000 }).toBe(0)
      await scrollRightButton().click()
      await expect.poll(() => scroller.evaluate(element => element.scrollLeft), { timeout: 10_000 }).toBeGreaterThan(0)
      const afterRight = await scroller.evaluate(element => element.scrollLeft)
      await scrollLeftButton().click()
      await expect.poll(() => scroller.evaluate(element => element.scrollLeft), { timeout: 10_000 })
        .toBeLessThan(afterRight)

      const box = await scroller.boundingBox()
      const chatScrollTop = await page.locator('[data-conversation-scroll]').first().evaluate(element => element.scrollTop)
      await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
      const beforeWheel = await scroller.evaluate(element => element.scrollLeft)
      await page.mouse.wheel(0, 240)
      await expect.poll(() => scroller.evaluate(element => element.scrollLeft), { timeout: 10_000 })
        .not.toBe(beforeWheel)
      expect(await page.locator('[data-conversation-scroll]').first().evaluate(element => element.scrollTop))
        .toBe(chatScrollTop)

      const firstId = await cards().first().getAttribute('data-session-id')
      expect(firstId).not.toBeNull()
      await scroller.evaluate((element) => { element.scrollLeft = element.scrollWidth })
      await expect.poll(() => scroller.evaluate(element => element.scrollLeft), { timeout: 10_000 })
        .toBeGreaterThan(0)
      const firstVisible = await page.locator(`[data-active-tab][data-session-id="${firstId}"]`).evaluate((card) => {
        const scrollerElement = card.closest('[data-active-tabs]')
        if (!(scrollerElement instanceof HTMLElement)) return false
        const cardRect = card.getBoundingClientRect()
        const scrollerRect = scrollerElement.getBoundingClientRect()
        return cardRect.left >= scrollerRect.left - 1 && cardRect.right <= scrollerRect.right + 1
      })
      expect(firstVisible).toBe(false)

      await allTabsButton().click()
      const menu = page.locator('[role="menu"]')
      await menu.waitFor({ timeout: 10_000 })
      const firstItem = menu.getByRole('menuitem').first()
      await firstItem.click()
      await expect.poll(() => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id'), { timeout: 10_000 })
        .toBe(firstId)
      await expect.poll(async () => await page.locator(`[data-active-tab][data-session-id="${firstId}"]`).evaluate((card) => {
        const scrollerElement = card.closest('[data-active-tabs]')
        if (!(scrollerElement instanceof HTMLElement)) return false
        const cardRect = card.getBoundingClientRect()
        const scrollerRect = scrollerElement.getBoundingClientRect()
        return cardRect.left >= scrollerRect.left - 1 && cardRect.right <= scrollerRect.right + 1
      }), { timeout: 10_000 }).toBe(true)

      const seededTarget = page.locator(`[data-active-tab][data-session-id="${SEEDED[0]}"]`)
      await seededTarget.locator('[data-tab-main]').click()
      await expect.poll(() => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id'), { timeout: 10_000 })
        .toBe(SEEDED[0])
      expect(await seededTarget.getAttribute('data-space-id')).toBe(workspaceId)
      await newSessionButton().click()
      await expect.poll(async () => await page.locator('[data-active-tab][data-selected]').evaluate(card => ({
        title: card.querySelector('[data-tab-main]')?.textContent ?? '',
        space: card.getAttribute('data-space-id'),
      })), { timeout: 15_000 }).toMatchObject({ space: workspaceId })
      await expect.poll(async () => await page.locator('[data-active-tab][data-selected]')
        .evaluate(card => card.querySelector('[data-tab-main]')?.textContent ?? ''), { timeout: 15_000 })
        .toContain('New Session')
    } finally {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
    }
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)

  // spec: docs/plans/session-tabs-management.md (Г2)
  it('archives a background tab without changing the main session and confirms deletion before removing its tab', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-archive-delete'))
    await resetPanels()
    const mainBefore = await page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id')
    expect(mainBefore).not.toBeNull()

    const archived = page.locator(`[data-active-tab][data-session-id="${SEEDED[0]}"]`)
    await archived.hover()
    await archived.getByRole('button', { name: 'Archive', exact: true }).click()
    await expect.poll(() => archived.count(), { timeout: 15_000 }).toBe(0)
    expect(await page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id')).toBe(mainBefore)

    const doomedId = SEEDED[1]
    const doomed = page.locator(`[data-active-tab][data-session-id="${doomedId}"]`)
    await doomed.hover()
    await doomed.getByRole('button', { name: 'Delete session', exact: true }).click()
    const dialog = page.locator('[role="dialog"]')
    await dialog.waitFor({ timeout: 10_000 })
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect.poll(() => dialog.count(), { timeout: 10_000 }).toBe(0)
    await expect.poll(() => doomed.count(), { timeout: 10_000 }).toBe(1)
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await sessionPanel().waitFor({ timeout: 15_000 })
    await expect.poll(() => sessionPanel().locator(`[data-row-key="session:${doomedId}"]`).count(), { timeout: 10_000 })
      .toBe(1)
    await closeSessionPanel()

    await doomed.hover()
    await doomed.getByRole('button', { name: 'Delete session', exact: true }).click()
    await dialog.waitFor({ timeout: 10_000 })
    await dialog.getByRole('button', { name: 'Delete session', exact: true }).click()
    await expect.poll(() => doomed.count(), { timeout: 15_000 }).toBe(0)
    await expect.poll(() => dialog.count(), { timeout: 10_000 }).toBe(0)
    expect(await page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id')).toBe(mainBefore)
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('accepts real clicks on the fixed strip controls while the right panel is open', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-controls-right-panel'))
    await resetPanels()
    await ensureRightPanelMode('push')
    await allTabsButton().click()
    await page.locator('[role="menu"]').waitFor({ timeout: 10_000 })
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator('[role="menu"]').count(), { timeout: 10_000 }).toBe(0)
    await ensureRightPanelMode('fullscreen')
    await allTabsButton().click()
    await page.locator('[role="menu"]').waitFor({ timeout: 10_000 })
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator('[role="menu"]').count(), { timeout: 10_000 }).toBe(0)
    await newSessionButton().click()
    await expect.poll(async () => await page.locator('[data-active-tab][data-selected]').evaluate(card => ({
      title: card.querySelector('[data-tab-main]')?.textContent ?? '',
      space: card.getAttribute('data-space-id'),
    })), { timeout: 15_000 }).toMatchObject({ space: workspaceId })
    await expect.poll(async () => await page.locator('[data-active-tab][data-selected]')
      .evaluate(card => card.querySelector('[data-tab-main]')?.textContent ?? ''), { timeout: 15_000 })
      .toContain('New Session')
    await closeRightPanel()
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)

  // spec: docs/plans/session-tabs-management.md (Г5)
  it('switches and closes open tabs from the composer and shows the live tab shortcut in the all-tabs menu', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-shortcuts'))
    await resetPanels()
    const before = await cards().evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')))
    for (const id of before.filter((value): value is string => value !== null).slice(5)) {
      await page.locator(`[data-active-tab][data-session-id="${id}"] [data-tab-close]`).click()
      await expect.poll(() => page.locator(`[data-active-tab][data-session-id="${id}"]`).count(), { timeout: 10_000 }).toBe(0)
    }
    await expect.poll(() => cards().count(), { timeout: 10_000 }).toBe(5)
    const tabs = (await cards().evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id'))))
      .filter((value): value is string => value !== null)
    expect(tabs).toHaveLength(5)
    const selectedId = () => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id')
    const focusComposer = async (): Promise<void> => {
      const composer = page.locator('[data-composer-input][contenteditable="true"]').last()
      await composer.waitFor({ timeout: 15_000 })
      await composer.click()
      await expect.poll(() => composer.evaluate(element => element === document.activeElement), { timeout: 10_000 }).toBe(true)
    }

    await page.locator(`[data-active-tab][data-session-id="${tabs[0]}"] [data-tab-main]`).click()
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(tabs[0])
    await focusComposer()
    await page.keyboard.press('Control+Alt+2')
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(tabs[1])

    await page.locator(`[data-active-tab][data-session-id="${tabs[4]}"] [data-tab-main]`).click()
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(tabs[4])
    await focusComposer()
    await page.keyboard.press('Control+Alt+BracketRight')
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(tabs[0])
    await focusComposer()
    await page.keyboard.press('Control+Alt+BracketLeft')
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(tabs[4])

    const closed = tabs[4]!
    await focusComposer()
    await page.keyboard.press('Control+Alt+Shift+KeyW')
    await expect.poll(() => page.locator(`[data-active-tab][data-session-id="${closed}"]`).count(), { timeout: 10_000 }).toBe(0)
    await expect.poll(() => cards().count(), { timeout: 10_000 }).toBe(4)
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(tabs[3])
    const closedId = brandString<SessionId>(closed)
    expect(scaffold.ctx.sessions.list().some(session => session.id === closedId)).toBe(true)
    expect(scaffold.ctx.workspaceRegistry.archivedSessionIds.includes(closedId)).toBe(false)

    await page.keyboard.press('Control+Slash')
    const reference = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })
    await reference.waitFor({ timeout: 10_000 })
    const catalogRow = reference.getByRole('listitem').filter({ hasText: 'Go to tab 1' })
    await expect.poll(() => catalogRow.locator('kbd').count(), { timeout: 10_000 }).toBeGreaterThan(0)
    const catalogKeys = (await catalogRow.locator('kbd').allTextContents()).join('')
    await page.keyboard.press('Escape')
    await reference.waitFor({ state: 'hidden', timeout: 10_000 })
    await allTabsButton().click()
    const menu = page.locator('[role="menu"]')
    await menu.waitFor({ timeout: 10_000 })
    const firstItem = menu.getByRole('menuitem').first()
    const menuKeys = (await firstItem.locator('kbd').allTextContents()).join('')
    expect(menuKeys).not.toBe('')
    expect(menuKeys).toBe(catalogKeys)
    expect(await firstItem.getAttribute('aria-keyshortcuts')).not.toBeNull()
    await page.keyboard.press('Escape')
    expect(tripwire.pageErrors).toEqual([])
  }, 180_000)

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('opens sessions in the background from middle and Control clicks without switching the main session', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-background-open'))
    await resetPanels()
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await sessionPanel().waitFor({ timeout: 15_000 })
    try {
      const rowIds = await sessionPanel().locator('[data-row-key^="session:"]').evaluateAll(elements =>
        elements.map(element => (element.getAttribute('data-row-key') ?? '').replace('session:', '')))
      const seededIds = rowIds.filter(id => SEEDED.some(seeded => String(seeded) === id))
      expect(seededIds.length).toBeGreaterThanOrEqual(3)
      const selectedId = () => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id')
      const mainId = await selectedId()
      expect(mainId).not.toBeNull()
      expect(seededIds).toContain(mainId)
      const [middleId, ctrlId] = seededIds.filter(id => id !== mainId).slice(0, 2) as [string, string]
      expect(middleId).not.toBeUndefined()
      expect(ctrlId).not.toBeUndefined()
      await closeSessionPanel()
      for (const id of [middleId, ctrlId]) {
        const tab = page.locator(`[data-active-tab][data-session-id="${id}"]`)
        if (await tab.count() === 0) continue
        await tab.locator('[data-tab-close]').click()
        await expect.poll(() => tab.count(), { timeout: 10_000 }).toBe(0)
      }
      await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
      await sessionPanel().waitFor({ timeout: 15_000 })
      const openBefore = (await cards().evaluateAll(elements =>
        elements.map(element => element.getAttribute('data-session-id'))))
        .filter((value): value is string => value !== null)
      expect(openBefore).toContain(mainId)
      expect(openBefore).not.toContain(middleId)
      expect(openBefore).not.toContain(ctrlId)
      expect(await selectedId()).toBe(mainId)

      await sessionPanel().locator(`[data-row-key="session:${middleId}"]`).click({ button: 'middle' })
      await expect.poll(() => cards().count(), { timeout: 10_000 }).toBe(openBefore.length + 1)
      expect(await selectedId()).toBe(mainId)

      await sessionPanel().locator(`[data-row-key="session:${ctrlId}"]`).click({ modifiers: ['Control'] })
      await expect.poll(() => cards().count(), { timeout: 10_000 }).toBe(openBefore.length + 2)
      expect(await selectedId()).toBe(mainId)
      const openAfter = (await cards().evaluateAll(elements =>
        elements.map(element => element.getAttribute('data-session-id'))))
        .filter((value): value is string => value !== null)
      expect(openAfter).toEqual([...openBefore, middleId, ctrlId])
      expect(openAfter.filter(id => id === middleId)).toHaveLength(1)
      expect(openAfter.filter(id => id === ctrlId)).toHaveLength(1)
      const stored = await page.evaluate(() => localStorage.getItem('dsh.sessionTabs.v1'))
      expect(JSON.parse(stored ?? '[]')).toEqual(openAfter)
    } finally {
      await closeSessionPanel()
    }
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('reorders a background tab by pointer drag and restores the manual order after reload', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-session-tabs-reorder'))
    await resetPanels()
    const count = await cards().count()
    if (count < 5) {
      await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
      await sessionPanel().waitFor({ timeout: 15_000 })
      try {
        const openSet = new Set((await cards().evaluateAll(elements =>
          elements.map(element => element.getAttribute('data-session-id'))))
          .filter((value): value is string => value !== null))
        const rowIds = await sessionPanel().locator('[data-row-key^="session:"]').evaluateAll(elements =>
          elements.map(element => (element.getAttribute('data-row-key') ?? '').replace('session:', '')))
        for (const id of rowIds.filter(value => !openSet.has(value)).slice(0, 5 - count)) {
          await sessionPanel().locator(`[data-row-key="session:${id}"]`).click()
          await expect.poll(() => cards().count(), { timeout: 10_000 }).toBe(openSet.size + 1)
          openSet.add(id)
        }
      } finally {
        await closeSessionPanel()
      }
    }
    await expect.poll(() => cards().count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(5)
    const scroller = tabsScroll()
    await scroller.evaluate((element) => { element.scrollLeft = 0 })
    await expect.poll(() => scroller.evaluate(element => element.scrollLeft), { timeout: 10_000 }).toBe(0)
    const before = (await cards().evaluateAll(elements =>
      elements.map(element => element.getAttribute('data-session-id'))))
      .filter((value): value is string => value !== null)
    const activeTarget = before[2]!
    const selectedId = () => page.locator('[data-active-tab][data-selected]').getAttribute('data-session-id')
    await page.locator(`[data-active-tab][data-session-id="${activeTarget}"] [data-tab-main]`).click()
    await expect.poll(selectedId, { timeout: 10_000 }).toBe(activeTarget)
    const sourceId = before[0]!
    expect(sourceId).not.toBe(activeTarget)
    const expected = [...before.slice(1, 4), sourceId, ...before.slice(4)]
    const sourceBox = await page.locator(`[data-active-tab][data-session-id="${sourceId}"] [data-tab-main]`).boundingBox()
    const targetBox = await page.locator(`[data-active-tab][data-session-id="${before[3]}"] [data-tab-main]`).boundingBox()
    expect(sourceBox).not.toBeNull()
    expect(targetBox).not.toBeNull()
    const startX = sourceBox!.x + sourceBox!.width / 2
    const startY = sourceBox!.y + sourceBox!.height / 2
    const endX = targetBox!.x + targetBox!.width / 2
    const initialOrder = await cards().evaluateAll(elements =>
      elements.map(element => element.getAttribute('data-session-id')))
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    for (const fraction of [0.2, 0.5, 0.8, 1]) {
      await page.mouse.move(startX + (endX - startX) * fraction, startY)
    }
    expect(await cards().evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id'))))
      .toEqual(initialOrder)
    const neighborTransform = await page.locator(`[data-active-tab][data-session-id="${before[1]}"]`)
      .evaluate(element => element.style.transform)
    expect(neighborTransform).toBe('translateX(-225px)')
    expect(await page.locator(`[data-active-tab][data-session-id="${sourceId}"]`)
      .evaluate(element => element.style.transform)).not.toBe('')
    expect(await selectedId()).toBe(activeTarget)
    await page.mouse.up()
    await expect.poll(async () => (await cards().evaluateAll(elements =>
      elements.map(element => element.getAttribute('data-session-id'))))
      .filter((value): value is string => value !== null), { timeout: 10_000 }).toEqual(expected)
    expect(await selectedId()).toBe(activeTarget)
    const stored = await page.evaluate(() => localStorage.getItem('dsh.sessionTabs.v1'))
    expect(JSON.parse(stored ?? '[]')).toEqual(expected)

    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[data-active-strip]', { timeout: 30_000 })
    await page.locator('[data-active-tab]').first().waitFor({ timeout: 30_000 })
    await expect.poll(async () => (await cards().evaluateAll(elements =>
      elements.map(element => element.getAttribute('data-session-id'))))
      .filter((value): value is string => value !== null), { timeout: 30_000 }).toEqual(expected)
    const storedAfterReload = await page.evaluate(() => localStorage.getItem('dsh.sessionTabs.v1'))
    expect(JSON.parse(storedAfterReload ?? '[]')).toEqual(expected)
    expect(tripwire.pageErrors).toEqual([])
  }, 180_000)
})
