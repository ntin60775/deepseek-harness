/** The documented profile patch disables the shipped mermaid row and restores the code block. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { launchWebScaffold, seedSession, watchConsole, type WebScaffold } from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const SNAPSHOT_DIR = fileURLToPath(new URL('../../../snapshots/web/mermaid-fence', import.meta.url))
const OVERLAY = fileURLToPath(new URL('./mermaid-opt-out.overlay.yml', import.meta.url))
const DIAGRAM_NAME = 'Mermaid diagram'

describe('web e2e: mermaid opt-out', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({ extraOverlayPath: OVERLAY })
    await seedSession(scaffold, await readFile(join(SNAPSHOT_DIR, 'session.v4.jsonl'), 'utf8'), 'mermaid-opt-out')
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.locator('[role="treeitem"]').first().click()
    await page.locator('[role="treeitem"]').nth(1).click()
    // The opt-out guard: the documented `disabled: true` row keeps the fence a code block.
    await page.locator('pre').filter({ hasText: 'flowchart LR' }).first().waitFor({ timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('keeps the fence a code block when the profile disables the row', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-mermaid-opt-out'))
    expect(await page.locator('[data-mermaid-card]').count()).toBe(0)
    expect(await page.getByRole('img', { name: DIAGRAM_NAME }).count()).toBe(0)
    expect(tripwire.pageErrors).toEqual([])
  })
})
