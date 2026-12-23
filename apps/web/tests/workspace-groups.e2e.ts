/**
 * Keyless web scenario for the durable workspace group layout: sidebar groups,
 * the searchable session panel, row actions, and synthetic groups.
 * spec: docs/plans/workspace-groups.md (Г3, Г4, Г5, Г7)
 * invariant: the sidebar lists Workspace cards only under durable or synthetic
 * groups, and the session panel, row actions, and orphans keep their membership
 * and visibility rules across mutations.
 */
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  launchWebScaffold, seedSession, watchConsole, type WebScaffold,
} from './scaffold.ts'
import {
  newEnglishPage, openUngroupedSessions, openWorkspaceSessions, saveFailureShot, sidebarSearchResults,
} from './support.ts'

const SEED = fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url))

describe('web e2e: workspace groups', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let tripwire: ReturnType<typeof watchConsole>
  let seedText: string

  /** Return the Workspace registered at the scaffold root, creating or retitling it as needed. */
  async function rootWorkspace(title = 'Alpha workspace') {
    const existing = scaffold.ctx.workspaceRegistry.list().find(workspace => workspace.path === scaffold.workspaceCwd)
    if (existing !== undefined) {
      await existing.setTitle(title)
      return existing
    }
    return await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd, title)
  }

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    seedText = await readFile(SEED, 'utf8')
    browser = await chromium.launch()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  async function openPage(): Promise<Page> {
    const page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    return page
  }

  it('creates, renames and deletes groups and searches sessions across titles and content', async () => {
    const workspace = await rootWorkspace()
    const attached = await seedSession(scaffold, seedText, 'workspace-groups-g3-alpha')
    await workspace.attachSession(attached)
    await scaffold.ctx.sessionController.rename({ sessionId: attached, title: 'Alpha needle' })
    const orphan = await seedSession(scaffold, seedText, 'workspace-groups-g3-orphan')
    await scaffold.ctx.sessionController.rename({ sessionId: orphan, title: 'Orphan needle' })
    const page = await openPage()
    onTestFailed(() => saveFailureShot(page, 'web-e2e-workspace-groups-g3'))
    try {
      await page.locator(`[data-groups-scroll] [data-space-id="${workspace.id}"]:not([data-session-id])`).waitFor({ timeout: 20_000 })
      expect(await page.locator('[data-group-key="__ungrouped"]').count()).toBe(1)
      expect(await page.locator('[data-group-key="__loose"]').count()).toBe(1)
      expect(await page.locator('[role="treeitem"]').count()).toBe(0)

      await page.getByRole('button', { name: 'New group', exact: true }).click()
      const groupName = page.getByRole('textbox', { name: 'Group name', exact: true })
      await groupName.fill('Research')
      await groupName.press('Enter')
      await expect.poll(async () => (scaffold.ctx.workspaceRegistry.layout()).groups
        .some(group => group.title === 'Research'), { timeout: 10_000 }).toBe(true)

      await page.getByRole('button', { name: 'Workspace actions for Alpha workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Move to group', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Research', exact: true }).click()
      await expect.poll(async () => {
        const layout = scaffold.ctx.workspaceRegistry.layout()
        return layout.groups.find(group => group.title === 'Research')?.workspaceIds.includes(workspace.id) ?? false
      }, { timeout: 10_000 }).toBe(true)
      const groupCard = page.locator('[data-group-id]').filter({ hasText: 'Research' }).first()
      await groupCard.locator(`[data-space-id="${workspace.id}"]`).waitFor({ timeout: 10_000 })

      const groupTitle = groupCard.getByText('Research', { exact: true })
      await groupTitle.dblclick()
      const rename = page.getByRole('textbox', { name: 'Group name', exact: true })
      await rename.fill('Lab')
      await rename.press('Enter')
      await expect.poll(async () => (scaffold.ctx.workspaceRegistry.layout()).groups
        .some(group => group.title === 'Lab'), { timeout: 10_000 }).toBe(true)
      await page.locator('[data-group-id]').filter({ hasText: 'Lab' }).first().waitFor()

      const search = page.locator('[data-slot="sidebar.workspaces"]').getByPlaceholder('Search session names', { exact: true })
      await search.fill('Alpha needle')
      await expect.poll(() => sidebarSearchResults(page).count(), { timeout: 30_000 }).toBe(1)
      await sidebarSearchResults(page).click()
      await page.locator('[data-workspace-session-panel]').waitFor({ timeout: 15_000 })
      await expect.poll(() => search.inputValue(), { timeout: 10_000 }).toBe('')
      await expect.poll(() => page.locator('[data-workspace-session-panel] [data-row-key="session:' + attached + '"]')
        .getAttribute('aria-selected'), { timeout: 10_000 }).toBe('true')

      await search.fill('DONE')
      await expect.poll(() => sidebarSearchResults(page).count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(1)
      await page.getByRole('status', { name: 'Searching session history…' }).waitFor({ state: 'detached', timeout: 30_000 })
      await search.fill('')

      const labCard = page.locator('[data-group-id]').filter({ hasText: 'Lab' }).first()
      await labCard.getByRole('button', { name: 'Delete group', exact: true }).click()
      await expect.poll(async () => (scaffold.ctx.workspaceRegistry.layout()).groups
        .some(group => group.title === 'Lab'), { timeout: 10_000 }).toBe(false)
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } finally {
      await page.close()
    }
  }, 120_000)

  it('orders active sessions first, renames inline, filters and archives in the session panel', async () => {
    const workspace = await rootWorkspace()
    const old = await seedSession(scaffold, seedText, 'workspace-groups-g4-old', undefined, { createdAt: Date.now() - 120_000 })
    const recent = await seedSession(scaffold, seedText, 'workspace-groups-g4-recent')
    await workspace.attachSession(old)
    await workspace.attachSession(recent)
    await scaffold.ctx.sessionController.rename({ sessionId: old, title: 'G4 older target' })
    await scaffold.ctx.sessionController.rename({ sessionId: recent, title: 'G4 recent target' })
    const page = await openPage()
    onTestFailed(() => saveFailureShot(page, 'web-e2e-workspace-groups-g4'))
    try {
      const panel = await openWorkspaceSessions(page, 'Alpha workspace')
      const rows = panel.getByRole('treeitem')
      await expect.poll(() => rows.filter({ hasText: 'G4 older target' }).count(), { timeout: 20_000 }).toBe(1)
      expect(await rows.filter({ hasText: 'G4 recent target' }).count()).toBe(1)
      await rows.filter({ hasText: 'G4 older target' }).waitFor()

      scaffold.ctx.emit('api-session/status', old, true)
      await expect.poll(() => rows.first().getAttribute('data-session-id'), { timeout: 10_000 }).toBe(old)
      scaffold.ctx.emit('api-session/status', old, false)

      const search = panel.getByPlaceholder('Search session names', { exact: true })
      await search.fill('G4 recent')
      await expect.poll(() => rows.filter({ hasText: 'G4 recent target' }).count(), { timeout: 10_000 }).toBe(1)
      await expect.poll(() => rows.filter({ hasText: 'G4 older target' }).count(), { timeout: 10_000 }).toBe(0)
      await search.fill('')

      const title = panel.getByText('G4 older target', { exact: true }).first()
      await title.dblclick()
      const rename = panel.getByRole('textbox', { name: 'Session name', exact: true })
      await rename.fill('G4 renamed target')
      await rename.press('Enter')
      await expect.poll(() => panel.getByText('G4 renamed target', { exact: true }).count(), { timeout: 10_000 }).toBe(1)

      const renamedRow = panel.getByRole('treeitem').filter({ hasText: 'G4 renamed target' })
      await renamedRow.getByRole('button', { name: 'Archive session', exact: true }).click()
      await expect.poll(() => renamedRow.count(), { timeout: 10_000 }).toBe(0)
      const archive = panel.getByRole('button', { name: /^Archive \d+$/ }).first()
      await archive.click()
      await panel.getByRole('treeitem').filter({ hasText: 'G4 renamed target' }).waitFor({ timeout: 10_000 })
      await panel.getByRole('button', { name: 'Back to sessions', exact: true }).click()
      await expect.poll(() => panel.getByRole('treeitem').filter({ hasText: 'G4 renamed target' }).count(), { timeout: 10_000 }).toBe(0)
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } finally {
      await page.close()
    }
  }, 120_000)

  it('keeps row quick actions visible and exposes the session menu', async () => {
    const workspace = await rootWorkspace()
    const id = await seedSession(scaffold, seedText, 'workspace-groups-g5-target')
    await workspace.attachSession(id)
    await scaffold.ctx.sessionController.rename({ sessionId: id, title: 'G5 action target' })
    const page = await openPage()
    onTestFailed(() => saveFailureShot(page, 'web-e2e-workspace-groups-g5'))
    try {
      const panel = await openWorkspaceSessions(page, 'Alpha workspace')
      const row = panel.getByRole('treeitem').filter({ hasText: 'G5 action target' })
      await row.waitFor({ timeout: 20_000 })
      expect(await row.getByRole('button', { name: 'Archive session', exact: true }).isVisible()).toBe(true)
      expect(await row.getByRole('button', { name: 'Pin session', exact: true }).isVisible()).toBe(true)
      expect(await row.getByRole('button', { name: 'Delete session', exact: true }).isVisible()).toBe(true)
      await row.getByRole('button', { name: 'Session actions for G5 action target', exact: true }).click()
      const menu = page.getByRole('menu')
      for (const name of ['Pin session', 'Rename', 'Mark as unread', 'Fork session', 'Copy Session ID', 'Archive session', 'Delete session']) {
        await menu.getByRole('menuitem', { name, exact: true }).waitFor({ timeout: 10_000 })
      }
      await menu.getByRole('menuitem', { name: 'Pin session', exact: true }).click()
      await expect.poll(async () => (scaffold.ctx.workspaceRegistry.pinnedSessionIds).includes(id), { timeout: 10_000 }).toBe(true)

      await row.getByRole('button', { name: 'Session actions for G5 action target', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
      const rename = panel.getByRole('textbox', { name: 'Session name', exact: true })
      await rename.fill('G5 renamed target')
      await rename.press('Enter')
      await expect.poll(() => panel.getByText('G5 renamed target', { exact: true }).count(), { timeout: 10_000 }).toBe(1)
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } finally {
      await page.close()
    }
  }, 120_000)

  it('keeps synthetic groups, orphan sessions, and reserved titles under host validation', async () => {
    const root = await rootWorkspace('G7 root workspace')
    const betaDirectory = join(scaffold.workspaceCwd, 'workspace-groups-g7-beta')
    await mkdir(betaDirectory, { recursive: true })
    const beta = await scaffold.ctx.workspaceRegistry.create(betaDirectory, 'G7 beta workspace')
    const moved = await seedSession(scaffold, seedText, 'workspace-groups-g7-moved')
    await root.attachSession(moved)
    await scaffold.ctx.sessionController.rename({ sessionId: moved, title: 'G7 moved target' })
    const orphan = await seedSession(scaffold, seedText, 'workspace-groups-g7-orphan')
    await scaffold.ctx.sessionController.rename({ sessionId: orphan, title: 'G7 orphan target' })
    const page = await openPage()
    onTestFailed(() => saveFailureShot(page, 'web-e2e-workspace-groups-g7'))
    try {
      await page.locator(`[data-groups-scroll] [data-space-id="${beta.id}"]:not([data-session-id])`).waitFor({ timeout: 20_000 })
      expect(await page.locator('[data-group-key="__ungrouped"]').count()).toBe(1)
      expect(await page.locator('[data-group-key="__loose"]').count()).toBe(1)

      await page.getByRole('button', { name: 'Workspace actions for G7 root workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Delete workspace', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('G7 root workspace').waitFor({ timeout: 10_000 })
      await dialog.getByRole('button', { name: 'Delete workspace', exact: true }).click()
      await expect.poll(async () => scaffold.ctx.workspaceRegistry.list().some(workspace => workspace.id === root.id), {
        timeout: 15_000,
      }).toBe(false)
      expect((scaffold.ctx.workspaceRegistry.list()).some(workspace => workspace.id === beta.id)).toBe(true)

      const panel = await openUngroupedSessions(page)
      await panel.getByRole('treeitem').filter({ hasText: 'G7 moved target' }).waitFor({ timeout: 15_000 })
      await panel.getByRole('treeitem').filter({ hasText: 'G7 orphan target' }).waitFor()
      expect(await panel.getByRole('treeitem').filter({ hasText: 'G7 moved target' }).count()).toBe(1)

      const countBefore = (scaffold.ctx.workspaceRegistry.layout()).groups.length
      await page.getByRole('button', { name: 'New group', exact: true }).click()
      const input = page.getByRole('textbox', { name: 'Group name', exact: true })
      await input.fill('Ungrouped')
      await input.press('Enter')
      await page.getByText('Group action failed. Try again later.', { exact: true }).waitFor({ timeout: 10_000 })
      const layout = scaffold.ctx.workspaceRegistry.layout()
      expect(layout.groups.some(group => group.title === 'Ungrouped')).toBe(false)
      expect(layout.groups.length).toBe(countBefore + 1)
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } finally {
      await page.close()
    }
  }, 120_000)
})
