// Web e2e scenarios: workspace management — adding a workspace through the
// composed directory dialog (its own New folder affordance is the product's
// one creation route), the dialog's path editor walking the panes with the
// typed draft, the rename round trip over the real wire, the directory-browser
// dialog aria golden, and finding a workspace beyond the picker scroll cap.
// Zero model calls: workspace.create/rename are host RPCs with no model
// involvement.
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, sep } from 'node:path'
import type { Browser, Locator, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed, onTestFinished } from 'vitest'
import {
  acknowledgeReloadConnectionLoss, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const SNAPSHOT_DIR = fileURLToPath(new URL('../../../snapshots/web/workspace-management', import.meta.url))
const MODE = webSnapshotMode()
const BROWSER_EXPECTED = join(SNAPSHOT_DIR, 'directory-browser.expected.md')

describe('web e2e: workspace management (create / rename / directory dialog)', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  /**
   * Raise the region header's directory dialog and drive it to a directory via
   * the path-edit affordance. Adding is the header button's only action, so
   * the click lands in the dialog with no menu in between.
   */
  async function browseTo(path: string): Promise<Locator> {
    await page.getByRole('button', { name: 'Add workspace' }).click()
    const dialog = page.getByRole('dialog', { name: 'Select Workspace Directory' })
    await dialog.waitFor({ timeout: 10_000 })
    await dialog.getByRole('button', { name: 'Edit path' }).click()
    const pathInput = dialog.locator('input[aria-label="Edit path"]')
    await pathInput.fill(path)
    // Enter's keydown can retire the editor before keyup; target the focused keyboard, not that retiring node.
    await page.keyboard.press('Enter')
    await pathInput.waitFor({ state: 'detached', timeout: 10_000 })
    await dialog.getByRole('button', { name: 'Edit path', exact: true }).waitFor()
    return dialog
  }

  /**
   * Create a folder inside `parent` through the dialog and adopt it — the
   * product's only route to a brand-new workspace directory.
   */
  async function addNewFolderWorkspace(parent: string, name: string): Promise<void> {
    const dialog = await browseTo(parent)
    await dialog.getByRole('button', { name: 'New folder' }).click()
    await page.getByLabel('Folder name').fill(name)
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    // Creating selects the new folder in the listing; Open adopts it.
    await dialog.getByRole('button', { name: 'Open', exact: true }).click()
    await dialog.waitFor({ state: 'hidden', timeout: 10_000 })
    await expect.poll(
      () => scaffold.ctx.workspaceRegistry.resolveByPath(join(parent, name)),
      { timeout: 10_000 },
    ).not.toBeUndefined()
    // Adoption registers the Workspace without creating a Session; the panel
    // shows it empty until New Session starts one.
  }

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('adds two workspaces through the dialog, each on a folder it created', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-ws-create'))
    const add = async (name: string): Promise<void> => {
      await addNewFolderWorkspace(scaffold.workspaceCwd, name)
      await expect.poll(() => page.locator('[data-groups-scroll] [data-space-id]:not([data-session-id])').filter({ hasText: name }).count(), {
        timeout: 10_000,
      }).toBeGreaterThanOrEqual(1)
    }
    await add('alpha-ws')
    await add('beta-ws')
    // Durable on the host: both registered, newest first (create prepends),
    // each titled after the folder the dialog made.
    const titles = scaffold.ctx.workspaceRegistry.list().map(workspace => workspace.title)
    expect(titles.slice(0, 2)).toEqual(['beta-ws', 'alpha-ws'])
    expect(tripwire.pageErrors).toEqual([])
  }, 90_000)

  it('renames a workspace inline over the wire with an inline title editor', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-ws-rename'))
    const card = page.locator('[data-groups-scroll] [data-space-id]:not([data-session-id])').filter({ hasText: 'alpha-ws' }).first()
    await card.getByRole('button', { name: 'Workspace actions for alpha-ws', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
    const input = page.getByRole('textbox', { name: 'Workspace name', exact: true })
    await input.waitFor({ timeout: 10_000 })
    await input.fill('gamma-ws')
    await input.press('Enter')
    await expect.poll(() => page.locator('[data-groups-scroll] [data-space-id]:not([data-session-id])').filter({ hasText: 'gamma-ws' }).count(), {
      timeout: 10_000,
    }).toBeGreaterThanOrEqual(1)
    expect(await page.locator('[data-groups-scroll] [data-space-id]:not([data-session-id])').filter({ hasText: 'alpha-ws' }).count()).toBe(0)
    // Host durability, then reload: the projection is rebuilt from the wire.
    expect(scaffold.ctx.workspaceRegistry.list().map(workspace => workspace.title)).toContain('gamma-ws')
    const warningStart = tripwire.warnings.length
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    acknowledgeReloadConnectionLoss(tripwire, warningStart)
    await expect.poll(() => page.locator('[data-groups-scroll] [data-space-id]:not([data-session-id])').filter({ hasText: 'gamma-ws' }).count(), {
      timeout: 15_000,
    }).toBeGreaterThanOrEqual(1)
    // Session restoration focuses the composer; the Workspace list can arrive
    // first. Do not let that focus cancel the next directory dialog's path draft.
    const composer = page.locator('[data-composer-input][contenteditable="true"]')
    await expect.poll(() => composer.evaluate(element => document.activeElement === element), { timeout: 10_000 }).toBe(true)
    expect(tripwire.pageErrors).toEqual([])
  }, 90_000)

  it('matches the directory-browser dialog aria golden at a staged directory', async () => {
    // A staged subtree under the scaffold cwd keeps the listing deterministic
    // (normalizeAria scrubs the cwd), and pointing the in-process host's HOME
    // at the cwd collapses the breadcrumb ancestry into the Home crumb — no
    // machine-specific path segments or real $HOME contents enter the golden.
    const staged = join(scaffold.workspaceCwd, 'browse-golden')
    await mkdir(join(staged, 'alpha'), { recursive: true })
    await mkdir(join(staged, 'beta'), { recursive: true })
    // homedir() reads HOME on POSIX and USERPROFILE on Windows: root both
    // at the scaffold cwd so the golden's ancestry collapses everywhere.
    const realHome = process.env.HOME
    const realUserProfile = process.env.USERPROFILE
    process.env.HOME = scaffold.workspaceCwd
    process.env.USERPROFILE = scaffold.workspaceCwd
    try {
      const dialog = await browseTo(staged)
      await expect.poll(() => dialog.getByText('alpha', { exact: true }).count(), { timeout: 10_000 }).toBe(1)
      const snapshot = await captureStableAria(page, '[role="dialog"]', scaffold.workspaceCwd)
      await compareOrRefreshGolden(BROWSER_EXPECTED, snapshot, MODE)
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await dialog.waitFor({ state: 'hidden', timeout: 10_000 })
    } finally {
      if (realHome === undefined) delete process.env.HOME
      else process.env.HOME = realHome
      if (realUserProfile === undefined) delete process.env.USERPROFILE
      else process.env.USERPROFILE = realUserProfile
    }
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('walks the panes with the typed path: deeper past a separator, back up on erase, whole on a miss', async () => {
    // The panes must track the draft without leaving the editor, so the
    // typed text and what is listed under it never disagree.
    // Staged by this scenario itself (mkdir is recursive and idempotent), so
    // running it alone through -t sees the same tree the assertions describe.
    const staged = join(scaffold.workspaceCwd, 'browse-golden')
    await mkdir(join(staged, 'alpha', 'only-under-alpha'), { recursive: true })
    await mkdir(join(staged, 'beta'), { recursive: true })
    const dialog = await browseTo(staged)
    await expect.poll(() => dialog.getByText('alpha', { exact: true }).count(), { timeout: 10_000 }).toBe(1)
    await dialog.getByRole('button', { name: 'Edit path' }).click()
    const path = dialog.getByLabel('Edit path')
    // A directory part no pane lists: the panes walk to it, landing the
    // ordinary two-pane Miller view (level | its children) with the editor
    // still up and the draft intact.
    await path.fill(`${join(staged, 'alpha')}${sep}`)
    await expect.poll(() => dialog.getByText('only-under-alpha', { exact: true }).count(), { timeout: 10_000 }).toBe(1)
    await expect.poll(() => dialog.getByRole('list').count(), { timeout: 10_000 }).toBe(2)
    expect(await path.inputValue()).toBe(`${join(staged, 'alpha')}${sep}`)
    // Erasing back past the separator walks the panes up, so the level being
    // typed is the last pane again (its children no longer stand to its
    // right) and the tail filters it.
    await path.fill(`${staged}${sep}al`)
    await expect.poll(() => dialog.getByText('only-under-alpha', { exact: true }).count(), { timeout: 10_000 }).toBe(0)
    expect(await dialog.getByText('alpha', { exact: true }).count()).toBe(1)
    expect(await dialog.getByText('beta', { exact: true }).count()).toBe(0)
    await expect.poll(() => dialog.getByRole('list').count(), { timeout: 10_000 }).toBe(2)
    // A tail nobody matches is a name still being spelled: the level shows
    // whole instead of emptying under it.
    await path.fill(`${staged}${sep}zzz`)
    await expect.poll(() => dialog.getByText('beta', { exact: true }).count(), { timeout: 10_000 }).toBe(1)
    expect(await dialog.getByText('alpha', { exact: true }).count()).toBe(1)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await dialog.waitFor({ state: 'hidden', timeout: 10_000 })
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)
})

it('web e2e: finds a workspace beyond the picker scroll cap and opens a new Session there', async () => {
  const scaffold = await launchWebScaffold({ firstUse: true })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newEnglishPage(browser)
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-workspace-picker-search'))

  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  const trigger = page.getByRole('button', { name: 'Choose workspace', exact: true })
  await trigger.getByText('Default workspace', { exact: true }).waitFor()

  const targetPath = join(scaffold.workspaceCwd, 'target-workspace')
  await mkdir(targetPath)
  const target = await scaffold.ctx.workspaceRegistry.create(targetPath, 'Release workspace')
  for (let index = 1; index <= 6; index++) {
    const path = join(scaffold.workspaceCwd, `other-workspace-${index}`)
    await mkdir(path)
    await scaffold.ctx.workspaceRegistry.create(path, `Other workspace ${index}`)
  }

  await trigger.click()
  const search = page.getByRole('searchbox', { name: 'Search workspaces' })
  const card = page.locator('[data-menu-material]').filter({ has: search })
  const result = card.getByRole('menuitem', { name: target.title, exact: true })
  const add = card.getByRole('menuitem', { name: 'Add workspace…', exact: true })
  const searchRow = card.locator('[data-search-field]').filter({ has: search })
  const rows = card.getByRole('menu').locator(':scope > [role="presentation"]').filter({
    has: page.getByRole('menuitem', { name: target.title, exact: true }),
  })
  await expect.poll(() => search.evaluate(element => element === document.activeElement)).toBe(true)
  expect(await searchRow.evaluate((element) => {
    const { borderTopWidth, borderLeftWidth, borderRightWidth, borderBottomWidth } = getComputedStyle(element)
    return [borderTopWidth, borderLeftWidth, borderRightWidth].every(width => width === '0px')
      && parseFloat(borderBottomWidth) > 0
  })).toBe(true)
  const lastOtherWorkspace = rows.getByRole('menuitem', { name: 'Other workspace 6', exact: true })
  await lastOtherWorkspace.waitFor({ state: 'attached' })
  expect((await rows.getByRole('menuitem').allTextContents()).slice(6)).toContain(target.title)
  await expect.poll(() => rows.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true)
  const viewportStyle = await rows.evaluate((node) => {
    const style = getComputedStyle(node)
    const rowHeight = parseFloat(style.getPropertyValue('--dsh-menu-row-height'))
    return { overflowY: style.overflowY, maxRows: parseFloat(style.maxHeight) / rowHeight }
  })
  expect(viewportStyle.overflowY).toBe('auto')
  expect(viewportStyle.maxRows).toBeCloseTo(6, 1)
  expect(await rows.getByRole('menuitem', { name: 'Add workspace…', exact: true }).count()).toBe(0)

  await search.fill('missing')
  await card.getByRole('status').filter({ hasText: 'No matching workspaces' }).waitFor()
  expect(await searchRow.getByRole('button', { name: 'Clear search', exact: true }).count()).toBe(0)
  await search.fill('')
  await lastOtherWorkspace.waitFor({ state: 'attached' })

  await search.fill('missing')
  await page.keyboard.press('Tab')
  expect(await add.evaluate(element => element === document.activeElement)).toBe(true)
  await page.keyboard.press('Escape')
  await search.waitFor({ state: 'hidden' })
  expect(await trigger.evaluate(element => element === document.activeElement)).toBe(true)
  await page.keyboard.press('Enter')
  await search.waitFor()
  expect(await search.inputValue()).toBe('')

  await search.fill('ReLeAsE')
  await result.waitFor()
  expect(await card.getByRole('menuitem').allTextContents()).toEqual([target.title, 'Add workspace…'])
  expect(await search.evaluate(element => element === document.activeElement)).toBe(true)
  await page.keyboard.press('Enter')
  await search.waitFor({ state: 'hidden' })
  await trigger.getByText(target.title, { exact: true }).waitFor()
  await expect.poll(() => target.sessionIds).toHaveLength(1)
  expect(scaffold.ctx.sessions.get(target.sessionIds[0]!)?.header.cwd).toBe(target.path)
  expect(tripwire.pageErrors).toEqual([])
  expect(tripwire.warnings).toEqual([])
})
