// Web e2e scenario: the open-session tab strip above the main area stays 60px
// across chat, plugin, and task pages and the empty state, keeps tabs after
// activity ends, switches Sessions without opening the session panel, and
// closes tabs. Zero model calls: seeded Sessions receive Host status events.
// spec: docs/plans/session-tabs.md (Г3)
// invariant: the open-session tab strip is always visible at 60px above the
// main area on conversation, plugin, and task pages, and tab selection opens
// the Session without opening the left session panel.
import { readFile } from 'node:fs/promises'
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

async function closeAllTabs(tabs: Locator, closeButtons: Locator): Promise<void> {
  for (let guard = 0; guard < 20 && (await tabs.count()) > 0; guard += 1) {
    const before = await tabs.count()
    await closeButtons.first().click()
    await expect.poll(() => tabs.count(), { timeout: 10_000 }).toBeLessThan(before)
  }
}

describe('web e2e: open-session tab strip across main pages', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let workspaceId: string

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    const fixture = await readFile(SEED, 'utf8')
    const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
    workspaceId = String(workspace.id)
    for (const id of [FIRST, SECOND]) {
      await seedSession(scaffold, fixture, id)
      await workspace.attachSession(id)
    }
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

  it('keeps open tabs without activity at 60px on chat, plugin, and task pages, switches and closes tabs, and labels empty strip', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-active-strip'))
    const strip: Locator = page.locator('[data-active-strip]')
    const tabs: Locator = page.locator('[data-active-tab]')
    const closeButtons: Locator = page.locator('[data-tab-close]')
    const emptyLabel = page.getByText('No open sessions', { exact: true })
    const stripHeight = async (): Promise<number | undefined> => (await strip.boundingBox())?.height

    // Startup blank or restored selection may open tabs; close them to reach the ready empty strip.
    await expect.poll(async () => (await tabs.count()) > 0 || (await emptyLabel.isVisible()), { timeout: 20_000 }).toBe(true)
    await closeAllTabs(tabs, closeButtons)
    expect(await tabs.count()).toBe(0)
    expect(await strip.isVisible()).toBe(true)
    expect(await stripHeight()).toBe(60)
    expect(await emptyLabel.isVisible()).toBe(true)

    // Open both seeded sessions through session panel rows, then close the panel.
    await page.locator(`[data-groups-scroll] [data-space-id="${workspaceId}"]`).first().click()
    const panel = page.locator('[data-workspace-session-panel]')
    await panel.waitFor({ timeout: 15_000 })
    // Close tabs created by the startup or space-card auto-selection to isolate the open order below.
    await closeAllTabs(tabs, closeButtons)
    await panel.locator(`[data-row-key="session:${FIRST}"]`).click()
    await page.locator(`[data-conversation-session="${FIRST}"]`).waitFor({ timeout: 15_000 })
    await panel.locator(`[data-row-key="session:${SECOND}"]`).click()
    await page.locator(`[data-conversation-session="${SECOND}"]`).waitFor({ timeout: 15_000 })
    await panel.getByRole('button', { name: 'Close panel', exact: true }).click()
    await expect.poll(() => panel.count(), { timeout: 10_000 }).toBe(0)

    expect(await tabs.count()).toBe(2)
    const insertionOrder = await tabs.evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')))
    expect([...insertionOrder].sort()).toEqual([FIRST, SECOND].sort())
    expect(await stripHeight()).toBe(60)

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
