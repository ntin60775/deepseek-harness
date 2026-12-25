// @vitest-environment jsdom
/**
 * Open-session tab strip component behavior and card geometry.
 * spec: docs/plans/session-tabs.md (Г3)
 * spec: docs/plans/session-tabs-management.md (Г1, Г4, Г6)
 * invariant: the main.tabs strip is always mounted at 60px with a 2px block
 * inset and 55px cards, and shows open visible Sessions in their current saved
 * `openTabs` order: open order by default, changed only by an explicit manual
 * reorder and never by activity or time; tabs live until closed, and switching
 * a tab never opens the session panel, with group-colored two-line cards and a
 * 10px status dot without status pills.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { contextMenuHook, responsiveHooks, themeHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ContextMenuTarget, MenuPoint } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  GroupColor, GroupId, WorkspaceGroupsLayout, WorkspaceGroupsSnapshot, WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionPendingInteraction } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { ru as commonRu } from '@deepseek-ai/dsh-client-locale/src/locales/ru.ts'
import type { ActiveTabsProps } from '../src/client/contract/slots.ts'
import { ActiveTabs } from '../src/client/groups/ActiveTabs.tsx'
import { en, ru, zh } from '../src/client/locales.ts'

const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })
const t: ActiveTabsProps['t'] = makeTranslate(zh, commonZh)
const sid = (id: string) => id as SessionId
const wid = (id: string) => id as WorkspaceId
const gid = (id: string) => id as GroupId

let pointerCapture = { set: vi.fn(), release: vi.fn(), has: vi.fn(() => true) }
const pointerCaptureDescriptors = new Map<string, PropertyDescriptor | undefined>()
let restoreTabGeometry: (() => void) | undefined

afterEach(() => {
  restoreTabGeometry?.()
  restoreTabGeometry = undefined
  cleanup()
  for (const [name, descriptor] of pointerCaptureDescriptors) {
    if (descriptor === undefined) Reflect.deleteProperty(Element.prototype, name)
    else Object.defineProperty(Element.prototype, name, descriptor)
  }
  pointerCaptureDescriptors.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  localStorage.clear()
  const set = vi.fn()
  const release = vi.fn()
  const has = vi.fn(() => true)
  pointerCapture = { set, release, has }
  for (const [name, value] of [
    ['setPointerCapture', set],
    ['releasePointerCapture', release],
    ['hasPointerCapture', has],
  ] as const) {
    pointerCaptureDescriptors.set(name, Object.getOwnPropertyDescriptor(Element.prototype, name))
    Object.defineProperty(Element.prototype, name, { configurable: true, writable: true, value })
  }
})

const summary = (id: string, updatedAt: number, overrides: Partial<SessionSummary> = {}): SessionSummary => ({
  id: sid(id), title: id, displayTitle: id, running: false, blank: false, updatedAt,
  retainedBy: {}, ...overrides,
})
const sessionState = (
  items: readonly SessionSummary[],
  phase: SessionListState['phase'] = 'ready',
): SessionListState => ({
  ids: items.map(item => item.id),
  byId: Object.fromEntries(items.map(item => [item.id, item])),
  phase,
  projectionsBySession: {},
})
const workspace = (id: string, sessionIds: readonly string[], title = id): WorkspaceView => ({
  workspaceId: wid(id), path: `/projects/${id}`, title, sessionIds: sessionIds.map(sid),
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
})
const workspaceState = (
  items: readonly WorkspaceView[],
  archivedSessionIds: readonly string[] = [],
): WorkspaceSnapshot => ({
  items, archivedSessionIds: archivedSessionIds.map(sid), pinnedSessionIds: [],
  state: 'idle', phase: 'ready', error: null,
})
const groupsState = (layout: WorkspaceGroupsLayout): WorkspaceGroupsSnapshot => ({
  layout, state: 'idle', phase: 'ready', error: null,
})
const group = (id: string, workspaceIds: readonly string[], title = id, color: GroupColor = '#e08b46') => ({
  groupId: gid(id), title, color, workspaceIds: workspaceIds.map(wid),
})
const status = (overrides: Partial<SessionStatus> = {}): SessionStatus => ({
  running: false, pendingInteraction: undefined, completionUnread: false, completionFailed: false, ...overrides,
})
const pendingApproval = (id: SessionId) => ({ key: 'approval:1', kind: 'approval', sessionId: id }) as SessionPendingInteraction

/** Manual reorder callback the tab-drag slice adds to ActiveTabs; typed locally for the base proof. */
type DragActiveTabsProps = ActiveTabsProps & {
  reorderTabs: (nextOrder: readonly SessionId[]) => void
}

function mount(options: {
  workspaces?: WorkspaceView[]
  sessions?: SessionSummary[]
  statuses?: SessionStatusSnapshot
  layout?: WorkspaceGroupsLayout
  archived?: readonly string[]
  openTabs?: readonly string[]
  phase?: SessionListState['phase']
  translate?: ActiveTabsProps['t']
  menuAvailable?: boolean
  contextMenuOpen?: (target: ContextMenuTarget, point: MenuPoint, opener?: string) => void
  useSessionAccess?: ActiveTabsProps['useSessionAccess']
  shortcuts?: readonly ShortcutCatalogEntry[]
} = {}) {
  const sessions = createSnapshotStore<SessionListState>(sessionState(options.sessions ?? [], options.phase ?? 'ready'))
  const workspaces = createSnapshotStore<WorkspaceSnapshot>(workspaceState(options.workspaces ?? [], options.archived))
  const statuses = createSnapshotStore<SessionStatusSnapshot>(options.statuses ?? new Map())
  const groups = createSnapshotStore<WorkspaceGroupsSnapshot>(groupsState(options.layout ?? { groups: [], ungroupedWorkspaceIds: [] }))
  const openTabs = createSnapshotStore<readonly SessionId[]>((options.openTabs ?? []).map(sid))
  const shortcuts = createSnapshotStore<readonly ShortcutCatalogEntry[]>(options.shortcuts ?? [])
  const openSession = vi.fn()
  const selectSessionSpace = vi.fn()
  const closeTab = vi.fn()
  const archiveSession = vi.fn()
  const requestDeleteSession = vi.fn()
  const startSession = vi.fn()
  const reorderTabs = vi.fn()
  const factoryCalls: {
    name: string
    props: { target: ContextMenuTarget; label: string; size?: string; opener?: string }
  }[] = []
  const renderFactorySlot = ((
    name: string,
    props: { target: ContextMenuTarget; label: string; size?: string; opener?: string },
  ) => {
    factoryCalls.push({ name, props })
    if (name !== 'contextMenu.button' || options.menuAvailable === false) return null
    return (
      <button
        type="button"
        data-context-menu-trigger=""
        aria-label={props.label}
        onClick={() => { options.contextMenuOpen?.(props.target, { x: 10, y: 10 }, props.opener) }}
      >
        ⋯
      </button>
    )
  }) as ActiveTabsProps['renderFactorySlot']
  const props: DragActiveTabsProps = {
    useSessions: bindSnapshotSelector(sessions),
    useSessionStatus: bindSnapshotSelector(statuses),
    useWorkspaces: bindSnapshotSelector(workspaces),
    useWorkspaceGroups: bindSnapshotSelector(groups),
    useOpenTabs: bindSnapshotSelector(openTabs),
    useShortcuts: bindSnapshotSelector(shortcuts),
    ...allowAllAccess,
    ...options.useSessionAccess === undefined ? {} : { useSessionAccess: options.useSessionAccess },
    useSessionRetainInfo: () => undefined,
    usePanelInfo,
    useContextMenu: options.contextMenuOpen === undefined ? contextMenuHook() : contextMenuHook(options.contextMenuOpen),
    ...responsiveHooks(), ...themeHooks(),
    useResource,
    renderFactorySlot,
    openSession,
    selectSessionSpace,
    closeTab,
    archiveSession,
    requestDeleteSession,
    startSession,
    reorderTabs,
    t: options.translate ?? t,
  }
  const view = render(<ActiveTabs {...props} />)
  return {
    view, props, sessions, workspaces, statuses, groups, openTabs, shortcuts, openSession, selectSessionSpace, closeTab,
    archiveSession, requestDeleteSession, startSession, reorderTabs, factoryCalls,
  }
}

function tabIds(): (string | null)[] {
  return Array.from(document.querySelectorAll('[data-active-tab]')).map(el => el.getAttribute('data-session-id'))
}

function card(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-active-tab][data-session-id="${id}"]`)
  if (found === null) throw new Error(`missing tab card ${id}`)
  return found
}

function tabButton(id: string): HTMLElement {
  return within(card(id)).getByRole('tab')
}

const tabsCssSource = readFileSync(resolve(process.cwd(), 'packages/client/ui-workspace/src/client/groups/ActiveTabs.module.css'), 'utf8')

function cssRule(selector: string): Map<string, string> | undefined {
  const withoutComments = tabsCssSource.replace(/\/\*[\s\S]*?\*\//g, ' ')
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

/** One pointer event with client coordinates and pointer id for the tab gesture. */
function pointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
  init: { readonly pointerId: number; readonly clientX: number; readonly clientY: number; readonly button?: number },
): MouseEvent {
  const event = new MouseEvent(type, {
    bubbles: true, cancelable: true, clientX: init.clientX, clientY: init.clientY, button: init.button ?? 0,
  })
  Object.defineProperty(event, 'pointerId', { configurable: true, value: init.pointerId })
  return event
}

/** Card-to-card drag step from the real card width and `.tabs` gap in the stylesheet. */
function tabDragStep(): number {
  const width = Number.parseFloat(cssRule('.tab')?.get('width') ?? 'NaN')
  const gap = Number.parseFloat(cssRule('.tabs')?.get('gap') ?? 'NaN')
  return width + gap
}

function mountDraggable(ids: readonly string[]) {
  const mounted = mount({
    workspaces: [workspace('w', ids)],
    sessions: ids.map((id, index) => summary(id, ids.length - index)),
    openTabs: ids,
    layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
  })
  stubTabGeometry()
  return mounted
}

/** Deterministic card and strip geometry for gesture tests; restored after each test. */
function stubTabGeometry(): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect')
  const original = HTMLElement.prototype.getBoundingClientRect
  const step = tabDragStep()
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: function getBoundingClientRect(this: HTMLElement): DOMRect {
      if (!this.matches('[data-active-tab]')) return original.call(this)
      const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-active-tab]'))
      const index = cards.indexOf(this)
      const left = index < 0 ? 0 : index * step
      return {
        x: left, y: 0, left, top: 0, right: left + 220, bottom: 55, width: 220, height: 55,
        toJSON: () => ({}),
      } as DOMRect
    },
  })
  const container = document.querySelector<HTMLElement>('[data-active-tabs]')
  if (container !== null) {
    Object.defineProperty(container, 'clientWidth', {
      configurable: true,
      value: container.querySelectorAll('[data-active-tab]').length * step,
    })
  }
  restoreTabGeometry = () => {
    if (descriptor === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect')
    else Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', descriptor)
  }
}

function setStripGeometry(element: HTMLElement, widths: { clientWidth: number; scrollWidth: number }): void {
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: widths.clientWidth })
  Object.defineProperty(element, 'scrollWidth', { configurable: true, value: widths.scrollWidth })
}

function stubResizeObserver(): StubResizeObserver[] {
  const instances: StubResizeObserver[] = []
  class Stub implements ResizeObserver {
    readonly elements: Element[] = []
    readonly callback: ResizeObserverCallback
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
      instances.push(this)
    }
    observe(target: Element, _options?: ResizeObserverOptions): void { this.elements.push(target) }
    unobserve(): void {}
    disconnect(): void {}
  }
  vi.stubGlobal('ResizeObserver', Stub)
  return instances
}

interface StubResizeObserver extends ResizeObserver {
  readonly elements: Element[]
  readonly callback: ResizeObserverCallback
}

describe('Open session tab strip', () => {
  it('stays a 60px strip without caption before catalog readiness, then shows localized empty caption at ready with zero tabs', () => {
    const b = mount({ phase: 'pending', openTabs: ['restored-not-listed'] })
    expect(screen.getByRole('region', { name: t('tab.aria') })).toBeTruthy()
    expect(document.querySelector('[data-active-strip]')).toBeTruthy()
    expect(document.querySelector('[data-tab-empty]')).toBeNull()

    act(() => { b.sessions.set(sessionState([], 'ready')) })
    expect(document.querySelector('[data-tab-empty]')).not.toBeNull()
    cleanup()

    mount({ phase: 'ready', openTabs: [], translate: makeTranslate(ru, commonRu) })
    expect(screen.getByText('Нет открытых сессий')).toBeTruthy()
    expect(document.querySelector('[data-active-strip]')).not.toBeNull()
    cleanup()

    mount({ phase: 'ready', openTabs: [], translate: makeTranslate(en, commonEn) })
    expect(screen.getByText('No open sessions')).toBeTruthy()
  })

  it('keeps open visible tabs in insertion order after activity, updatedAt, and unseen active sessions change', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('second'), status({ running: true })],
      [sid('third'), status({ pendingInteraction: pendingApproval(sid('third')) })],
    ])
    const b = mount({
      workspaces: [workspace('w', ['first', 'second', 'third', 'hidden', 'arch'])],
      sessions: [
        summary('first', 1), summary('second', 100), summary('third', 50),
        summary('hidden', 200, { origin: 'subagent' }), summary('arch', 300),
        summary('unopened-running', 999, { running: true }),
      ],
      openTabs: ['first', 'second', 'third', 'hidden', 'arch'],
      archived: ['arch'],
      statuses,
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    expect(tabIds()).toEqual(['first', 'second', 'third'])

    act(() => {
      b.statuses.set(new Map([[sid('first'), status({ running: true })]]))
      b.sessions.set(sessionState([
        summary('first', 5000), summary('second', 2), summary('third', 3),
        summary('hidden', 200, { origin: 'subagent' }), summary('arch', 300),
        summary('unopened-running', 9999, { running: true }),
      ]))
    })
    expect(tabIds()).toEqual(['first', 'second', 'third'])
  })

  it('marks the active tab from mainView without mapping a hidden main session to an ancestor tab', () => {
    const b = mount({
      workspaces: [workspace('w', ['s1', 's2'])],
      sessions: [
        summary('s1', 2, { retainedBy: { mainView: 1 } }),
        summary('s2', 1),
      ],
      openTabs: ['s1', 's2'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    expect(tabButton('s1').getAttribute('aria-selected')).toBe('true')
    expect(tabButton('s1').getAttribute('aria-current')).toBe('page')
    expect(card('s1').getAttribute('data-selected')).toBe('true')
    expect(tabButton('s2').getAttribute('aria-selected')).toBe('false')

    act(() => {
      b.sessions.set(sessionState([
        summary('s1', 2),
        summary('s2', 1),
        summary('sub', 3, { origin: 'subagent', parentId: sid('s1'), retainedBy: { mainView: 1 } }),
      ]))
    })
    expect(tabIds()).toEqual(['s1', 's2'])
    expect(card('s1').getAttribute('data-selected')).toBeNull()
    expect(tabButton('s1').getAttribute('aria-selected')).toBe('false')
    expect(tabButton('s2').getAttribute('aria-selected')).toBe('false')
  })

  it('colors borders and active line inputs by group color, reserved No group, and loose #8f7f6a', () => {
    mount({
      workspaces: [workspace('w1', ['s1']), workspace('w2', ['s2'])],
      sessions: [summary('s1', 3), summary('s2', 2), summary('s3', 1)],
      openTabs: ['s1', 's2', 's3'],
      layout: {
        groups: [group('g1', ['w1'], 'Alpha', '#4fb3a5')],
        ungroupedWorkspaceIds: [wid('w2')],
      },
    })
    const gc = (id: string): string => card(id).style.getPropertyValue('--gc')
    expect(gc('s1')).toBe('#4fb3a5')
    expect(gc('s2')).toBe('#6e6e76')
    expect(gc('s3')).toBe('#8f7f6a')
    expect(cssRule('.tab')?.get('border')).toBe('1.5px solid var(--gc)')
    expect(cssRule('.tabSelected')?.get('box-shadow')).toBe(
      'inset 0 -3px 0 light-dark(color-mix(in srgb, var(--gc) 55%, black), color-mix(in srgb, var(--gc) 55%, white))',
    )
  })

  it('renders two rows with a theme-colored 10px status dot and no status pill, keeping full status in tooltip', () => {
    const now = Date.now()
    const statuses: SessionStatusSnapshot = new Map([
      [sid('wait'), status({ pendingInteraction: pendingApproval(sid('wait')) })],
      [sid('run'), status({ running: true })],
      [sid('idle'), status()],
    ])
    mount({
      workspaces: [workspace('a', ['wait', 'run', 'idle'], 'Alpha workspace')],
      sessions: [
        summary('wait', now - 5 * 60_000, { title: 'Review task' }),
        summary('run', now - 60_000, { title: 'Build task' }),
        summary('idle', now - 10_000, { title: 'Quiet task' }),
        summary('orphan', now - 1_000, { title: 'Orphan task' }),
      ],
      openTabs: ['wait', 'run', 'idle', 'orphan'],
      statuses,
      layout: { groups: [group('g1', ['a'], 'Alpha')], ungroupedWorkspaceIds: [] },
    })
    const expectedDots: Record<string, string> = { wait: 'waiting', run: 'running', idle: 'idle', orphan: 'idle' }
    for (const [id, dotState] of Object.entries(expectedDots)) {
      const main = tabButton(id)
      expect(main.childElementCount).toBe(2)
      expect(card(id).querySelector('[data-status]')?.getAttribute('data-status')).toBe(dotState)
    }

    const wait = card('wait')
    expect(wait.textContent).toContain('Review task')
    expect(wait.textContent).toContain('Alpha workspace')
    expect(wait.textContent).toContain('更新于')
    expect(wait.textContent).not.toContain('等待输入')
    expect(wait.textContent).not.toContain('等待审批')
    expect(tabButton('run').textContent).not.toContain('进行中')
    expect(tabButton('idle').textContent).not.toContain('空闲')

    expect(card('orphan').textContent).toContain('未分组')
    expect(tabButton('wait').getAttribute('title')).toContain('等待输入')
    expect(tabButton('wait').getAttribute('title')).toContain('等待审批')
    expect(tabButton('wait').getAttribute('title')).toContain('更新于')
    expect(tabButton('run').getAttribute('title')).toContain('进行中')
    expect(tabButton('idle').getAttribute('title')).toContain('空闲')

    expect(cssRule('.statusDot')?.get('width')).toBe('10px')
    expect(cssRule('.statusDot')?.get('height')).toBe('10px')
    expect(cssRule('.statusDot')?.get('background')).toBe('var(--dsw-alias-state-idle-primary)')
    expect(cssRule(".statusDot[data-status='running']")?.get('background')).toBe('var(--dsw-alias-state-business-primary)')
    expect(cssRule(".statusDot[data-status='waiting']")?.get('background')).toBe('var(--dsw-alias-state-warn-primary)')
    expect(cssRule('.pill')).toBeUndefined()
    expect(cssRule('.pillRunning')).toBeUndefined()
    expect(cssRule('.pillWaiting')).toBeUndefined()
  })

  it('pins the invariant strip and card geometry in CSS: 60px strip, 2px block padding, 55px card, hidden scrollbar, active treatment', () => {
    expect(cssRule('.strip')?.get('height')).toBe('60px')
    expect(cssRule('.strip')?.get('padding')).toBe('2px 10px 2px max(12px, var(--dsh-frame-leading-clearance, 0px))')
    expect(cssRule('.tabs')?.get('overflow-x')).toBe('auto')
    expect(cssRule('.tabs')?.get('scrollbar-width')).toBe('none')
    expect(cssRule('.tabs::-webkit-scrollbar')?.get('display')).toBe('none')
    // A long title must not raise the flex item's automatic minimum above the
    // fixed card width and stretch one card over its neighbours.
    expect(cssRule('.tab')?.get('min-width')).toBe('0')
    expect(cssRule('.tab')?.get('height')).toBe('55px')
    expect(cssRule('.tab')?.get('opacity')).toBe('0.82')
    expect(cssRule('.tabSelected')?.get('opacity')).toBe('1')
    expect(cssRule('.tabSelected')?.get('background')).toBe('var(--dsw-alias-interactive-bg-hover-solid)')
    expect(cssRule('.tabSelected .title')?.get('color')).toBe('light-dark(var(--dsw-alias-label-primary), var(--dsw-alias-label-on-color))')
    expect(cssRule('.close')?.get('width')).toBe('20px')
    expect(cssRule('.close')?.get('height')).toBe('20px')
    expect(cssRule('.empty')).toBeDefined()
  })

  // spec: docs/plans/session-tabs-management.md (Г1)
  it('pins the fixed 220px card width in CSS with no max-width cap', () => {
    expect(cssRule('.tab')?.get('flex')).toBe('none')
    expect(cssRule('.tab')?.get('width')).toBe('220px')
    expect(cssRule('.tab')?.get('max-width')).toBeUndefined()
  })

  // invariant: closing a tab removes only its open-tab record and never archives or deletes its Session.
  it('closes a tab from its localized keyboard button and middle mouse click without activating it', () => {
    const b = mount({
      workspaces: [workspace('w', ['s1', 's2'])],
      sessions: [summary('s1', 2, { title: 'First title' }), summary('s2', 1, { title: 'Second title' })],
      openTabs: ['s1', 's2'],
      translate: makeTranslate(ru, commonRu),
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    const closeS1 = within(card('s1')).getByRole('button', { name: 'Закрыть сессию First title' })
    expect(closeS1.tagName).toBe('BUTTON')
    expect(closeS1.getAttribute('type')).toBe('button')
    fireEvent.click(closeS1)
    expect(b.closeTab).toHaveBeenCalledExactlyOnceWith(sid('s1'))
    expect(b.openSession).not.toHaveBeenCalled()

    fireEvent(card('s2'), new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }))
    expect(b.closeTab).toHaveBeenLastCalledWith(sid('s2'))
    expect(b.closeTab).toHaveBeenCalledTimes(2)

    fireEvent(card('s2'), new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 0 }))
    expect(b.closeTab).toHaveBeenCalledTimes(2)
    expect(b.openSession).not.toHaveBeenCalled()
  })

  it('switches Session on click and Arrow/Home/End/Enter/Space without touching panel visibility, and scrolls active into view', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    const scrolled: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: function scrollIntoView(this: Element) { scrolled.push(this) },
    })
    try {
      const b = mount({
        workspaces: [workspace('w', ['s1', 's2', 's3'])],
        sessions: [
          summary('s1', 3, { retainedBy: { mainView: 1 } }),
          summary('s2', 2),
          summary('s3', 1),
        ],
        openTabs: ['s1', 's2', 's3'],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      })
      expect(scrolled.at(-1)?.closest('[data-active-tab]')).toBe(card('s1'))

      fireEvent.click(tabButton('s2'))
      expect(b.openSession).toHaveBeenLastCalledWith('s2')
      expect(b.selectSessionSpace).toHaveBeenLastCalledWith('w')
      expect(b.closeTab).not.toHaveBeenCalled()

      const t1 = tabButton('s1')
      const t2 = tabButton('s2')
      const t3 = tabButton('s3')
      fireEvent.keyDown(t2, { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(t1)
      fireEvent.keyDown(t1, { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(t3)
      fireEvent.keyDown(t3, { key: 'ArrowRight' })
      expect(document.activeElement).toBe(t1)
      fireEvent.keyDown(t1, { key: 'End' })
      expect(document.activeElement).toBe(t3)
      fireEvent.keyDown(t3, { key: 'Home' })
      expect(document.activeElement).toBe(t1)

      fireEvent.keyDown(t2, { key: 'Enter' })
      expect(b.openSession).toHaveBeenLastCalledWith('s2')
      fireEvent.keyDown(t3, { key: ' ' })
      expect(b.openSession).toHaveBeenLastCalledWith('s3')
      expect(b.selectSessionSpace).toHaveBeenLastCalledWith('w')

      act(() => {
        b.sessions.set(sessionState([
          summary('s1', 3),
          summary('s2', 2, { retainedBy: { mainView: 1 } }),
          summary('s3', 1),
        ]))
      })
      expect(scrolled.at(-1)?.closest('[data-active-tab]')).toBe(card('s2'))
      // The whole card scrolls so its close button cannot stay clipped off-screen.
      expect(scrolled.at(-1)?.hasAttribute('data-active-tab')).toBe(true)
    } finally {
      if (original === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
      else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original)
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г1)
  it('renders the main selection button, the separate close button, and the action container without nested buttons', () => {
    mount({
      workspaces: [workspace('w', ['s1', 'blank'])],
      sessions: [
        summary('s1', 2, { title: 'First title' }),
        summary('blank', 1, { title: '', blank: true }),
      ],
      openTabs: ['s1', 'blank'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    const normal = card('s1')
    const main = tabButton('s1')
    expect(normal.querySelector('button button')).toBeNull()
    expect(main.querySelector('[data-tab-close]')).toBeNull()
    expect(main.querySelector('[data-tab-actions]')).toBeNull()
    const close = normal.querySelector<HTMLElement>('[data-tab-close]')
    expect(close?.parentElement).toBe(normal)
    expect(normal.querySelector('[data-tab-close] [data-tab-actions]')).toBeNull()
    const actions = normal.querySelector<HTMLElement>('[data-tab-actions]')
    expect(actions).not.toBeNull()
    expect(actions?.parentElement).toBe(normal)
    expect(main.contains(actions)).toBe(false)
    expect(within(actions!).getAllByRole('button')).toHaveLength(3)
    expect(within(actions!).getByRole('button', { name: t('actions.archive') })).toBeTruthy()
    expect(within(actions!).getByRole('button', { name: t('actions.delete') })).toBeTruthy()
    expect(actions?.querySelector('[data-delete-action]')).not.toBeNull()

    const blank = card('blank')
    expect(blank.querySelector('[data-tab-actions]')).toBeNull()
    expect(blank.querySelector('[data-tab-close]')).not.toBeNull()

    expect(cssRule('.tab')?.get('position')).toBe('relative')
    expect(cssRule('.close')?.get('position')).toBe('absolute')
    expect(cssRule('.close')?.get('top')).toBe('2px')
    expect(cssRule('.close')?.get('right')).toBe('3px')
    expect(cssRule('.close')?.get('width')).toBe('20px')
    expect(cssRule('.close')?.get('height')).toBe('20px')
    expect(cssRule('[data-tab-actions]')?.get('position')).toBe('absolute')
    expect(cssRule('[data-tab-actions]')?.get('bottom')).toBe('3px')
    expect(cssRule('[data-tab-actions]')?.get('right')).toBe('3px')
    expect(cssRule('[data-tab-actions]')?.get('height')).toBe('20px')
    expect(cssRule('[data-tab-actions]')?.get('display')).toBe('flex')
    expect(cssRule('[data-tab-actions]')?.get('gap')).toBe('2px')
    expect(cssRule('[data-tab-actions]')?.get('visibility')).toBe('hidden')
    expect(cssRule('.tab:has([data-tab-actions]):focus-within .meta')?.get('padding-right')).toBe('68px')
    expect(cssRule('.tab:has([data-tab-actions]):focus-within .updated')?.get('display')).toBe('none')
    expect(cssRule('.tab:has([data-tab-actions]):focus-within .separator')?.get('display')).toBe('none')
    expect(cssRule('.tab:has([data-tab-actions]):hover .meta')?.get('padding-right')).toBe('68px')
    // A card without the action container keeps its time tail on hover and focus.
    expect(cssRule('.tab:hover .meta')).toBeUndefined()
    expect(cssRule('.tab:focus-within .meta')).toBeUndefined()
    expect(cssRule('.tab:hover .updated')).toBeUndefined()
    expect(cssRule('.tab:focus-within .updated')).toBeUndefined()
  })

  // spec: docs/plans/session-tabs-management.md (Г1)
  it('derives the status dot in priority order and marks unread only on an inactive tab', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('wait'), status({ pendingInteraction: pendingApproval(sid('wait')), running: true, completionUnread: true })],
      [sid('run'), status({ running: true, completionUnread: true })],
      [sid('unread'), status({ completionUnread: true })],
      [sid('selected-unread'), status({ completionUnread: true })],
      [sid('idle'), status()],
    ])
    mount({
      workspaces: [workspace('w', ['wait', 'run', 'unread', 'selected-unread', 'idle'])],
      sessions: [
        summary('wait', 5),
        summary('run', 4),
        summary('unread', 3),
        summary('selected-unread', 2, { retainedBy: { mainView: 1 } }),
        summary('idle', 1),
      ],
      openTabs: ['wait', 'run', 'unread', 'selected-unread', 'idle'],
      statuses,
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    const dot = (id: string): string | null | undefined =>
      card(id).querySelector('[data-status]')?.getAttribute('data-status')
    expect(dot('wait')).toBe('waiting')
    expect(dot('run')).toBe('running')
    expect(dot('unread')).toBe('unread')
    expect(dot('selected-unread')).toBe('idle')
    expect(dot('idle')).toBe('idle')
    expect(tabButton('unread').getAttribute('title')).toContain(t('status.unread'))
    expect(cssRule(".statusDot[data-status='unread']")?.get('background'))
      .toBe('var(--dsw-alias-state-success-primary)')
    expect(cssRule(".statusDot[data-status='running']")?.get('background'))
      .toBe('var(--dsw-alias-state-business-primary)')
    expect(cssRule(".statusDot[data-status='waiting']")?.get('background'))
      .toBe('var(--dsw-alias-state-warn-primary)')
    expect(cssRule('.statusDot')?.get('background')).toBe('var(--dsw-alias-state-idle-primary)')
    expect(card('unread').style.getPropertyValue('--gc')).toBe('#6e6e76')
    expect(cssRule('.pill')).toBeUndefined()
  })

  // spec: docs/plans/session-tabs-management.md (Г2)
  it('routes card actions through the shared callbacks, stops card activation, and shares one menu opener', () => {
    const opened: { target: ContextMenuTarget; opener: string | undefined }[] = []
    const b = mount({
      workspaces: [workspace('w', ['s1', 'blank'])],
      sessions: [summary('s1', 2, { title: 'First title' }), summary('blank', 1, { title: '', blank: true })],
      openTabs: ['s1', 'blank'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      contextMenuOpen: (target, _point, opener) => { opened.push({ target, opener }) },
    })
    const actions = card('s1').querySelector<HTMLElement>('[data-tab-actions]')!
    const archive = within(actions).getByRole('button', { name: t('actions.archive') })
    const remove = within(actions).getByRole('button', { name: t('actions.delete') })
    fireEvent.pointerDown(archive)
    fireEvent.click(archive)
    expect(b.archiveSession).toHaveBeenCalledExactlyOnceWith(sid('s1'))
    expect(b.openSession).not.toHaveBeenCalled()
    expect(b.closeTab).not.toHaveBeenCalled()
    fireEvent.pointerDown(remove)
    fireEvent.click(remove)
    expect(b.requestDeleteSession).toHaveBeenCalledExactlyOnceWith(sid('s1'), 'First title')
    expect(b.openSession).not.toHaveBeenCalled()
    expect(b.closeTab).not.toHaveBeenCalled()
    expect(b.openTabs.getSnapshot()).toEqual(['s1', 'blank'])

    const menuCall = b.factoryCalls.find(call => call.name === 'contextMenu.button')
    expect(menuCall?.props.target).toEqual({
      kind: 'session', value: { sessionId: sid('s1'), displayTitle: 'First title' },
    })
    expect(menuCall?.props.label).toBe(t('actions.session.aria', { name: 'First title' }))
    expect(menuCall?.props.size).toBe('row')
    expect(typeof menuCall?.props.opener).toBe('string')
    const opener = menuCall?.props.opener
    fireEvent.click(actions.querySelector('[data-context-menu-trigger]')!)
    expect(opened).toHaveLength(1)
    expect(opened[0]?.target).toEqual({
      kind: 'session', value: { sessionId: sid('s1'), displayTitle: 'First title' },
    })
    expect(opened[0]?.opener).toBe(opener)

    fireEvent.contextMenu(tabButton('s1'))
    expect(opened).toHaveLength(2)
    expect(opened[1]?.target).toEqual({
      kind: 'session', value: { sessionId: sid('s1'), displayTitle: 'First title' },
    })
    expect(opened[1]?.opener).toBe(opener)

    const blankCalls = b.factoryCalls.filter(call => call.props.target.kind === 'session'
      && call.props.target.value.sessionId === sid('blank'))
    expect(blankCalls).toEqual([])
    fireEvent.contextMenu(tabButton('blank'))
    expect(opened).toHaveLength(2)
  })

  // spec: docs/plans/session-tabs-management.md (Г2)
  it('hides each card action without its own access and omits the action container when nothing renders', () => {
    const useSessionAccess = vi.fn((_id: SessionId, action: string) => action !== 'workspace/archiveSession')
    mount({
      workspaces: [workspace('w', ['s1'])],
      sessions: [summary('s1', 1)],
      openTabs: ['s1'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      useSessionAccess,
    })
    const actions = card('s1').querySelector<HTMLElement>('[data-tab-actions]')
    expect(actions).not.toBeNull()
    expect(within(actions!).queryByRole('button', { name: t('actions.archive') })).toBeNull()
    expect(within(actions!).getByRole('button', { name: t('actions.delete') })).toBeTruthy()
    expect(within(actions!).getByRole('button', { name: t('actions.session.aria', { name: 's1' }) })).toBeTruthy()
    expect(useSessionAccess).toHaveBeenCalledWith(sid('s1'), 'workspace/archiveSession')
    expect(useSessionAccess).toHaveBeenCalledWith(sid('s1'), 'session/delete')

    cleanup()
    mount({
      workspaces: [workspace('w', ['s1'])],
      sessions: [summary('s1', 1)],
      openTabs: ['s1'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      useSessionAccess: () => false,
      menuAvailable: false,
    })
    expect(card('s1').querySelector('[data-tab-actions]')).toBeNull()
  })

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('renders arrows only when the strip can scroll and pages it by a viewport-minus-card step', () => {
    const scrollBy = vi.fn()
    const originalScrollBy = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollBy')
    Object.defineProperty(Element.prototype, 'scrollBy', { configurable: true, writable: true, value: scrollBy })
    try {
      mount({
        workspaces: [workspace('w', ['s1', 's2', 's3'])],
        sessions: [summary('s1', 3), summary('s2', 2), summary('s3', 1)],
        openTabs: ['s1', 's2', 's3'],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      })
      const tabs = document.querySelector<HTMLElement>('[data-active-tabs]')!
      setStripGeometry(tabs, { clientWidth: 800, scrollWidth: 800 })
      tabs.scrollLeft = 0
      fireEvent.scroll(tabs)
      expect(screen.queryByRole('button', { name: t('tab.scrollLeft') })).toBeNull()
      expect(screen.queryByRole('button', { name: t('tab.scrollRight') })).toBeNull()

      setStripGeometry(tabs, { clientWidth: 800, scrollWidth: 2000 })
      tabs.scrollLeft = 0
      fireEvent.scroll(tabs)
      expect(screen.queryByRole('button', { name: t('tab.scrollLeft') })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: t('tab.scrollRight') }))
      expect(scrollBy).toHaveBeenLastCalledWith({ left: 580, behavior: 'smooth' })

      tabs.scrollLeft = 1200
      fireEvent.scroll(tabs)
      expect(screen.queryByRole('button', { name: t('tab.scrollRight') })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: t('tab.scrollLeft') }))
      expect(scrollBy).toHaveBeenLastCalledWith({ left: -580, behavior: 'smooth' })

      tabs.scrollLeft = 500
      fireEvent.scroll(tabs)
      expect(screen.getByRole('button', { name: t('tab.scrollLeft') })).toBeTruthy()
      expect(screen.getByRole('button', { name: t('tab.scrollRight') })).toBeTruthy()
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      fireEvent.click(screen.getByRole('button', { name: t('tab.scrollRight') }))
      expect(scrollBy).toHaveBeenLastCalledWith({ left: 580, behavior: 'auto' })
    } finally {
      if (originalScrollBy === undefined) Reflect.deleteProperty(Element.prototype, 'scrollBy')
      else Object.defineProperty(Element.prototype, 'scrollBy', originalScrollBy)
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('recomputes the arrows from a local ResizeObserver subscription and disconnects on unmount', () => {
    const observers = stubResizeObserver()
    const view = mount({
      workspaces: [workspace('w', ['s1', 's2', 's3'])],
      sessions: [summary('s1', 3), summary('s2', 2), summary('s3', 1)],
      openTabs: ['s1', 's2', 's3'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    const tabs = document.querySelector<HTMLElement>('[data-active-tabs]')!
    const observer = observers.at(-1)!
    expect(observer.elements).toContain(tabs)
    expect(screen.queryByRole('button', { name: t('tab.scrollRight') })).toBeNull()
    setStripGeometry(tabs, { clientWidth: 800, scrollWidth: 2000 })
    act(() => { observer.callback([], observer) })
    expect(screen.getByRole('button', { name: t('tab.scrollRight') })).toBeTruthy()
    setStripGeometry(tabs, { clientWidth: 800, scrollWidth: 800 })
    act(() => { observer.callback([], observer) })
    expect(screen.queryByRole('button', { name: t('tab.scrollRight') })).toBeNull()
    const disconnect = vi.spyOn(observer, 'disconnect')
    view.view.unmount()
    expect(disconnect).toHaveBeenCalled()
    expect(readFileSync(resolve(process.cwd(), 'packages/client/ui-workspace/src/client/groups/ActiveTabs.tsx'), 'utf8'))
      .not.toContain('typeof ResizeObserver')
  })

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('clears both arrows when the last open tab closes', () => {
    const b = mount({
      workspaces: [workspace('w', ['s1', 's2', 's3'])],
      sessions: [summary('s1', 3), summary('s2', 2), summary('s3', 1)],
      openTabs: ['s1', 's2', 's3'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    const tabs = document.querySelector<HTMLElement>('[data-active-tabs]')!
    setStripGeometry(tabs, { clientWidth: 800, scrollWidth: 2000 })
    tabs.scrollLeft = 500
    fireEvent.scroll(tabs)
    expect(screen.getByRole('button', { name: t('tab.scrollLeft') })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('tab.scrollRight') })).toBeTruthy()

    act(() => { b.openTabs.set([]) })
    expect(document.querySelector('[data-active-tabs]')).toBeNull()
    expect(screen.queryByRole('button', { name: t('tab.scrollLeft') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('tab.scrollRight') })).toBeNull()
  })

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('pans the strip with a non-passive wheel listener and removes it on unmount', () => {
    const scrollBy = vi.fn()
    const originalScrollBy = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollBy')
    Object.defineProperty(Element.prototype, 'scrollBy', { configurable: true, writable: true, value: scrollBy })
    const remove = vi.spyOn(Element.prototype, 'removeEventListener')
    try {
      const b = mount({
        workspaces: [workspace('w', ['s1', 's2', 's3'])],
        sessions: [summary('s1', 3), summary('s2', 2), summary('s3', 1)],
        openTabs: ['s1', 's2', 's3'],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      })
      const tabs = document.querySelector<HTMLElement>('[data-active-tabs]')!
      const wheel = new WheelEvent('wheel', { deltaY: 240, deltaMode: 0, cancelable: true })
      tabs.dispatchEvent(wheel)
      expect(wheel.defaultPrevented).toBe(true)
      expect(scrollBy).toHaveBeenLastCalledWith({ left: 60, behavior: 'auto' })

      const line = new WheelEvent('wheel', { deltaY: 2, deltaMode: 1, cancelable: true })
      tabs.dispatchEvent(line)
      expect(line.defaultPrevented).toBe(true)
      expect(scrollBy).toHaveBeenLastCalledWith({ left: 32, behavior: 'auto' })

      b.view.unmount()
      expect(remove).toHaveBeenCalledWith('wheel', expect.any(Function), { passive: false })
      scrollBy.mockClear()
      tabs.dispatchEvent(new WheelEvent('wheel', { deltaY: 240, cancelable: true }))
      expect(scrollBy).not.toHaveBeenCalled()
    } finally {
      if (originalScrollBy === undefined) Reflect.deleteProperty(Element.prototype, 'scrollBy')
      else Object.defineProperty(Element.prototype, 'scrollBy', originalScrollBy)
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г3)
  it('lists every open tab in the overflow menu, scrolls the selected card, and starts a session from plus', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    const scrolled: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: function scrollIntoView(this: Element) { scrolled.push(this) },
    })
    try {
      const b = mount({
        workspaces: [workspace('w', ['s1', 's2', 's3'])],
        sessions: [
          summary('s1', 3, { title: 'First title', retainedBy: { mainView: 1 } }),
          summary('s2', 2, { title: 'Second title' }),
          summary('s3', 1, { title: 'Third title' }),
        ],
        openTabs: ['s1', 's2', 's3'],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      })
      fireEvent.click(screen.getByRole('button', { name: t('tab.menu') }))
      const menu = document.querySelector<HTMLElement>('[role="menu"]')
      expect(menu).not.toBeNull()
      expect(menu?.getAttribute('data-anchor-align')).toBe('end')
      expect(menu?.closest('body')).not.toBeNull()
      expect(Number(menu?.style.getPropertyValue('--dsh-menu-visible-rows'))).toBeGreaterThan(0)
      expect(menu?.querySelector('input')).toBeNull()
      const items = within(menu!).getAllByRole('menuitem')
      expect(items.map(item => item.textContent)).toEqual(['First title', 'Second title', 'Third title'])
      expect(items[0]?.querySelector('svg')).not.toBeNull()
      expect(items[1]?.querySelector('svg')).toBeNull()

      fireEvent.click(items[1]!)
      expect(b.openSession).toHaveBeenLastCalledWith(sid('s2'))
      expect(b.selectSessionSpace).toHaveBeenLastCalledWith('w')
      expect(document.querySelector('[role="menu"]')).toBeNull()
      act(() => {
        b.sessions.set(sessionState([
          summary('s1', 3, { title: 'First title' }),
          summary('s2', 2, { title: 'Second title', retainedBy: { mainView: 1 } }),
          summary('s3', 1, { title: 'Third title' }),
        ]))
      })
      expect(scrolled.at(-1)?.closest('[data-active-tab]')).toBe(card('s2'))

      fireEvent.click(screen.getByRole('button', { name: t('tab.new') }))
      expect(b.startSession).toHaveBeenCalledTimes(1)
      expect(b.startSession.mock.calls[0]).toEqual([])
    } finally {
      if (original === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
      else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original)
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('keeps the strip scroll when a tab is added in the background and scrolls when the main tab changes', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    const scrollIntoView = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: function (this: Element) { scrollIntoView(this) },
    })
    try {
      const rows = (main: string): SessionSummary[] => ['s1', 's2', 's3'].map((id, index) =>
        summary(id, 3 - index, {
          title: `Tab ${id}`,
          ...(id === main ? { retainedBy: { mainView: 1 } } : {}),
        }))
      const b = mount({
        workspaces: [workspace('w', ['s1', 's2', 's3'])],
        sessions: rows('s1'),
        openTabs: ['s1', 's2'],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
      })
      expect(scrollIntoView).toHaveBeenCalled()
      scrollIntoView.mockClear()

      act(() => { b.openTabs.set([sid('s1'), sid('s2'), sid('s3')]) })
      expect(scrollIntoView).not.toHaveBeenCalled()
      expect(card('s1').hasAttribute('data-selected')).toBe(true)
      expect(card('s3').hasAttribute('data-selected')).toBe(false)

      act(() => { b.sessions.set(sessionState(rows('s2'))) })
      expect(scrollIntoView).toHaveBeenCalled()
      expect(scrollIntoView.mock.calls.at(-1)?.[0]).toBe(card('s2'))
    } finally {
      if (original === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
      else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original)
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it('shows live catalog tab shortcuts in the first nine menu rows and card titles only when keys exist', () => {
    const sessions = Array.from({ length: 10 }, (_, index) =>
      summary(`s${index + 1}`, 100 - index, { title: `Tab ${index + 1}` }))
    const keycase = (index: number): {
      keys: readonly string[]
      aria: string | undefined
      expectedTitle: string
      modifiers: readonly ('control' | 'alt' | 'meta')[]
    } => {
      if (index === 7) return { keys: [], aria: undefined, expectedTitle: '', modifiers: [] }
      const number = String(index + 1)
      if (index % 3 === 0) {
        return { keys: ['Ctrl', 'Alt', number], aria: `Control+Alt+${number}`,
          expectedTitle: `Ctrl+Alt+${number}`, modifiers: ['control', 'alt'] }
      }
      if (index % 3 === 1) {
        return { keys: ['Ctrl', '+', 'Alt', '+', number], aria: `Control+Alt+${number}`,
          expectedTitle: `Ctrl+Alt+${number}`, modifiers: ['control', 'alt'] }
      }
      return { keys: ['⌃', '⌥', number], aria: `Alt+Meta+${number}`,
        expectedTitle: `⌃+⌥+${number}`, modifiers: ['alt', 'meta'] }
    }
    const shortcuts: ShortcutCatalogEntry[] = Array.from({ length: 9 }, (_, index) => {
      const { keys, aria, modifiers } = keycase(index)
      return {
        id: `session.tab${index + 1}` as ShortcutCatalogEntry['id'],
        label: `Go to tab ${index + 1}`,
        aliases: [],
        keys,
        aria,
        binding: keys.length === 0 ? null : { code: `Digit${index + 1}`, modifiers },
        modified: false,
        conflicts: [],
        issue: null,
      }
    })
    mount({
      workspaces: [workspace('w', sessions.map(session => session.id))],
      sessions,
      openTabs: sessions.map(session => session.id),
      shortcuts,
      layout: { groups: [], ungroupedWorkspaceIds: [wid('w')] },
    })
    const component = readFileSync(
      resolve(process.cwd(), 'packages/client/ui-workspace/src/client/groups/ActiveTabs.tsx'), 'utf8',
    )
    expect(component).not.toMatch(/Ctrl\+Alt\+/)
    for (let index = 0; index < 10; index++) {
      const title = tabButton(`s${index + 1}`).getAttribute('title') ?? ''
      if (index < 7 || index === 8) {
        const { expectedTitle } = keycase(index)
        expect(title).toContain(expectedTitle)
        expect(title).not.toContain(expectedTitle.replaceAll('+', ''))
      } else {
        expect(title).not.toMatch(/Ctrl\+Alt|⌃\+⌥/)
      }
    }
    fireEvent.click(screen.getByRole('button', { name: t('tab.menu') }))
    const menu = document.querySelector<HTMLElement>('[role="menu"]')
    expect(menu).not.toBeNull()
    const items = within(menu!).getAllByRole('menuitem')
    expect(items).toHaveLength(10)
    for (let index = 0; index < 10; index++) {
      const item = items[index]!
      const kbd = [...item.querySelectorAll('kbd')].map(node => node.textContent)
      if (index < 7 || index === 8) {
        const { keys, aria } = keycase(index)
        expect(item.getAttribute('aria-keyshortcuts')).toBe(aria)
        expect(kbd).toEqual(keys)
      } else {
        expect(item.getAttribute('aria-keyshortcuts')).toBeNull()
        expect(kbd).toEqual([])
      }
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('starts a tab drag only from data-tab-main with the primary button', () => {
    const b = mountDraggable(['s1', 's2', 's3'])
    const targets = [
      card('s1').querySelector<HTMLElement>('[data-tab-close]')!,
      card('s1').querySelector<HTMLElement>('[data-tab-actions]')!,
      card('s1').querySelector<HTMLElement>('[data-tab-actions] button')!,
      card('s1'),
    ]
    for (const target of targets) {
      fireEvent(target, pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
      fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 400, clientY: 100 }))
      fireEvent(window, pointerEvent('pointerup', { pointerId: 1, clientX: 400, clientY: 100 }))
      expect(b.reorderTabs).not.toHaveBeenCalled()
      expect(card('s1').style.transform).toBe('')
    }
    expect(pointerCapture.set).not.toHaveBeenCalled()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, button: 2 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 400, clientY: 100 }))
    fireEvent(window, pointerEvent('pointerup', { pointerId: 1, clientX: 400, clientY: 100 }))
    expect(b.reorderTabs).not.toHaveBeenCalled()

    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 400, clientY: 100 }))
    expect(card('s1').style.transform).not.toBe('')
    expect(pointerCapture.set).toHaveBeenCalledWith(1)
    fireEvent(window, pointerEvent('pointerup', { pointerId: 1, clientX: 400, clientY: 100 }))
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('moves neighbors with local transforms beyond 8px and commits the reordered ids once on release', () => {
    const b = mountDraggable(['s1', 's2', 's3', 's4', 's5'])
    const step = tabDragStep()
    expect(step).toBe(225)
    const source = card('s1')
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 107, clientY: 103 }))
    expect(source.style.transform).toBe('')
    expect(pointerCapture.set).not.toHaveBeenCalled()
    expect(b.reorderTabs).not.toHaveBeenCalled()

    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 108, clientY: 100 }))
    expect(source.style.transform).toBe('translateX(8px)')
    expect(pointerCapture.set).toHaveBeenCalledWith(1)
    const dx = 3 * step
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + dx, clientY: 100 }))
    expect(source.style.transform).toBe(`translateX(${dx}px)`)
    expect(card('s2').style.transform).toBe(`translateX(-${step}px)`)
    expect(card('s3').style.transform).toBe(`translateX(-${step}px)`)
    expect(card('s4').style.transform).toBe(`translateX(-${step}px)`)
    expect(card('s5').style.transform).toBe('')
    expect(tabIds()).toEqual(['s1', 's2', 's3', 's4', 's5'])
    expect(document.querySelector('[data-active-tab][data-session-id="s1"]')).toBe(source)
    expect(b.reorderTabs).not.toHaveBeenCalled()

    fireEvent(window, pointerEvent('pointerup', { pointerId: 1, clientX: 100 + dx, clientY: 100 }))
    expect(b.reorderTabs).toHaveBeenCalledExactlyOnceWith(['s2', 's3', 's4', 's1', 's5'])
    expect(b.openSession).not.toHaveBeenCalled()
    expect(b.selectSessionSpace).not.toHaveBeenCalled()
    expect(source.style.transform).toBe('')
    expect(card('s2').style.transform).toBe('')
    expect(pointerCapture.release).toHaveBeenCalledWith(1)

    // A press that stays under the 8px threshold stays a click, keeps the
    // order, and is not swallowed by the finished drag's suppressor.
    fireEvent.click(tabButton('s1'))
    expect(b.openSession).not.toHaveBeenCalled()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 107, clientY: 100 }))
    expect(card('s1').style.transform).toBe('')
    expect(b.reorderTabs).toHaveBeenCalledTimes(1)
    fireEvent(window, pointerEvent('pointerup', { pointerId: 1, clientX: 107, clientY: 100 }))
    fireEvent.click(tabButton('s1'))
    expect(b.openSession).toHaveBeenCalledExactlyOnceWith(sid('s1'))
    expect(b.selectSessionSpace).toHaveBeenCalledWith('w')
    expect(b.reorderTabs).toHaveBeenCalledExactlyOnceWith(['s2', 's3', 's4', 's1', 's5'])
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('suppresses the next click on the dragged card and activates the following click', () => {
    const b = mountDraggable(['s1', 's2', 's3'])
    const step = tabDragStep()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + 2 * step, clientY: 100 }))
    fireEvent(window, pointerEvent('pointerup', { pointerId: 1, clientX: 100 + 2 * step, clientY: 100 }))
    expect(b.reorderTabs).toHaveBeenCalledExactlyOnceWith(['s2', 's3', 's1'])
    fireEvent.click(tabButton('s1'))
    expect(b.openSession).not.toHaveBeenCalled()
    fireEvent.click(tabButton('s1'))
    expect(b.openSession).toHaveBeenCalledExactlyOnceWith(sid('s1'))
    expect(b.selectSessionSpace).toHaveBeenCalledWith('w')
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('cancels an active drag with Escape, resets transforms, and suppresses only the next click', () => {
    const b = mountDraggable(['s1', 's2', 's3'])
    const step = tabDragStep()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
    expect(card('s2').style.transform).toBe(`translateX(-${step}px)`)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(card('s1').style.transform).toBe('')
    expect(card('s2').style.transform).toBe('')
    expect(b.reorderTabs).not.toHaveBeenCalled()
    fireEvent.click(tabButton('s1'))
    expect(b.openSession).not.toHaveBeenCalled()
    fireEvent.click(tabButton('s1'))
    expect(b.openSession).toHaveBeenCalledExactlyOnceWith(sid('s1'))
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('suppresses the click after a cancelled drag and clears the suppressor when no click follows', () => {
    vi.useFakeTimers()
    try {
      const b = mountDraggable(['s1', 's2', 's3'])
      const step = tabDragStep()
      fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
      fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
      fireEvent.keyDown(window, { key: 'Escape' })
      fireEvent.click(tabButton('s1'))
      expect(b.openSession).not.toHaveBeenCalled()
      fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
      fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
      fireEvent.keyDown(window, { key: 'Escape' })
      act(() => { vi.runOnlyPendingTimers() })
      fireEvent.click(tabButton('s1'))
      expect(b.openSession).toHaveBeenCalledExactlyOnceWith(sid('s1'))
    } finally {
      vi.useRealTimers()
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it.each([
    ['pointercancel', () => pointerEvent('pointercancel', { pointerId: 1, clientX: 400, clientY: 100 })],
    ['window blur', () => new Event('blur')],
  ])('cancels an active drag on %s without reordering', (_name, makeEvent) => {
    const b = mountDraggable(['s1', 's2', 's3'])
    const step = tabDragStep()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
    expect(card('s2').style.transform).toBe(`translateX(-${step}px)`)
    fireEvent(window, makeEvent())
    expect(card('s1').style.transform).toBe('')
    expect(card('s2').style.transform).toBe('')
    expect(b.reorderTabs).not.toHaveBeenCalled()
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('cancels an active drag when pointer capture is lost before release', () => {
    const b = mountDraggable(['s1', 's2', 's3'])
    const step = tabDragStep()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
    expect(card('s2').style.transform).toBe(`translateX(-${step}px)`)
    fireEvent(card('s1'), pointerEvent('lostpointercapture', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
    expect(card('s1').style.transform).toBe('')
    expect(card('s2').style.transform).toBe('')
    expect(b.reorderTabs).not.toHaveBeenCalled()
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('cancels an active drag when openTabs changes externally and keeps the external order', () => {
    const b = mountDraggable(['s1', 's2', 's3', 's4', 's5'])
    const step = tabDragStep()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + 2 * step, clientY: 100 }))
    expect(card('s2').style.transform).toBe(`translateX(-${step}px)`)
    act(() => { b.openTabs.set([sid('s1'), sid('s2'), sid('s4'), sid('s5')]) })
    expect(b.reorderTabs).not.toHaveBeenCalled()
    expect(card('s1').style.transform).toBe('')
    expect(card('s2').style.transform).toBe('')
    expect(tabIds()).toEqual(['s1', 's2', 's4', 's5'])
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('unmounts mid-drag without reordering or storage writes and releases capture, listeners, and observers', () => {
    const observers = stubResizeObserver()
    const removeWindowListener = vi.spyOn(window, 'removeEventListener')
    const removeElementListener = vi.spyOn(Element.prototype, 'removeEventListener')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const b = mountDraggable(['s1', 's2', 's3', 's4', 's5'])
    const step = tabDragStep()
    fireEvent(tabButton('s1'), pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }))
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + step, clientY: 100 }))
    expect(pointerCapture.set).toHaveBeenCalledWith(1)
    const observer = observers.at(-1)!
    const disconnect = vi.spyOn(observer, 'disconnect')
    b.view.unmount()
    expect(pointerCapture.release).toHaveBeenCalledWith(1)
    expect(b.reorderTabs).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
    expect(removeWindowListener).toHaveBeenCalledWith('keydown', expect.any(Function))
    expect(removeWindowListener).toHaveBeenCalledWith('pointermove', expect.any(Function))
    expect(removeWindowListener).toHaveBeenCalledWith('pointerup', expect.any(Function))
    expect(removeWindowListener).toHaveBeenCalledWith('pointercancel', expect.any(Function))
    expect(removeWindowListener).toHaveBeenCalledWith('blur', expect.any(Function))
    expect(removeElementListener).toHaveBeenCalledWith('lostpointercapture', expect.any(Function))
    expect(removeElementListener).toHaveBeenCalledWith('wheel', expect.any(Function), { passive: false })
    expect(disconnect).toHaveBeenCalled()
    fireEvent(window, pointerEvent('pointermove', { pointerId: 1, clientX: 100 + 3 * step, clientY: 100 }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(pointerCapture.release).toHaveBeenCalledTimes(1)
  })
})
