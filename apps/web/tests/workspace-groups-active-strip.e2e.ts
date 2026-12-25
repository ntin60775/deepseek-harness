// Web e2e scenario: the open-session tab strip above the main area stays 60px
// with fixed 220px cards across chat, plugin, and task pages and the empty
// state, keeps tabs after activity ends, switches Sessions without opening the
// session panel, and closes tabs. The session panel opens without selecting a
// Session, and rows, search, and New Session open or activate tabs. Zero model
// calls: seeded Sessions receive Host status events.
// spec: docs/plans/session-tabs.md (Г2, Г3)
// spec: docs/plans/session-tabs-management.md (Г1, Г6)
// invariant: the open-session tab strip is always visible at 60px above the
// main area on conversation, plugin, and task pages, tabs live until explicitly
// closed, tab selection opens the Session without opening the left session
// panel, and opening the panel leaves the main Session, active tab, and open
// tab list unchanged.
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Locator, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, seedSession, watchConsole, type WebScaffold } from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const SEED = fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url))
const FIRST = brandString<SessionId>('workspace-groups-strip-first')
const SECOND = brandString<SessionId>('workspace-groups-strip-second')
const THIRD = brandString<SessionId>('workspace-groups-strip-third')

describe('web e2e: open-session tab strip across main pages', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let workspaceId: string
  let startupWorkspaceId: string

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    const fixture = await readFile(SEED, 'utf8')
    const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd, 'Panel sessions')
    workspaceId = String(workspace.id)
    for (const id of [FIRST, SECOND, THIRD]) {
      await seedSession(scaffold, fixture, id, undefined, { createdAt: Date.now() - 3_600_000 })
      await workspace.attachSession(id)
    }
    await scaffold.ctx.sessionController.rename({ sessionId: THIRD, title: 'Panel search target' })
    // Startup selects the newest Workspace and creates its blank Session there,
    // so the seeded panel Workspace has no active tab.
    const startupDirectory = join(scaffold.workspaceCwd, 'startup-workspace')
    await mkdir(startupDirectory, { recursive: true })
    const startup = await scaffold.ctx.workspaceRegistry.create(startupDirectory)
    startupWorkspaceId = String(startup.id)
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    await page.locator('[data-active-strip]').waitFor({ timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('opens the panel without selecting a session and keeps the strip, row, search, and New Session tab behavior', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-active-strip'))
    const strip: Locator = page.locator('[data-active-strip]')
    const tabs: Locator = page.locator('[data-active-tab]')
    const panel = page.locator('[data-workspace-session-panel]')
    const sidebarSearch = page.locator('[data-slot="sidebar.workspaces"]')
      .getByPlaceholder('Search session names', { exact: true })
    const emptyLabel = page.getByText('No open sessions', { exact: true })
    const stripHeight = async (): Promise<number | undefined> => (await strip.boundingBox())?.height
    const tabIds = async (): Promise<(string | null)[]> =>
      tabs.evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')))
    const activeTab = (): Locator => page.locator('[data-active-tab][data-selected]')
    const mainSession = async (): Promise<string | null> =>
      page.locator('[data-conversation-session]').first().getAttribute('data-conversation-session')

    // Strip is mounted at 60px immediately, including while the catalog loads or no tab is open.
    expect(await strip.isVisible()).toBe(true)
    expect(await stripHeight()).toBe(60)
    await activeTab().waitFor({ timeout: 30_000 })
    const initialTabs = await tabIds()
    const initialActive = await activeTab().getAttribute('data-session-id')
    expect(await activeTab().getAttribute('data-space-id')).toBe(startupWorkspaceId)
    expect(await mainSession()).toBe(initialActive)

    // Opening the panel of a space without the active tab shows rows only:
    // the main Session, active tab, and open tab list do not change.
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await panel.waitFor({ timeout: 15_000 })
    expect(await panel.locator('[role="treeitem"]').count()).toBe(3)
    expect(await activeTab().getAttribute('data-session-id')).toBe(initialActive)
    expect(await tabIds()).toEqual(initialTabs)
    expect(await mainSession()).toBe(initialActive)
    expect(await panel.locator('[role="treeitem"][aria-selected="true"]').count()).toBe(0)

    // A row click opens its Session tab, and reopening it activates the tab without adding another.
    await panel.locator(`[data-row-key="session:${FIRST}"]`).click()
    await page.locator(`[data-conversation-session="${FIRST}"]`).waitFor({ timeout: 15_000 })
    await expect.poll(() => activeTab().getAttribute('data-session-id'), { timeout: 10_000 }).toBe(FIRST)
    expect(await tabIds()).toEqual([...initialTabs, FIRST])
    await expect.poll(
      () => panel.locator(`[data-row-key="session:${FIRST}"]`).getAttribute('aria-selected'),
      { timeout: 10_000 },
    ).toBe('true')

    await panel.locator(`[data-row-key="session:${SECOND}"]`).click()
    await page.locator(`[data-conversation-session="${SECOND}"]`).waitFor({ timeout: 15_000 })
    await expect.poll(() => activeTab().getAttribute('data-session-id'), { timeout: 10_000 }).toBe(SECOND)
    expect(await tabIds()).toEqual([...initialTabs, FIRST, SECOND])
    await panel.locator(`[data-row-key="session:${FIRST}"]`).click()
    await page.locator(`[data-conversation-session="${FIRST}"]`).waitFor({ timeout: 15_000 })
    await expect.poll(() => activeTab().getAttribute('data-session-id'), { timeout: 10_000 }).toBe(FIRST)
    expect(await tabIds()).toEqual([...initialTabs, FIRST, SECOND])

    // A search result opens its Session and tab through the shared open path.
    await panel.getByRole('button', { name: 'Close panel', exact: true }).click()
    await expect.poll(() => panel.count(), { timeout: 10_000 }).toBe(0)
    await sidebarSearch.fill('Panel search target')
    const result = page.locator(`[data-groups-scroll] [data-session-id="${THIRD}"]`)
    await result.waitFor({ timeout: 15_000 })
    await result.click()
    await page.locator(`[data-conversation-session="${THIRD}"]`).waitFor({ timeout: 15_000 })
    await panel.waitFor({ timeout: 15_000 })
    await expect.poll(() => activeTab().getAttribute('data-session-id'), { timeout: 10_000 }).toBe(THIRD)
    expect(await tabIds()).toEqual([...initialTabs, FIRST, SECOND, THIRD])

    // New Session keeps its existing flow: the created blank appears in the main
    // area and gains its tab by the ordinary rule.
    const beforeNewSession = await tabIds()
    await panel.getByRole('button', { name: 'New session in Panel sessions', exact: true }).click()
    await expect.poll(async () => (await tabIds()).length, { timeout: 15_000 }).toBe(beforeNewSession.length + 1)
    const newTabs = await tabIds()
    expect(newTabs.slice(0, beforeNewSession.length)).toEqual(beforeNewSession)
    const newSessionId = newTabs[newTabs.length - 1]
    expect(newSessionId).not.toBeUndefined()
    await expect.poll(() => activeTab().getAttribute('data-session-id'), { timeout: 10_000 }).toBe(newSessionId)
    await page.locator(`[data-conversation-session="${String(newSessionId)}"]`).waitFor({ timeout: 15_000 })

    // Close the panel so tab close buttons on the left of the strip are not
    // covered by the panel header, then close tabs besides FIRST and SECOND
    // opened by startup, search, and New Session.
    await panel.getByRole('button', { name: 'Close panel', exact: true }).click()
    await expect.poll(() => panel.count(), { timeout: 10_000 }).toBe(0)
    const extraIds = (await tabIds()).filter(id => id !== FIRST && id !== SECOND)
    for (const id of extraIds) {
      await page.locator(`[data-active-tab][data-session-id="${id}"] [data-tab-close]`).click()
      await expect.poll(() => page.locator(`[data-active-tab][data-session-id="${id}"]`).count(), { timeout: 10_000 }).toBe(0)
    }

    await expect.poll(() => tabs.count(), { timeout: 10_000 }).toBe(2)
    const insertionOrder = await tabs.evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')))
    expect([...insertionOrder].sort()).toEqual([FIRST, SECOND].sort())
    expect(await stripHeight()).toBe(60)
    const cardBox = await page.locator(`[data-active-tab][data-session-id="${SECOND}"]`).boundingBox()
    expect(Math.round(cardBox?.width ?? 0)).toBe(220)
    expect(Math.round(cardBox?.height ?? 0)).toBe(55)
    const dotBox = await page.locator(`[data-active-tab][data-session-id="${SECOND}"] [data-status]`).boundingBox()
    expect(Math.round(dotBox?.width ?? 0)).toBe(10)
    expect(Math.round(dotBox?.height ?? 0)).toBe(10)
    const stripPadding = await strip.evaluate((element) => {
      const style = getComputedStyle(element)
      return { top: style.paddingTop, bottom: style.paddingBottom }
    })
    expect(stripPadding).toEqual({ top: '2px', bottom: '2px' })

    // A long title must not stretch a fixed 220px card at narrow width: the
    // title truncates inside the card and never overlaps its close button.
    const originalViewport = page.viewportSize()
    await scaffold.ctx.sessionController.rename({
      sessionId: FIRST,
      title: 'A very long session title that must stay inside the fixed card width without overlapping the close button',
    })
    await expect.poll(async () =>
      (await page.locator(`[data-active-tab][data-session-id="${FIRST}"] [data-tab-main]`).getAttribute('title'))
        ?.startsWith('A very long session title'),
    { timeout: 10_000 }).toBe(true)
    await page.setViewportSize({ width: 640, height: 1000 })
    await expect.poll(async () =>
      Math.round((await page.locator(`[data-active-tab][data-session-id="${FIRST}"]`).boundingBox())?.width ?? 0),
    { timeout: 10_000 }).toBe(220)
    const longTitle = page.locator(
      `[data-active-tab][data-session-id="${FIRST}"] [data-tab-main] > span:first-child > span:not([data-status])`,
    )
    expect(await longTitle.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
    const longTitleRight = await longTitle.evaluate(element => element.getBoundingClientRect().right)
    const longCloseLeft = await page.locator(`[data-active-tab][data-session-id="${FIRST}"] [data-tab-close]`)
      .evaluate(element => element.getBoundingClientRect().left)
    expect(longTitleRight).toBeLessThanOrEqual(longCloseLeft)
    // In the narrow drawer the frame mounts its leading opener over the
    // header; the strip must reserve the same clearance so the first card
    // starts strictly after the opener instead of sliding beneath it.
    const opener = page.locator('[data-sidebar-opener]')
    await expect.poll(() => page.locator('[data-sidebar-drawer]').count(), { timeout: 10_000 }).toBe(1)
    await expect.poll(() => opener.count(), { timeout: 10_000 }).toBe(1)
    const firstCard = page.locator('[data-active-tab]').first()
    await expect.poll(async () => {
      const card = await firstCard.boundingBox()
      const button = await opener.boundingBox()
      if (card === null || button === null) return Number.NEGATIVE_INFINITY
      return card.x - (button.x + button.width)
    }, { timeout: 10_000 }).toBeGreaterThan(0)
    expect(await stripHeight()).toBe(60)
    await page.setViewportSize(originalViewport ?? { width: 1680, height: 1000 })

    // Tabs appear for running Sessions and stay after activity ends, in the same order.
    scaffold.ctx.emit('api-session/status', FIRST, true)
    scaffold.ctx.emit('api-session/status', SECOND, true)
    await expect.poll(async () =>
      page.locator(`[data-active-tab][data-session-id="${FIRST}"] [data-status="running"]`).count(),
    { timeout: 10_000 }).toBe(1)
    expect(await tabs.count()).toBe(2)

    scaffold.ctx.emit('api-session/status', FIRST, false)
    scaffold.ctx.emit('api-session/status', SECOND, false)
    await expect.poll(async () =>
      page.locator(`[data-active-tab][data-session-id="${FIRST}"] [data-status="idle"]`).count(),
    { timeout: 10_000 }).toBe(1)
    expect(await tabs.count()).toBe(2)
    expect(await tabs.evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id'))))
      .toEqual(insertionOrder)

    // Plugins and Automation tasks pages keep the strip at 60px with both open tabs.
    await page.getByRole('navigation', { name: 'Global panels' })
      .getByRole('button', { name: 'Plugins', exact: true }).click()
    await page.getByRole('heading', { name: 'Plugins', level: 1, exact: true }).waitFor({ timeout: 15_000 })
    expect(await strip.isVisible()).toBe(true)
    expect(await stripHeight()).toBe(60)
    expect(await tabs.count()).toBe(2)

    await page.getByRole('button', { name: 'Automation tasks', exact: true }).click()
    await page.getByTestId('task-manager-page').waitFor({ timeout: 15_000 })
    expect(await strip.isVisible()).toBe(true)
    expect(await stripHeight()).toBe(60)
    expect(await tabs.count()).toBe(2)

    // Clicking a tab switches Session and returns to Conversation without opening the left panel.
    const target = SECOND
    const other = FIRST
    await page.locator(`[data-active-tab][data-session-id="${target}"] [role="tab"]`).click()
    await page.locator(`[data-conversation-session="${target}"]`).waitFor({ timeout: 15_000 })
    await expect.poll(() =>
      page.locator(`[data-active-tab][data-session-id="${target}"] [role="tab"]`).getAttribute('aria-selected'),
    { timeout: 10_000 }).toBe('true')
    expect(await page.locator('[data-workspace-session-panel]').count()).toBe(0)
    expect(await strip.isVisible()).toBe(true)
    expect(await stripHeight()).toBe(60)

    // Closing a non-active tab removes only it; closing the active last tab returns to the empty 60px strip.
    await page.locator(`[data-active-tab][data-session-id="${other}"] [data-tab-close]`).click()
    await expect.poll(() => tabs.count(), { timeout: 10_000 }).toBe(1)
    expect(await page.locator(`[data-active-tab][data-session-id="${target}"]`).count()).toBe(1)

    await page.locator(`[data-active-tab][data-session-id="${target}"] [data-tab-close]`).click()
    await expect.poll(() => tabs.count(), { timeout: 10_000 }).toBe(0)
    expect(await strip.isVisible()).toBe(true)
    expect(await stripHeight()).toBe(60)
    await expect.poll(() => emptyLabel.isVisible(), { timeout: 10_000 }).toBe(true)

    // Closing tabs neither deletes nor archives the Sessions: their panel rows are still available.
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    await panel.waitFor({ timeout: 15_000 })
    expect(await panel.locator(`[data-row-key="session:${FIRST}"]`).count()).toBe(1)
    expect(await panel.locator(`[data-row-key="session:${SECOND}"]`).count()).toBe(1)
    expect(tripwire.pageErrors).toEqual([])
  }, 90_000)
})
