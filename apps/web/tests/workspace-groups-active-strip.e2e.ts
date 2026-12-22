// Web e2e scenario: the active-session strip above the main area survives chat,
// plugin, and task pages, shows even with no active Session, and switches the
// displayed Session without opening the left session panel. Zero model calls:
// seeded Sessions receive Host status events directly.
// spec: docs/plans/workspace-groups.md (Г6)
// invariant: the active-session strip stays visible above the main area on
// conversation, plugin, and task pages, and tab selection does not open the
// left session panel.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, seedSession, watchConsole, type WebScaffold } from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const SEED = fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url))
const FIRST = brandString<SessionId>('workspace-groups-strip-first')
const SECOND = brandString<SessionId>('workspace-groups-strip-second')

describe('web e2e: active-session strip across main pages', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    const fixture = await readFile(SEED, 'utf8')
    const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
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

  it('stays visible with no active Sessions, on plugin and task pages, and switches Session from a tab', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-active-strip'))
    const strip = page.locator('[data-active-strip]')
    const tabs = page.locator('[data-active-tab]')
    // The empty strip is intentionally minimal but still present.
    await expect.poll(() => tabs.count(), { timeout: 10_000 }).toBe(0)
    expect(await strip.isVisible()).toBe(true)
    await page.locator('[data-conversation-session]').waitFor({ timeout: 15_000 })
    const aboveConversation = await page.evaluate(() => {
      const stripElement = document.querySelector<HTMLElement>('[data-active-strip]')
      const conversation = document.querySelector<HTMLElement>('[data-conversation-session]')
      if (stripElement === null || conversation === null) return null
      return {
        stripHeight: stripElement.getBoundingClientRect().height,
        above: stripElement.getBoundingClientRect().bottom <= conversation.getBoundingClientRect().top + 1,
      }
    })
    expect(aboveConversation?.above).toBe(true)
    expect(aboveConversation?.stripHeight ?? 0).toBeGreaterThan(0)

    // Host status events make the two seeded Sessions active tabs.
    scaffold.ctx.emit('api-session/status', FIRST, true)
    scaffold.ctx.emit('api-session/status', SECOND, true)
    await expect.poll(() => tabs.count(), { timeout: 10_000 }).toBe(2)
    expect(await tabs.evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')).sort()))
      .toEqual([FIRST, SECOND].sort())

    // The Plugins page keeps the strip in the same central column.
    await page.getByRole('navigation', { name: 'Global panels' })
      .getByRole('button', { name: 'Plugins', exact: true }).click()
    await page.getByRole('heading', { name: 'Plugins', level: 1, exact: true }).waitFor({ timeout: 15_000 })
    expect(await strip.isVisible()).toBe(true)
    expect(await tabs.count()).toBe(2)

    // The Automation tasks page keeps it too.
    await page.getByRole('button', { name: 'Automation tasks', exact: true }).click()
    await page.getByTestId('task-manager-page').waitFor({ timeout: 15_000 })
    expect(await strip.isVisible()).toBe(true)
    expect(await tabs.count()).toBe(2)

    // A tab returns to Conversation on its Session without opening the left panel.
    await page.locator(`[data-active-tab][data-session-id="${SECOND}"]`).click()
    await page.locator(`[data-conversation-session="${SECOND}"]`).waitFor({ timeout: 15_000 })
    // Opening a cold Session reconciles its status from the Host; keep the synthetic
    // active state this keyless scenario established for the tab strip.
    scaffold.ctx.emit('api-session/status', SECOND, true)
    await expect.poll(() => page.locator(`[data-active-tab][data-session-id="${SECOND}"]`).getAttribute('aria-current'))
      .toBe('page')
    expect(await page.locator('[data-workspace-session-panel]').count()).toBe(0)
    expect(await strip.isVisible()).toBe(true)
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)
})
