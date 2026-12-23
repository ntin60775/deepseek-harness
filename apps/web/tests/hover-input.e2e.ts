/** Pointer, keyboard, and resize behavior in the assembled client. */
import { fileURLToPath } from 'node:url'
import { chromium, type Locator } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { launchWebScaffold, seedSession, watchConsole } from './scaffold.ts'
import { createChatScrollFixture } from './chat-scroll-fixture.ts'
import { closeWorkspaceSessionPanel, connectFreshWorkspace, saveFailureShot, sidebarSearchResults } from './support.ts'

it.each([false, true])('shows the new-session shortcut on keyboard focus with touch=%s', async (hasTouch) => {
  const scaffold = await launchWebScaffold()
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch, locale: 'en-US' })
  await context.addInitScript(() => { Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }) })
  const page = await context.newPage()
  onTestFailed(() => saveFailureShot(page, `new-session-focus-${String(hasTouch)}`))
  await page.goto(scaffold.authenticatedUrl)
  const button = page.getByRole('button', { name: 'New session', exact: true }).filter({ has: page.locator('kbd') })
  await button.waitFor()
  const shortcut = button.locator('[class*="newSessionShortcut"]')
  const mask = button.locator('[class*="newSessionLabelMask"]')
  const opacity = () => shortcut.evaluate(element => getComputedStyle(element).opacity)
  const maskImage = () => mask.evaluate(element => getComputedStyle(element).maskImage)
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(hasTouch)
  expect(await opacity()).toBe('0')
  expect(await maskImage()).toBe('none')
  await button.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await button.evaluate(element => element === document.activeElement && element.matches(':focus-visible'))).toBe(true)
  expect(await opacity()).toBe('1')
  expect(await maskImage()).not.toBe('none')
  await page.keyboard.press('Tab')
  expect(await opacity()).toBe('0')
  expect(await maskImage()).toBe('none')
  if (hasTouch) {
    await button.tap()
    expect(await button.evaluate(element => element.matches(':focus-visible'))).toBe(false)
    expect(await opacity()).toBe('0')
    expect(await maskImage()).toBe('none')
  } else {
    await button.hover()
    expect(await opacity()).toBe('1')
    expect(await maskImage()).not.toBe('none')
  }
})

it.each([false, true])('keeps workspace and archived session actions reachable with touch=%s', async (hasTouch) => {
  const scaffold = await launchWebScaffold()
  onTestFinished(() => scaffold.close())
  const fixture = await createChatScrollFixture({ markerPrefix: 'ROW_ACTIONS', title: 'Archived row actions', turns: 1 })
  const id = await seedSession(scaffold, fixture.log, 'row-actions')
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, hasTouch, locale: 'en-US' })
  await page.addInitScript(() => { Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }) })
  onTestFailed(() => saveFailureShot(page, `row-actions-${String(hasTouch)}`))
  const activate = async (target: Locator) => {
    if (hasTouch) await target.tap()
    else await target.click()
  }
  const openFixture = async () => {
    await activate(page.getByRole('button', { name: 'Search sessions', exact: true }))
    await page.getByRole('textbox', { name: 'Search sessions', exact: true }).fill(fixture.markers.user(1))
    await activate(sidebarSearchResults(page))
    await expect.poll(() => row.getAttribute('aria-selected')).toBe('true')
  }
  const row = page.locator(`[data-workspace-session-panel] [data-row-key="session:${id}"]`)
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspace(page, scaffold.workspaceCwd)
  await openFixture()
  const card = page.locator('[data-groups-scroll] [data-space-id]:not([data-session-id])').filter({ hasText: 'workspace' }).first()
  const workspaceActions = card.getByRole('button', { name: 'Workspace actions for workspace', exact: true })
  await page.mouse.move(0, 0)
  expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(hasTouch)
  const actionsOpacity = () => workspaceActions.evaluate((element) => {
    let opacity = 1
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity)
      if (node.hasAttribute('data-space-id')) break
    }
    return opacity
  })
  expect(await actionsOpacity()).toBe(hasTouch ? 1 : 0)
  if (!hasTouch) {
    await card.hover()
    await expect.poll(actionsOpacity).toBe(1)
  }
  await activate(workspaceActions)
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).waitFor()
  await page.locator('[data-workspace-session-panel] header').click({ position: { x: 20, y: 10 } })
  await page.getByRole('menu').waitFor({ state: 'detached' })
  if (!hasTouch) await card.hover()
  await activate(workspaceActions)
  await page.getByRole('menuitem', { name: 'New session', exact: true }).click()
  await expect.poll(() => row.getAttribute('aria-selected')).not.toBe('true')
  await openFixture()
  const actions = row.getByRole('button', { name: /^Session actions for / })
  await activate(actions)
  const archive = page.getByRole('menuitem', { name: 'Archive session', exact: true })
  const shortcut = archive.locator('[aria-hidden="true"]').filter({ has: page.locator('kbd') })
  await archive.waitFor()
  expect(await shortcut.count()).toBe(1)
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(hasTouch)
  expect(await shortcut.isVisible()).toBe(!hasTouch)
  await activate(archive)
  await row.waitFor({ state: 'detached' })
  const panel = page.locator('[data-workspace-session-panel]')
  await activate(panel.getByRole('button', { name: /^Archive \d+$/ }).first())
  const archivedRow = panel.locator(`[data-row-key="session:${id}"]`)
  await archivedRow.waitFor()
  await activate(archivedRow.getByRole('button', { name: /^Session actions for / }))
  await page.getByRole('menuitem', { name: 'Unarchive session', exact: true }).waitFor()
  await activate(page.getByRole('menuitem', { name: 'Unarchive session', exact: true }))
  await expect.poll(() => scaffold.ctx.workspaceRegistry.archivedSessionIds.includes(id)).toBe(false)
  await archivedRow.waitFor({ state: 'detached' })
  await activate(panel.getByRole('button', { name: 'Back to sessions', exact: true }))
  await row.waitFor()
  await activate(row)
  await expect.poll(() => row.getAttribute('aria-selected')).toBe('true')
})

it.each([false, true])('keeps actions and focus usable with touch=%s across layout widths', async (hasTouch) => {
  const scaffold = await launchWebScaffold()
  onTestFinished(() => scaffold.close())
  const fixture = await createChatScrollFixture({ markerPrefix: 'HOVER', title: 'Hover input', turns: 1 })
  const id = await seedSession(scaffold, fixture.log, 'hover-input')
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 }, hasTouch, locale: 'en-US', timezoneId: 'Asia/Shanghai',
  })
  const page = await context.newPage()
  const consoleWatch = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, `hover-input-${String(hasTouch)}`))
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspace(page, scaffold.workspaceCwd)
  expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(!hasTouch)

  const openFixture = async () => {
    await page.getByRole('button', { name: 'Search sessions' }).click()
    await page.getByRole('textbox', { name: 'Search sessions', exact: true }).fill(fixture.markers.user(1))
    const result = sidebarSearchResults(page)
    await expect.poll(() => result.count()).toBe(1)
    await result.click()
    await page.getByText(fixture.markers.assistant(1), { exact: false }).last().waitFor()
  }
  await openFixture()
  const row = page.locator(`[data-row-key="session:${id}"]`)
  await row.waitFor({ state: 'visible' })
  expect(await row.getAttribute('aria-selected')).toBe('true')
  const copy = page.locator('[data-clock="end"] > button').first()
  const background = () => copy.evaluate(element => getComputedStyle(element).backgroundColor)
  await page.mouse.move(0, 0)
  const resting = await background()

  await page.keyboard.press('Tab')
  await copy.focus()
  expect(await copy.evaluate(element => element.matches(':focus-visible'))).toBe(true)
  await row.focus()
  expect(await row.evaluate(element => document.activeElement === element)).toBe(true)
  await page.keyboard.press('Enter')
  expect(await row.getAttribute('aria-selected')).toBe('true')

  await closeWorkspaceSessionPanel(page)
  if (hasTouch) {
    await copy.tap()
    expect(await background()).toBe(resting)
    expect(await page.getByRole('tooltip').count()).toBe(0)
    await openFixture()
    expect(await row.getAttribute('aria-selected')).toBe('true')
    await closeWorkspaceSessionPanel(page)
  } else {
    await copy.hover()
    await expect.poll(background).not.toBe(resting)
    await page.mouse.move(0, 0)
    await expect.poll(background).toBe(resting)
    await page.keyboard.press('Tab')
  }

  const image = fileURLToPath(new URL('../../../snapshots/session/read-image/workspace/red.png', import.meta.url))
  await page.locator('input[type="file"]').setInputFiles(image)
  const remove = page.getByRole('button', { name: 'Remove image red.png', exact: true })
  await remove.waitFor({ state: 'visible' })
  if (hasTouch) {
    expect(await remove.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
    await remove.tap()
  } else {
    await remove.focus()
    await expect.poll(() => remove.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
    await page.keyboard.press('Enter')
  }
  await remove.waitFor({ state: 'detached' })

  const input = page.locator('[data-composer-input]')
  await input.fill('keep this draft')
  await input.press('Home')
  await input.press('Shift+End')
  const element = await input.elementHandle()
  const selection = () => input.evaluate(node => ({
    focused: document.activeElement === node,
    text: node.textContent,
    selected: window.getSelection()?.toString(),
  }))
  const before = await selection()
  expect(before.focused).toBe(true)
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await element!.evaluate(node => node.isConnected)).toBe(true)
    expect(await selection()).toEqual(before)
  }

  await page.getByRole('button', { name: 'Open right sidebar', exact: true }).click()
  const panel = page.locator('[data-sidebar-right-panel][data-sidebar-right-open]')
  await panel.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await panel.locator('[data-dockkit-split-button]').click()
  await expect.poll(() => panel.locator('[data-dockkit-pane]').count()).toBe(2)
  await page.mouse.move(0, 0)
  await page.keyboard.press('Escape')
  await page.getByRole('tooltip').waitFor({ state: 'detached' })
  const blockedSplit = panel.locator('[data-dockkit-split-button]').last()
  expect(await blockedSplit.isDisabled()).toBe(true)
  if (hasTouch) {
    expect(await blockedSplit.isVisible()).toBe(false)
    expect(await page.getByRole('tooltip').count()).toBe(0)
  } else {
    const hit = await blockedSplit.evaluate((button) => {
      const bounds = button.getBoundingClientRect()
      const x = bounds.x + bounds.width / 2
      const y = bounds.y + bounds.height / 2
      const target = document.elementFromPoint(x, y)
      return { x, y, wrapperReceivesInput: target === button.parentElement, cursor: target && getComputedStyle(target).cursor }
    })
    expect(hit.wrapperReceivesInput).toBe(true)
    expect(['auto', 'default']).toContain(hit.cursor)
    // Coordinate input exercises CSS hit testing over the disabled button itself.
    await page.mouse.click(hit.x, hit.y)
    await page.getByRole('tooltip').filter({ hasText: 'Two panes is the limit' }).waitFor()
  }
  expect(await panel.locator('[data-dockkit-pane]').count()).toBe(2)
  expect(consoleWatch.pageErrors).toEqual([])
})
