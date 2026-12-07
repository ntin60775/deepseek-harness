// Web e2e scenario: the Mission mode bundle on the Plugins page — its rows ship
// switched off, the profile patch channel carries the five config groups, the
// row's Configure page edits and writes them, a reload keeps the saved value,
// and the row refuses a named validation error before writing. A second
// scaffold enables the row without the configuration and shows the loader's
// named field error. Zero model calls: everything is client state, the profile
// and the settings document, so a stray stream would fail loud on the open llm
// seam.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Browser, Locator, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed, onTestFinished } from 'vitest'
import {
  captureStableAria, compareOrRefreshGolden, launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { ZH_BROWSER_LOCALE, saveFailureShot } from './support.ts'

const SNAPSHOT_DIR = fileURLToPath(new URL('./expected/mission-config', import.meta.url))
const CONFIGURED_EXPECTED = join(SNAPSHOT_DIR, 'configured.expected.md')
const MODE = webSnapshotMode()
const MISSION_BUNDLE = '@deepseek-ai/dsh-mission-bundle'
const MISSION_BUNDLE_DIR = fileURLToPath(new URL('../../../packages/experimental/mission-bundle', import.meta.url))
const WORKTREE_DIR = fileURLToPath(new URL('../../../packages/experimental/worktree', import.meta.url))
const DEFAULTS_DIR = fileURLToPath(new URL('./fixtures/plugins/fixture-mission-defaults', import.meta.url))
const WORKTREE_DEFAULTS_DIR = fileURLToPath(new URL('./fixtures/plugins/fixture-mission-worktree', import.meta.url))
const GHOST_DEFAULTS_DIR = fileURLToPath(new URL('./fixtures/plugins/fixture-mission-defaults-ghost', import.meta.url))

describe('web e2e: Mission mode bundle', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({
      extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
      profile: {
        packages: [
          { dir: WORKTREE_DIR },
          { dir: WORKTREE_DEFAULTS_DIR, enabled: true },
          { dir: MISSION_BUNDLE_DIR, enabled: true },
          { dir: DEFAULTS_DIR, enabled: true },
        ],
      },
    })
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, locale: ZH_BROWSER_LOCALE })
    tripwire = watchConsole(page)
    // The deployment patch resolves the repository when the row is switched
    // on, which is after launch: the variable names the scaffold's own world.
    process.env.DSH_MISSION_E2E_REPO = scaffold.workspaceCwd
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
    delete process.env.DSH_MISSION_E2E_REPO
  })

  /** Show the Plugins page's cards, leaving whatever page it opened. */
  async function openPlugins(): Promise<Locator> {
    if (await page.getByRole('dialog', { name: '设置' }).count() > 0) await page.keyboard.press('Escape')
    await page.getByRole('navigation', { name: '全局面板' }).getByRole('button', { name: '插件', exact: true }).click()
    const panel = page.locator('[data-plugin-panel]')
    await panel.waitFor({ timeout: 10_000 })
    while (await panel.getByRole('button', { name: /^返回/ }).count() > 0) {
      await panel.getByRole('button', { name: /^返回/ }).first().click()
    }
    await panel.getByRole('heading', { name: '插件', exact: true }).waitFor({ timeout: 20_000 })
    return panel
  }

  /** Open the Mission mode bundle page from the Installed list. */
  async function openMissionBundle(panel: Locator): Promise<Locator> {
    await panel.getByRole('button', { name: '查看 任务模式', exact: true }).click()
    const bundle = panel.locator(`[data-plugin-detail="${MISSION_BUNDLE}"]`)
    await bundle.waitFor({ timeout: 10_000 })
    return bundle
  }

  /** The settings document as the Host has written it so far. */
  async function settingsDocument(): Promise<string> {
    return readFile(join(scaffold.harnessHome, 'profiles', 'scaffold', 'cordis.patch.yml'), 'utf8').catch(() => '')
  }

  /**
   * spec: tickets/mission-mode/12-plugin-card.md#К12.1 — the bundle and its rows
   * spec: tickets/mission-mode/12-plugin-card.md#К12.2 — enabling with the profile patch
   * spec: tickets/mission-mode/12-plugin-card.md#К12.3 — Configure and the profile write
   * spec: tickets/mission-mode/12-plugin-card.md#К12.6 — the keyless web scenario with a golden
   * spec: docs/plans/mission-mode.md#Г15 — sidebar glyph and visible delivery
   * spec: docs/plans/mission-mode.md#Г18 — the plugin card and its settings page
   */
  it('ships both rows off, then enables them, configures the row, and keeps the write across a reload', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-mission-config'))
    const panel = await openPlugins()
    const bundle = await openMissionBundle(panel)
    // The rows keep the bundle's patch order: `mission` first, `ui-missions` second.
    const missionRow = bundle.locator('[data-plugin-row]').nth(0)
    const pageRow = bundle.locator('[data-plugin-row]').nth(1)
    await missionRow.waitFor({ timeout: 10_000 })
    expect(await missionRow.getAttribute('data-state')).toBe('off')
    expect(await pageRow.getAttribute('data-state')).toBe('off')
    expect(await panel.getByRole('button', { name: '配置 任务模式', exact: true }).count()).toBe(0)

    // The page half first: it owns the row's Configure registration and waits
    // for the Host namespace the `mission` row will serve.
    await pageRow.getByRole('switch', { name: '启用组件 任务页面', exact: true }).click()
    await pageRow.getByText('运行中', { exact: true }).waitFor({ timeout: 30_000 })
    expect(await panel.getByRole('button', { name: '配置 任务模式', exact: true }).count()).toBe(0)

    await missionRow.getByRole('switch', { name: '启用组件 任务模式', exact: true }).click()
    const configure = panel.getByRole('button', { name: '配置 任务模式', exact: true })
    await configure.waitFor({ timeout: 30_000 })
    await missionRow.getByText('运行中', { exact: true }).waitFor({ timeout: 30_000 })
    await configure.click()

    const rowPage = panel.locator(`[data-plugin-row-detail="${MISSION_BUNDLE}#mission"]`)
    await rowPage.waitFor({ timeout: 10_000 })
    const repository = rowPage.getByLabel('仓库', { exact: true })
    await repository.waitFor({ timeout: 10_000 })
    expect(await repository.inputValue()).toBe(process.env.DSH_MISSION_E2E_REPO)
    expect(await rowPage.getByLabel('步数上限').inputValue()).toBe('')
    const snapshot = await captureStableAria(page, '[data-plugin-panel]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(CONFIGURED_EXPECTED, snapshot, MODE)

    // The configured groups come from the deployment layer, not the bundle;
    // the first write of this form lands in the profile's own patch document.
    // A value that only the form writes proves the profile write end to end.
    await rowPage.getByLabel('步数上限').fill('12')
    await rowPage.getByRole('button', { name: '保存', exact: true }).click()
    await expect.poll(settingsDocument, { timeout: 10_000 }).toContain('maxSteps: 12')
    const written = await settingsDocument()
    expect(written).toContain('repository:')
    expect(written).toContain('applications:')
    expect(written).toContain('roles:')
    expect(written).toContain('executor:')
    expect(written).toContain('validationPool:')

    // Every refusal names its cause and leaves the document byte-identical.
    const refuse = async (alert: string): Promise<void> => {
      await rowPage.getByRole('button', { name: '保存', exact: true }).click()
      await expect.poll(async () => rowPage.getByRole('alert').textContent()).toBe(alert)
      expect(await settingsDocument()).toBe(written)
    }

    await rowPage.getByLabel('仓库', { exact: true }).fill(' ')
    await refuse('仓库不能为空。')

    // Overlapping application paths: the existing root covers any second tree.
    await rowPage.getByLabel('仓库', { exact: true }).fill(String(process.env.DSH_MISSION_E2E_REPO))
    await rowPage.getByRole('button', { name: '添加应用', exact: true }).click()
    await rowPage.getByLabel('名称 2').fill('other')
    await rowPage.getByLabel('路径 2').fill('.')
    await refuse('应用“workspace”和“other”的路径重叠。')
    await rowPage.getByRole('button', { name: '移除应用', exact: true }).last().click()

    // An empty validation pool.
    for (let index = 0; index < 3; index++) {
      await rowPage.getByRole('button', { name: '移除路由', exact: true }).last().click()
    }
    await refuse('验证池至少要有一条路由。')

    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const reloaded = await openPlugins()
    await openMissionBundle(reloaded)
    const reloadedConfigure = reloaded.getByRole('button', { name: '配置 任务模式', exact: true })
    await reloadedConfigure.waitFor({ timeout: 30_000 })
    await reloadedConfigure.click()
    const reloadedRow = reloaded.locator(`[data-plugin-row-detail="${MISSION_BUNDLE}#mission"]`)
    await reloadedRow.waitFor({ timeout: 10_000 })
    expect(await reloadedRow.getByLabel('步数上限').inputValue()).toBe('12')
    expect(await reloadedRow.getByLabel('仓库', { exact: true }).inputValue()).toBe(process.env.DSH_MISSION_E2E_REPO)
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)
})

describe('web e2e: Mission mode without configuration', () => {
  /** spec: tickets/mission-mode/12-plugin-card.md#К12.2; spec: docs/plans/mission-mode.md#Г18 */
  it('fails the mission row at load with a named field error', async () => {
    const scaffold = await launchWebScaffold({
      extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
      profile: {
        packages: [
          { dir: WORKTREE_DIR },
          { dir: WORKTREE_DEFAULTS_DIR, enabled: true },
          { dir: MISSION_BUNDLE_DIR, enabled: true },
        ],
      },
    })
    onTestFinished(() => scaffold.close())
    const browser = await chromium.launch()
    onTestFinished(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, locale: ZH_BROWSER_LOCALE })
    const tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    await page.getByRole('navigation', { name: '全局面板' }).getByRole('button', { name: '插件', exact: true }).click()
    const panel = page.locator('[data-plugin-panel]')
    await panel.getByRole('heading', { name: '插件', exact: true }).waitFor({ timeout: 20_000 })
    await panel.getByRole('button', { name: '查看 任务模式', exact: true }).click()
    const bundle = panel.locator(`[data-plugin-detail="${MISSION_BUNDLE}"]`)
    await bundle.waitFor({ timeout: 10_000 })
    await bundle.locator('[data-plugin-row]').nth(1).getByRole('switch', { name: '启用组件 任务页面', exact: true }).click()
    const missionRow = bundle.locator('[data-plugin-row]').nth(0)
    await missionRow.getByRole('switch', { name: '启用组件 任务模式', exact: true }).click()
    const diagnostic = missionRow.locator('[data-plugin-runtime-error]')
    await diagnostic.waitFor({ timeout: 30_000 })
    expect(await diagnostic.textContent()).toContain('repository')
    expect(await panel.getByRole('button', { name: '配置 任务模式', exact: true }).count()).toBe(0)
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)
})

describe('web e2e: Mission mode with an unknown preset', () => {
  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses the stored unknown preset and leaves the profile untouched', async () => {
    const scaffold = await launchWebScaffold({
      extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
      profile: {
        packages: [
          { dir: WORKTREE_DIR },
          { dir: MISSION_BUNDLE_DIR, enabled: true },
          { dir: GHOST_DEFAULTS_DIR, enabled: true },
        ],
      },
    })
    onTestFinished(() => scaffold.close())
    const browser = await chromium.launch()
    onTestFinished(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, locale: ZH_BROWSER_LOCALE })
    const tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const readProfile = async (): Promise<string> =>
      readFile(join(scaffold.harnessHome, 'profiles', 'scaffold', 'cordis.patch.yml'), 'utf8').catch(() => '')
    await page.getByRole('navigation', { name: '全局面板' }).getByRole('button', { name: '插件', exact: true }).click()
    const panel = page.locator('[data-plugin-panel]')
    await panel.getByRole('heading', { name: '插件', exact: true }).waitFor({ timeout: 20_000 })
    await panel.getByRole('button', { name: '查看 任务模式', exact: true }).click()
    const bundle = panel.locator(`[data-plugin-detail="${MISSION_BUNDLE}"]`)
    await bundle.waitFor({ timeout: 10_000 })
    const configure = panel.getByRole('button', { name: '配置 任务模式', exact: true })
    await configure.waitFor({ timeout: 30_000 })
    await configure.click()
    const row = panel.locator(`[data-plugin-row-detail="${MISSION_BUNDLE}#mission"]`)
    await row.waitFor({ timeout: 10_000 })
    expect(await row.getByLabel('预设 1').inputValue()).toBe('ghost')
    const before = await readProfile()
    await row.getByLabel('步数上限').fill('13')
    await row.getByRole('button', { name: '保存', exact: true }).click()
    await expect.poll(async () => row.getByRole('alert').textContent())
      .toBe('应用“workspace”指向未知预设“ghost”。')
    expect(await readProfile()).toBe(before)
    expect(tripwire.pageErrors).toEqual([])
  }, 120_000)
})
