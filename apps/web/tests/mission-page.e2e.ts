// Keyless assembled-browser coverage for the opt-in Mission mode page: the
// experimental host service and its client plugin are mounted only by the test
// overlay, so this Web composition is the package pair's user-visible evidence
// outside the jsdom lane. The scenario creates a Mission, reloads the page, and
// proves the list is read back from the durable domain.
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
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
  fileURLToPath(new URL('../../../packages/experimental/client-ui-mission/package.json', import.meta.url)),
]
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
    expect(layer.insert?.map(entry => entry.id)).toEqual(['mission', 'ui-missions'])
    expect(layer.insert?.map(entry => entry.name)).toEqual([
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

  beforeAll(async () => {
    clock = pinHostClock()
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
    await reloadedRegion.getByText('Gates', { exact: true }).first().waitFor({ timeout: 15_000 })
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
    const leadRowButton = leadRegion.getByRole('button', { name: new RegExp(TITLE) })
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
        id: '02-gate', title: 'Mission gate', application: 'workspace',
        demoPath: 'probe the operator gate', blockers: ['01-page'],
      },
    ])
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const slicePanel = page.getByRole('button', { name: 'Missions', exact: true })
    await slicePanel.waitFor({ timeout: 30_000 })
    await slicePanel.click()
    const sliceRegion = page.getByRole('region', { name: 'Missions', exact: true })
    const sliceRowButton = sliceRegion.getByRole('button', { name: new RegExp(TITLE) })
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

    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
    const snapshot = await captureStableAria(page, '[data-missions-page]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(PAGE_EXPECTED, snapshot, MODE)
  }, 120_000)

  it.skipIf(MODE === 'record')('keeps the fixture inventory closed', async () => {
    await assertFixtureInventory(SNAPSHOT_DIR, ['page.expected.md'])
  })
})
