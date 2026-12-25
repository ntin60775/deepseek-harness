/**
 * WorkspaceBrowser spacing contract, asserted against the CSS text on disk:
 * row fills share the shell's trailing inset, the stable scrollbar counts
 * inside it, and flat, grouped, and search views keep their intended rhythm.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('../src/client/rows/WorkspaceBrowser.module.css', import.meta.url)), 'utf8')
const rowsCss = readFileSync(fileURLToPath(new URL('../src/client/rows/Rows.module.css', import.meta.url)), 'utf8')
const panelCss = readFileSync(fileURLToPath(new URL('../src/client/groups/SessionPanel.module.css', import.meta.url)), 'utf8')
const activeTabsCss = readFileSync(fileURLToPath(new URL('../src/client/groups/ActiveTabs.module.css', import.meta.url)), 'utf8')

/**
 * Declarations of one selector rule, keyed by property with whitespace collapsed.
 * Declaration order and trailing semicolons are normalized away.
 * @param selector - one exact selector, including a leading dot for local classes.
 * @returns the rule's declarations, or undefined when no such rule exists.
 */
function declarationsFrom(source: string, selector: string): Map<string, string> | undefined {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const found = new Map<string, string>()
  for (const [, selectorList = '', body = ''] of withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectorList.split(',').map(value => value.trim()).includes(selector)) continue
    for (const part of body.split(';')) {
      const colon = part.indexOf(':')
      if (colon === -1) continue
      found.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim().replace(/\s+/g, ' '))
    }
  }
  return found.size === 0 ? undefined : found
}

const declarations = (selector: string): Map<string, string> | undefined => declarationsFrom(css, selector)
const rowDeclarations = (selector: string): Map<string, string> | undefined => declarationsFrom(rowsCss, selector)

describe('WorkspaceBrowser.module.css list', () => {
  it('hides touch timestamps without hiding pending-interaction labels', () => {
    const touch = /@media \(hover: none\) \{([\s\S]*?)\n\}/.exec(rowsCss)?.[1]
    expect(touch).toContain('.sessionRow .timestamp')
    expect(touch).not.toMatch(/\.sessionRow(?:\.selected)? \.time[\s,{]/)
    expect(rowDeclarations('.sessionRow .pinnedAction')?.get('order')).toBe('-1')
  })

  const root = declarations('.root')
  const listArea = declarations('.listArea')
  const list = declarations('.list')

  const expandedListArea = declarations('.root:not(.rail) .listArea')

  it('scrolls the expanded list area as the section\'s own scroller while rows keep natural height', () => {
    expect(list?.get('overflow')).toBe('visible')
    expect(list?.get('overflow-y')).toBeUndefined()
    expect(list?.get('scrollbar-gutter')).toBeUndefined()
    expect(list?.get('padding-bottom')).toBe('16px')
    expect(listArea?.get('overflow')).toBe('visible')
    expect(expandedListArea?.get('display')).toBe('block')
    expect(expandedListArea?.get('overflow-x')).toBe('hidden')
    expect(expandedListArea?.get('overflow-y')).toBe('auto')
    expect(expandedListArea?.get('scrollbar-gutter')).toBe('stable')
    const expandedSeat = declarations('.root:not(.rail) .listSeat')
    expect(expandedSeat?.get('margin-left')).toBe('-4px')
    expect(expandedSeat?.get('margin-right')).toBe('calc(2px - var(--dsh-sidebar-inline-padding))')
    expect(expandedListArea?.get('margin-left')).toBeUndefined()
    expect(expandedListArea?.get('padding-left')).toBe('4px')
    expect(expandedListArea?.get('padding-right'))
      .toBe('max(0px, calc(var(--dsh-sidebar-inline-padding) - var(--dsh-scrollbar-width) - 2px))')
    expect(root?.get('padding-right')).toBeUndefined()
    expect(declarations('.rail .listArea')).toBeUndefined()
    expect(declarations('.list::-webkit-scrollbar')).toBeUndefined()
  })

  it('overlays Windows-style rail arrows without intercepting the native bar', () => {
    const controls = declarations('.railControls')
    expect(controls?.get('pointer-events')).toBe('none')
    expect(controls?.get('width')).toBe('var(--dsh-scrollbar-width)')
    expect(controls?.get('justify-content')).toBe('space-between')
    const arrow = declarations('.railArrow')
    expect(arrow?.get('pointer-events')).toBe('auto')
    expect(arrow?.get('height')).toBe('16px')
    expect(arrow?.get('width')).toBe('var(--dsh-scrollbar-width)')
    // Lit at rest, not only under the pointer.
    expect(arrow?.get('background')).toBe('var(--dsw-alias-button-elevated-fill)')
    expect(arrow?.get('color')).toBe('var(--dsw-alias-label-primary)')
    expect(declarations('.railArrow:disabled')?.get('background')).toBe('transparent')
  })

  it('keeps the list scrollable without a scroll-state handoff to the viewport', () => {
    expect(css).not.toContain('@container scroll-state')
    expect(expandedListArea?.get('overflow-y')).toBe('auto')
  })

  it('fills the column height left by the pinned navigation, also while searching', () => {
    expect(root?.get('position')).toBe('relative')
    expect(root?.get('flex')).toBe('1')
    expect(root?.get('min-height')).toBe('0')
    expect(declarations('.root:not(.rail)')).toBeUndefined()
    expect(css).not.toContain('100cqh')
    expect(declarations('.sectionHeader')?.get('background')).toBeUndefined()
    expect(root?.get('--workspace-toolbar-height')).toBe('36px')
    expect(root?.get('--workspace-toolbar-gap')).toBe('0px')
    expect(declarations('.sectionHeader')?.get('height')).toBe('var(--workspace-toolbar-height)')
    expect(declarations('.sectionHeader')?.get('margin-bottom')).toBe('var(--workspace-toolbar-gap)')
    expect(declarations('.searchExpanded')?.get('width')).toBe('100%')
    expect(declarations('.searchExpanded')?.get('margin-inline')).toBe('0')
  })

  it('keeps 2px between rows and 4px between workspace groups', () => {
    expect(declarations('.flatList > * + *')?.get('margin-top')).toBe('2px')
    expect(declarations(".searchTree > [role='treeitem'] + [role='treeitem']")?.get('margin-top')).toBe('2px')
    expect(declarations('.groupSection > * + *')?.get('margin-top')).toBe('2px')
    expect(declarations('.groupSection + .groupSection')?.get('margin-top')).toBe('4px')
  })

  it('draws drag targets as a leading chevron joined to the insertion line', () => {
    const listTopMarker = declarations('.listTopDropIndicator')
    const workspaceMarker = declarations('.workspaceDropBefore::before')
    const sessionMarker = rowDeclarations('.sessionRow.dropBefore::before')
    expect(listTopMarker?.get('top')).toBe('-8px')
    expect(listTopMarker?.get('left')).toBe('0')
    expect(listTopMarker?.get('right')).toBe('0')
    expect(workspaceMarker?.get('left')).toBe('0')
    expect(sessionMarker?.get('left')).toBe('calc(-1 * var(--dsh-sidebar-paint-inset))')
    expect(sessionMarker?.get('right')).toBe('calc(4px - var(--dsh-sidebar-paint-inset))')
    for (const marker of [listTopMarker, workspaceMarker, sessionMarker]) {
      expect(marker?.get('height')).toBe('12px')
      expect(marker?.get('background')).not.toContain('radial-gradient')
      expect(marker?.get('background')).toContain('55deg')
      expect(marker?.get('background')).toContain('125deg')
      expect(marker?.get('background')).toContain('calc(50% - 1px) calc(50% + 1px)')
      expect(marker?.get('background')).toContain('0 0 / 5px 7px')
      expect(marker?.get('background')).toContain('0 5px / 5px 7px')
      expect(marker?.get('background')).toContain('4px 5px / calc(100% - 4px) 2px')
    }
  })

  it('keeps the overflow control, search field, and row heights', () => {
    expect(declarations('.sessionOverflowButton')?.get('height')).toBe('28px')
    expect(declarations('.searchExpanded')?.get('height')).toBe('32px')
    expect(rowDeclarations('.projectRow')?.get('height')).toBe('32px')
    expect(rowDeclarations('.sessionRow')?.get('height')).toBe('32px')
    // One leading status cell for every session row, grouped or flat: the cell
    // hosts either the row's status dot or the leading seat, and it reserves its
    // own box, so the title's one shared margin below needs no per-view override.
    expect(rowDeclarations('.slot')?.get('width')).toBe('16px')
    expect(rowDeclarations('.slot')?.get('height')).toBe('20px')
    expect(rowDeclarations('.sessionRow .title')?.get('margin')).toBe('0 12px 0 var(--dsh-sidebar-label-gap)')
    expect(rowDeclarations('.searchResultRow')?.get('min-height')).toBe('48px')
    expect(rowDeclarations('.searchResultTitle')?.get('margin')).toBe('0 var(--dsh-sidebar-label-gap)')
    // Selected outranks hover: stronger fill plus the leading accent bar.
    expect(rowDeclarations('.sessionRow.selected')?.get('background-color'))
      .toBe('var(--dsw-alias-interactive-bg-active)')
    expect(rowDeclarations('.searchResultRow.selected')?.get('background-color'))
      .toBe('var(--dsw-alias-interactive-bg-active)')
    expect(rowDeclarations('.selectedBar')?.get('width')).toBe('3px')
    expect(rowDeclarations('.selectedBar')?.get('background'))
      .toBe('var(--dsw-alias-state-business-primary)')
  })

  it('shares action spacing and inset backgrounds without moving the title column', () => {
    for (const selector of ['.projectRow', '.sessionRow']) {
      expect(rowDeclarations(selector)?.get('padding')).toBe('0 8px')
      expect(rowDeclarations(selector)?.get('background-clip')).toBe('padding-box')
      expect(rowDeclarations(selector)?.get('border-inline')).toBe('var(--dsh-sidebar-paint-inset) solid transparent')
    }
    expect(rowDeclarations('.rowActions')?.get('gap')).toBe('12px')
    expect(rowDeclarations('.iconButton')?.get('width')).toBe('24px')
    expect(rowDeclarations('.time')?.get('margin-inline-end')).toBe('-1px')
    expect(declarations('.sectionLabel')?.get('left')).toBe('-1px')
    expect(declarations('.sectionHeader')?.get('padding-left')).toBe('var(--dsh-sidebar-row-padding)')
  })

  it('extends native row action targets while retaining the compact layout footprint', () => {
    const button = rowDeclarations('.iconButton')
    expect(button?.get('width')).toBe('24px')
    expect(button?.get('height')).toBe('24px')
    expect(button?.get('margin')).toBe('-4px')
    expect(button?.get('background')).toBe('transparent')
    expect(rowDeclarations('.iconButton::after')).toBeUndefined()
    expect(rowDeclarations('.iconButton:focus-visible')?.get('outline-offset')).toBe('-2px')
  })

  it('enables header spacing transitions only for search gestures in wide layout', () => {
    expect(declarations('.root:not(.rail) .sectionHeader')?.get('transition')).toBeUndefined()
    const selector = '.root:not(.rail) .sectionHeader.searchSpacingMotion'
    const [ordinary = '', reduced = ''] = css.split('@media (prefers-reduced-motion: reduce)')
    expect(declarationsFrom(ordinary, selector)?.get('transition'))
      .toBe('margin-right 180ms var(--ds-ease-in-out), padding-inline 180ms var(--ds-ease-in-out), gap 180ms var(--ds-ease-in-out)')
    expect(declarationsFrom(reduced, selector)?.get('transition')).toBe('none')
  })

  it('aligns the expanded search field without changing list scroll ownership', () => {
    const header = declarations('.root:not(.rail) .sectionHeader:has(.searchExpanded)')
    expect(header?.get('margin-right')).toBe('0')
    expect(header?.get('padding-inline')).toBe('calc(var(--dsh-sidebar-paint-inset) + 1px)')
    expect(header?.get('gap')).toBe('0')
    expect(declarations('.root:not(.rail) .sectionHeader:not(:has(.searchExpanded))')?.get('padding-right')).toBe('1px')
    expect(declarations('.root:not(.rail) .sectionHeader:not(:has(.searchExpanded))')?.get('margin-right')).toBe('-4px')
    expect(declarations('.searchExpanded')?.get('width')).toBe('100%')
    expect(declarations('.searchExpanded')?.get('margin-inline')).toBe('0')
    expect(declarations('.searchExpanded .searchButton')?.get('height')).toBe('32px')
    expect(declarations('.sectionHeader .wide.sectionLabelHidden')?.get('margin-right')).toBe('0')
    expect(declarations('.list')?.get('overflow')).toBe('visible')
    expect(declarations('.listArea')?.get('min-height')).toBe('0')
  })

  it('marquees a clipped session title on row hover', () => {
    // The shared MarqueeText animates the travel and fades the clipping
    // edges; the row's stylesheet sizes the cell and keeps it unclipped on hover.
    expect(rowDeclarations('.sessionRow .title')?.get('flex')).toBe('1')
    expect(rowDeclarations('.sessionRow:hover .title')?.get('text-overflow')).toBe('clip')
  })

  it('pins both rail controls to the shared left anchor during the column slide', () => {
    expect(declarations('.rail .sectionHeader')?.get('justify-content')).toBe('flex-start')
    expect(declarations('.rail .iconButton')?.get('width')).toBe('36px')
    expect(declarations('.rail .search')?.get('width')).toBe('36px')
  })

  it('keeps the Session quick actions visible on every row instead of revealing them on hover', () => {
    const actions = declarationsFrom(panelCss, '.rowActions')
    expect(actions?.get('display')).toBe('inline-flex')
    expect(panelCss).not.toMatch(/\.row:hover\s+\.rowActions/)
    expect(panelCss).not.toMatch(/\.row\.menuOpen\s+\.rowActions/)
  })

  it('enlarges the Session panel action strip and marks the delete glyph', () => {
    const actions = declarationsFrom(panelCss, '.rowActions')
    expect(actions?.get('gap')).toBe('6px')
    expect(actions?.get('height')).toBe('32px')
    const button = declarationsFrom(panelCss, '.rowActions button')
    expect(button?.get('width')).toBe('28px')
    expect(button?.get('height')).toBe('28px')
    expect(declarationsFrom(panelCss, '.rowActions button > svg')?.get('width')).toBe('16px')
    expect(declarationsFrom(panelCss, '.rowActions button[data-context-menu-trigger] > svg')?.get('width'))
      .toBe('18px')
    expect(declarationsFrom(panelCss, '.rowActions button[data-delete-action]')?.get('color'))
      .toBe('var(--dsw-alias-state-error-primary)')
    expect(rowDeclarations('.deleteAction')?.get('color')).toBe('var(--dsw-alias-state-error-primary)')
  })

  it('lets the Session panel width follow the dragged preference and expose its edge handle', () => {
    expect(declarationsFrom(panelCss, '.panel')?.get('width')).toBe('min(320px, 100%)')
    expect(declarationsFrom(panelCss, '.panel')?.get('max-width')).toBe('100%')
    const handle = declarationsFrom(panelCss, '.resizeHandle')
    expect(handle?.get('position')).toBe('absolute')
    expect(handle?.get('cursor')).toBe('col-resize')
  })

  // spec: docs/plans/session-tabs.md (Г3)
  // spec: docs/plans/session-tabs-management.md (Г1)
  it('keeps the open-session tab strip at 60px with a horizontally scrollable 220px card row', () => {
    expect(declarationsFrom(activeTabsCss, '.strip')?.get('height')).toBe('60px')
    expect(declarationsFrom(activeTabsCss, '.strip')?.get('padding'))
      .toBe('2px 10px 2px max(12px, var(--dsh-frame-leading-clearance, 0px))')
    const tabs = declarationsFrom(activeTabsCss, '.tabs')
    expect(tabs?.get('display')).toBe('flex')
    expect(tabs?.get('overflow-x')).toBe('auto')
    expect(tabs?.get('min-width')).toBe('0')
    expect(tabs?.get('scrollbar-width')).toBe('none')
    expect(declarationsFrom(activeTabsCss, '.tab')?.get('flex')).toBe('none')
    expect(declarationsFrom(activeTabsCss, '.tab')?.get('width')).toBe('220px')
    expect(declarationsFrom(activeTabsCss, '.tab')?.get('max-width')).toBeUndefined()
    expect(declarationsFrom(activeTabsCss, '.tab')?.get('height')).toBe('55px')
  })

  // spec: docs/plans/session-tabs-management.md (Г1, Г2)
  it('separates the card close button and action container and reveals actions on hover or focus', () => {
    const tab = declarationsFrom(activeTabsCss, '.tab')
    expect(tab?.get('position')).toBe('relative')
    const head = declarationsFrom(activeTabsCss, '.head')
    expect(head?.get('padding-right')).toBe('22px')
    const close = declarationsFrom(activeTabsCss, '.close')
    expect(close?.get('position')).toBe('absolute')
    expect(close?.get('top')).toBe('2px')
    expect(close?.get('right')).toBe('3px')
    expect(close?.get('width')).toBe('20px')
    expect(close?.get('height')).toBe('20px')
    const actions = declarationsFrom(activeTabsCss, '[data-tab-actions]')
    expect(actions?.get('position')).toBe('absolute')
    expect(actions?.get('bottom')).toBe('3px')
    expect(actions?.get('right')).toBe('3px')
    expect(actions?.get('height')).toBe('20px')
    expect(actions?.get('display')).toBe('flex')
    expect(actions?.get('gap')).toBe('2px')
    expect(actions?.get('visibility')).toBe('hidden')
    expect(actions?.get('pointer-events')).toBe('none')
    const actionButton = declarationsFrom(activeTabsCss, '[data-tab-actions] button')
    expect(actionButton?.get('width')).toBe('20px')
    expect(actionButton?.get('height')).toBe('20px')
    expect(declarationsFrom(activeTabsCss, '[data-tab-actions] button[data-context-menu-trigger]')?.get('width'))
      .toBe('20px')
    expect(declarationsFrom(activeTabsCss, '[data-tab-actions] button[data-context-menu-trigger]')?.get('height'))
      .toBe('20px')
    expect(declarationsFrom(activeTabsCss, '[data-tab-actions] button[data-context-menu-trigger] > svg')?.get('width'))
      .toBe('14px')
    expect(declarationsFrom(activeTabsCss, '[data-tab-actions] button[data-delete-action]')?.get('color'))
      .toBe('var(--dsw-alias-state-error-primary)')
    expect(declarationsFrom(activeTabsCss, '.tab:hover [data-tab-actions]')?.get('visibility')).toBe('visible')
    expect(declarationsFrom(activeTabsCss, '.tab:focus-within [data-tab-actions]')?.get('visibility')).toBe('visible')
    expect(declarationsFrom(activeTabsCss, '.tab:has([data-tab-actions]):hover .meta')?.get('padding-right')).toBe('68px')
    expect(declarationsFrom(activeTabsCss, '.tab:has([data-tab-actions]):focus-within .meta')?.get('padding-right')).toBe('68px')
    expect(declarationsFrom(activeTabsCss, '.tab:has([data-tab-actions]):hover .updated')?.get('display')).toBe('none')
    expect(declarationsFrom(activeTabsCss, '.tab:has([data-tab-actions]):focus-within .updated')?.get('display')).toBe('none')
    expect(declarationsFrom(activeTabsCss, '.tab:has([data-tab-actions]):hover .separator')?.get('display')).toBe('none')
    expect(declarationsFrom(activeTabsCss, '.tab:has([data-tab-actions]):focus-within .separator')?.get('display')).toBe('none')
  })
})
