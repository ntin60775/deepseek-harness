// Keyless assembled-browser coverage for the opt-in Mission mode page: the
// experimental host service and its client plugin are mounted only by the test
// overlay, so this Web composition is the package pair's user-visible evidence
// outside the jsdom lane. The scenario creates a Mission, reloads the page, and
// proves the list is read back from the durable domain.
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { createMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-mission'
import {
  assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage, pinHostClock, saveFailureShot } from './support.ts'

const SNAPSHOT_DIR = fileURLToPath(new URL('./snapshots/mission-page', import.meta.url))
const PAGE_EXPECTED = join(SNAPSHOT_DIR, 'page.expected.md')
const OVERLAY = fileURLToPath(new URL('./mission-page.overlay.yml', import.meta.url))
const INSTALL_ANCHORS = [
  fileURLToPath(new URL('../../../packages/experimental/mission/package.json', import.meta.url)),
  fileURLToPath(new URL('../../../packages/experimental/worktree/package.json', import.meta.url)),
  fileURLToPath(new URL('../../../packages/experimental/client-ui-mission/package.json', import.meta.url)),
]
const execute = promisify(execFile)

/**
 * Run one Git command in a throwaway checkout.
 * @param cwd - checkout directory.
 * @param args - Git arguments.
 * @returns trimmed stdout.
 */
async function gitAt(cwd: string, ...args: string[]): Promise<string> {
  const result = await execute('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd,
    env: {
      ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '', GIT_CONFIG_PARAMETERS: '', GIT_CONFIG_COUNT: '0',
      GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined,
    },
  })
  return result.stdout.trim()
}

/**
 * Create the throwaway Git repository the Mission mode allocates its executor
 * checkouts in, and name it through the environment the overlay reads.
 * @returns the canonical repository root.
 */
async function missionRepository(): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-mission-e2e-')))
  const git = (...args: string[]) => execute('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: root,
    env: {
      ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '', GIT_CONFIG_PARAMETERS: '', GIT_CONFIG_COUNT: '0',
      GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined,
    },
  })
  await git('init', '-b', 'main')
  await git('config', 'user.name', 'Mission e2e')
  await git('config', 'user.email', 'mission@example.invalid')
  await git('config', 'commit.gpgSign', 'false')
  await writeFile(join(root, 'tracked.txt'), 'initial\n')
  await git('add', 'tracked.txt')
  await git('commit', '-m', 'initial')
  process.env.DSH_MISSION_E2E_REPO = root
  return root
}
const MODE = webSnapshotMode()

/** Mission title the scenario creates and later finds after a reload. */
const TITLE = 'Billing v2'

/** Task text the scenario submits with the title. */
const TASK = 'Move billing to the v2 tariff model.'

/** Overlay layer entries, for the composition guard below. */
function profileEntries(path: string): unknown[] {
  const parsed = parseEntryYaml(readFileSync(path, 'utf8'))
  if (!Array.isArray(parsed)) throw new Error(`profile layer at ${path} must be a list`)
  return parsed
}

describe('Mission mode overlay', () => {
  it('mounts the experimental host service and its client plugin over the shipped Web surface', () => {
    const [layer] = profileEntries(OVERLAY) as [{ insert?: { id?: string; name?: string }[] }]
    expect(layer.insert?.map(entry => entry.id)).toEqual(['worktrees', 'mission', 'ui-missions'])
    expect(layer.insert?.map(entry => entry.name)).toEqual([
      '@deepseek-ai/dsh-experimental-worktree',
      '@deepseek-ai/dsh-mission',
      '@deepseek-ai/dsh-client-ui-mission',
    ])
  })
})

describe('web e2e: Missions page', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let clock: ReturnType<typeof pinHostClock>
  let repository: string

  beforeAll(async () => {
    clock = pinHostClock()
    repository = await missionRepository()
    scaffold = await launchWebScaffold({ extraOverlayPath: OVERLAY, extraInstallAnchors: INSTALL_ANCHORS })
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 180_000)

  afterAll(async () => {
    await browser?.close()
    clock?.mockRestore()
    await scaffold?.close()
    delete process.env.DSH_MISSION_E2E_REPO
    if (repository !== undefined) await rm(repository, { recursive: true, force: true })
  })

  it('lists missions, creates one, and reads it back after a reload', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-mission-page'))
    // Open the page only once the Host service exists: the plugin loads beside
    // the shipped surface, and the first read must not race its activation.
    await expect.poll(() => scaffold.ctx.get('mission') !== undefined, { timeout: 30_000 }).toBe(true)
    const panel = page.getByRole('button', { name: 'Missions', exact: true })
    await panel.waitFor({ timeout: 30_000 })
    await panel.click()
    const region = page.getByRole('region', { name: 'Missions', exact: true })
    await region.waitFor({ timeout: 15_000 })
    await region.getByText('No missions yet. Create one to get started.').waitFor({ timeout: 15_000 })

    await region.getByRole('button', { name: 'New mission', exact: true }).click()
    await region.getByLabel('Title').fill(TITLE)
    await region.getByLabel('Task').fill(TASK)
    await region.getByRole('button', { name: 'Create mission', exact: true }).click()
    await region.getByRole('button', { name: new RegExp(TITLE) }).waitFor({ timeout: 15_000 })
    expect(await region.getByText('Design', { exact: true }).count()).toBe(1)

    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const reloadedPanel = page.getByRole('button', { name: 'Missions', exact: true })
    await reloadedPanel.waitFor({ timeout: 30_000 })
    await reloadedPanel.click()
    const reloadedRegion = page.getByRole('region', { name: 'Missions', exact: true })
    await reloadedRegion.getByRole('button', { name: new RegExp(TITLE) }).waitFor({ timeout: 15_000 })
    expect(await reloadedRegion.getByRole('list', { name: 'Mission list' }).count()).toBe(1)

    // The architect Session is a durable Session that runs the model; the keyless
    // lane records its verdict through the same service call the preflight tool
    // makes, so the card and the operator gate are exercised on real Host state.
    const mission = scaffold.ctx.get('mission')
    if (mission === undefined) throw new Error('mission service was not mounted by the overlay')
    const [row] = await mission.remoteList()
    if (row === undefined) throw new Error('the created mission is missing from the Host list')
    const created = await mission.remoteDetail(row.id)
    if (created.architectSession === undefined) throw new Error('the created mission has no architect session')
    await mission.recordPreflight(created.architectSession, {
      verdict: 'applicable',
      applications: [{
        application: 'workspace',
        entryPoints: ['apps/web/src/client/mission-page.ts'],
        result: 'The Missions page lists the mission and approves its design',
      }],
    })

    const rowButton = reloadedRegion.getByRole('button', { name: new RegExp(TITLE) })
    await rowButton.click()
    const card = reloadedRegion.getByRole('region', { name: 'Design card', exact: true })
    await card.waitFor({ timeout: 15_000 })
    expect(await card.locator('[data-mission-verdict]').getAttribute('data-mission-verdict')).toBe('applicable')
    expect(await card.getByText('apps/web/src/client/mission-page.ts', { exact: true }).count()).toBe(1)
    expect(await card.getByText('The Missions page lists the mission and approves its design', { exact: true }).count()).toBe(1)

    // The architect route row reports the route the Session carries, and the
    // operator can pin another available model without leaving the page.
    const route = card.locator('[data-mission-route]')
    await route.waitFor({ timeout: 15_000 })
    expect(await route.getAttribute('data-mission-route')).toBe('selected')
    expect(await route.innerText()).toBe('deepseek-official / deepseek-v4-flash')
    // One page-lifetime sentinel now covers every in-place update below: any
    // reload would drop it.
    await page.evaluate(() => { Reflect.set(window, '__missionGateSentinel', 'before-gate') })
    await card.getByRole('button', { name: 'Change route', exact: true }).click()
    const routeForm = card.getByRole('form', { name: 'Architect route', exact: true })
    await routeForm.waitFor({ timeout: 15_000 })
    await routeForm.locator('[data-mission-route-model]').selectOption({ label: 'DeepSeek-V4-Flash-Vision-Exp' })
    await routeForm.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(async () => await route.innerText(), { timeout: 15_000 })
      .toBe('deepseek-official / deepseek-v4-flash-vision-exp')
    // The card text is not the proof: the Mission record must carry the new pin.
    const persisted = await mission.remoteDetail(row.id)
    expect(persisted.architectRoute).toEqual({
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash-vision-exp',
    })

    // The gate updates the row and the card in place: the sentinel set before
    // the route change must still be there after the phase change.
    await card.getByRole('button', { name: 'Approve design', exact: true }).click()
    // The card's own phase badge moves; the phase tab is a view position and
    // would read Gates before the gate call settles.
    await card.getByText('Gates', { exact: true }).waitFor({ timeout: 15_000 })
    expect(await card.locator('[data-mission-gate]').count()).toBe(0)
    expect(await page.evaluate(() => String(Reflect.get(window, '__missionGateSentinel')))).toBe('before-gate')

    // The lead appears after the handover, and its route row is the architect's
    // twin: the same catalog-driven change, proven on the record again.
    await mission.handover(created.architectSession)
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const leadPanel = page.getByRole('button', { name: 'Missions', exact: true })
    await leadPanel.waitFor({ timeout: 30_000 })
    await leadPanel.click()
    const leadRegion = page.getByRole('region', { name: 'Missions', exact: true })
    // The open Mission tab and its place survive the reload: the page shows the
    // Mission again without a row click, and the list stays behind the tab.
    await expect.poll(async () => await leadRegion.locator('[data-mission-tab] [aria-current="page"]').count(),
      { timeout: 15_000 }).toBe(1)
    expect(await leadRegion.getByRole('list', { name: 'Mission list' }).count()).toBe(0)
    const leadRowButton = leadRegion.getByRole('button', { name: new RegExp(TITLE) }).first()
    await leadRowButton.waitFor({ timeout: 15_000 })
    await leadRowButton.click()
    const leadCard = leadRegion.getByRole('region', { name: 'Design card', exact: true })
    // The lead route change is proven in place by its own page-lifetime marker.
    await page.evaluate(() => { Reflect.set(window, '__missionLeadSentinel', 'before-lead') })
    const leadRoute = leadCard.locator('[data-mission-lead-route]')
    await leadRoute.waitFor({ timeout: 15_000 })
    expect(await leadRoute.getAttribute('data-mission-lead-route')).toBe('selected')
    expect(await leadRoute.innerText()).toBe('deepseek-official / deepseek-v4-flash')
    await leadCard.locator('[data-mission-lead-route-change]').click()
    const leadForm = leadCard.locator('[data-mission-lead-route-form]')
    await leadForm.waitFor({ timeout: 15_000 })
    await leadForm.locator('[data-mission-lead-route-model]').selectOption({ label: 'DeepSeek-V4-Flash-Vision-Exp' })
    await leadForm.locator('[data-mission-lead-route-save]').click()
    await expect.poll(async () => await leadRoute.innerText(), { timeout: 15_000 })
      .toBe('deepseek-official / deepseek-v4-flash-vision-exp')
    expect(await page.evaluate(() => String(Reflect.get(window, '__missionLeadSentinel')))).toBe('before-lead')
    const leadPersisted = await mission.remoteDetail(row.id)
    expect(leadPersisted.leadRoute).toEqual({
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash-vision-exp',
    })

    // The lead slices the confirmed design; the operator accepts each ticket
    // on the slicing card, and the durable rows follow.
    const withLead = await mission.remoteDetail(row.id)
    if (withLead.leadSession === undefined) throw new Error('the mission has no lead session to slice')
    await mission.slice(withLead.leadSession, [
      { id: '01-page', title: 'Missions page', application: 'workspace', demoPath: 'probe the Missions page' },
      {
        id: '02-gate', title: 'Mission gate', application: 'mode',
        demoPath: 'probe the operator gate', blockers: ['01-page'],
      },
    ])
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const slicePanel = page.getByRole('button', { name: 'Missions', exact: true })
    await slicePanel.waitFor({ timeout: 30_000 })
    await slicePanel.click()
    const sliceRegion = page.getByRole('region', { name: 'Missions', exact: true })
    const sliceRowButton = sliceRegion.getByRole('button', { name: new RegExp(TITLE) }).first()
    await sliceRowButton.waitFor({ timeout: 15_000 })
    await sliceRowButton.click()
    const sliceCard = sliceRegion.locator('[data-mission-slicing]')
    await sliceCard.waitFor({ timeout: 15_000 })
    expect(await sliceCard.locator('[data-mission-ticket]').count()).toBe(2)
    await sliceCard.locator('[data-mission-ticket="01-page"] [data-mission-ticket-accept]').click()
    await expect.poll(async () => await sliceCard.locator('[data-mission-ticket="01-page"] [data-mission-ticket-accepted]').count())
      .toBe(1)
    const sliced = await mission.remoteDetail(row.id)
    expect(sliced.phase).toBe('slicing')
    expect(sliced.tickets.map(ticket => [ticket.id, ticket.accepted])).toEqual([['01-page', true], ['02-gate', false]])

    // The operator accepts the second ticket; the lead then starts one executor
    // Session per application in the throwaway repository's own checkouts.
    await mission.remoteAcceptTicket({ id: row.id, ticket: '02-gate' })
    const ready = await mission.remoteDetail(row.id)
    if (ready.leadSession === undefined) throw new Error('the mission has no lead session to execute')
    await mission.execute(ready.leadSession)
    const executing = await mission.remoteDetail(row.id)
    expect(executing.phase).toBe('execution')
    expect(executing.executors.map(executor => executor.application)).toEqual(['workspace', 'mode'])
    expect(executing.executors.map(executor => executor.branch))
      .toEqual([`mission/${row.id}-workspace`, `mission/${row.id}-mode`])
    expect(executing.executors.every(executor => executor.worktree.startsWith(repository))).toBe(true)

    // No key answers the executor model call, so both Sessions settle idle; the
    // page's live status assertion below is deterministic only after that.
    await expect.poll(async () => executing.executors.every((executor) => {
      const status = scaffold.ctx.agents.get(executor.session)?.status
      return status === undefined || status === 'idle'
    }), { timeout: 30_000 }).toBe(true)

    // The keyless lane records no model turn for an executor, so the card's last
    // line is written into the Session log the way a completed step would.
    const [firstExecutor] = executing.executors
    if (firstExecutor === undefined) throw new Error('the mission started no executor')
    const executorSession = scaffold.ctx.sessions.get(firstExecutor.session)
    if (executorSession === undefined) throw new Error('the executor session is not live')
    executorSession.append('assistant/message', {
      stream: [],
      turn: 1,
      step: 1,
      message: createMessage({
        role: 'assistant',
        content: [{ type: 'text', text: 'Workspace slice shipped; the demo path walks.' }],
        source: { kind: 'model', provider: 'fixture', model: 'fixture' },
      }),
    }, { surfaceOp: 'append' })

    // Each executor branch carries a real change; the keyless lane records the
    // pass through the same service call the mission_ready tool makes, and the
    // operator accepts both passes on the merge card.
    for (const [index, executor] of executing.executors.entries()) {
      const file = `executor-${index}.txt`
      await writeFile(join(executor.worktree, file), `executor ${index}\n`)
      await gitAt(executor.worktree, 'add', file)
      await gitAt(executor.worktree, 'commit', '-m', `executor ${index} ships`)
      await mission.recordReady(executor.session, [`executor-${index} suite — 3 passed`])
    }
    await mission.remoteReviewPass({ id: row.id, application: 'workspace', decision: 'accepted' })
    const merging = await mission.remoteReviewPass({ id: row.id, application: 'mode', decision: 'accepted' })
    expect(merging.phase).toBe('merge')

    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const execPanel = page.getByRole('button', { name: 'Missions', exact: true })
    await execPanel.waitFor({ timeout: 30_000 })
    await execPanel.click()
    const execRegion = page.getByRole('region', { name: 'Missions', exact: true })
    const execRow = execRegion.getByRole('button', { name: new RegExp(TITLE) }).first()
    await execRow.waitFor({ timeout: 15_000 })
    await execRow.click()
    const execution = execRegion.getByRole('region', { name: 'Executors', exact: true })
    await execution.waitFor({ timeout: 15_000 })
    const cards = execution.locator('[data-mission-executor]')
    expect(await cards.count()).toBe(2)
    expect(await execution.locator('[data-mission-executor-branch]').first().innerText())
      .toBe(`mission/${row.id}-workspace`)
    // The recorded pass outlives the live idle reading of the keyless lane.
    expect(await execution.locator('[data-mission-executor-status]').first().innerText()).toBe('Ready')
    expect(await execution.locator('[data-mission-executor-line]').first().innerText())
      .toBe('Workspace slice shipped; the demo path walks.')
    expect(await execution.locator('[data-mission-executor-line]').nth(1).innerText())
      .toBe('No assistant output yet.')

    // The merge card lists the edge-ordered steps and the operator-accepted
    // passes with their tickets, tests, and diff.
    const mergeCard = execRegion.getByRole('region', { name: 'Merge', exact: true })
    await mergeCard.waitFor({ timeout: 15_000 })
    expect(await mergeCard.locator('[data-mission-merge-step]').count()).toBe(2)
    expect(await mergeCard.locator('[data-mission-merge-branch]').first().innerText())
      .toBe(`mission/${row.id}-workspace`)
    expect(await mergeCard.locator('[data-mission-merge-state]').first().innerText()).toBe('Accepted')
    expect(await mergeCard.locator('[data-mission-pass="workspace"] [data-mission-pass-tickets]').innerText())
      .toBe('01-page')
    expect(await mergeCard.locator('[data-mission-pass="workspace"] [data-mission-pass-test]').first().innerText())
      .toBe('executor-0 suite — 3 passed')
    expect(await mergeCard.locator('[data-mission-pass="workspace"] [data-mission-pass-diff]').innerText())
      .toContain('executor-0.txt')

    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
    const snapshot = await captureStableAria(page, '[data-missions-page]', scaffold.workspaceCwd, {
      replacements: [[String(row.id), 'mission-id']],
    })
    await compareOrRefreshGolden(PAGE_EXPECTED, snapshot, MODE)

    // The lead merges the accepted branches in edge order; a reload shows the
    // steps merged and the Mission closed.
    await mission.merge(ready.leadSession)
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const mergedPanel = page.getByRole('button', { name: 'Missions', exact: true })
    await mergedPanel.waitFor({ timeout: 30_000 })
    await mergedPanel.click()
    const mergedRegion = page.getByRole('region', { name: 'Missions', exact: true })
    const mergedRow = mergedRegion.getByRole('button', { name: new RegExp(TITLE) }).first()
    await mergedRow.waitFor({ timeout: 15_000 })
    await mergedRow.click()
    const mergedCard = mergedRegion.getByRole('region', { name: 'Merge', exact: true })
    await mergedCard.waitFor({ timeout: 15_000 })
    expect(await mergedCard.locator('[data-mission-merge-state]').first().innerText()).toBe('Merged')
    expect(await mergedCard.locator('[data-mission-merge-state]').nth(1).innerText()).toBe('Merged')
    expect(await mergedRegion.getByRole('region', { name: 'Design card', exact: true })
      .getByText('Closed', { exact: true }).count()).toBe(1)

    // The executor card's action leaves the Mission page for the ordinary
    // conversation view of that Session.
    const closedExecution = mergedRegion.getByRole('region', { name: 'Executors', exact: true })
    await closedExecution.waitFor({ timeout: 15_000 })
    await closedExecution.locator('[data-mission-executor-open]').first().click()
    await expect.poll(async () => await page.locator('[data-missions-page]').count(), { timeout: 15_000 }).toBe(0)
    const conversation = page.locator('[data-conversation-scroll]')
    await conversation.waitFor({ timeout: 15_000 })
    await conversation.getByText('Workspace slice shipped; the demo path walks.', { exact: false }).first()
      .waitFor({ timeout: 15_000 })
  }, 120_000)

  it.skipIf(MODE === 'record')('keeps the fixture inventory closed', async () => {
    await assertFixtureInventory(SNAPSHOT_DIR, ['page.expected.md'])
  })
})
