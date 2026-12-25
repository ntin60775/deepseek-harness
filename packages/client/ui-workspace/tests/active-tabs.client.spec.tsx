// @vitest-environment jsdom
/**
 * Open-session tab strip component behavior and card geometry.
 * spec: docs/plans/session-tabs.md (Г3)
 * spec: docs/plans/session-tabs-management.md (Г1, Г6)
 * invariant: the main.tabs strip is always mounted at 60px with a 2px block
 * inset and 55px cards, and lists open visible Sessions in insertion order,
 * keeping tabs after activity ends, with group-colored two-line cards, a 10px
 * status dot without status pills, and tab switching without opening the
 * session panel.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { contextMenuHook, responsiveHooks, themeHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  GroupColor, GroupId, WorkspaceGroupsLayout, WorkspaceGroupsSnapshot, WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionPendingInteraction } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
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

afterEach(cleanup)
beforeEach(() => { localStorage.clear() })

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

function mount(options: {
  workspaces?: WorkspaceView[]
  sessions?: SessionSummary[]
  statuses?: SessionStatusSnapshot
  layout?: WorkspaceGroupsLayout
  archived?: readonly string[]
  openTabs?: readonly string[]
  phase?: SessionListState['phase']
  translate?: ActiveTabsProps['t']
} = {}) {
  const sessions = createSnapshotStore<SessionListState>(sessionState(options.sessions ?? [], options.phase ?? 'ready'))
  const workspaces = createSnapshotStore<WorkspaceSnapshot>(workspaceState(options.workspaces ?? [], options.archived))
  const statuses = createSnapshotStore<SessionStatusSnapshot>(options.statuses ?? new Map())
  const groups = createSnapshotStore<WorkspaceGroupsSnapshot>(groupsState(options.layout ?? { groups: [], ungroupedWorkspaceIds: [] }))
  const openTabs = createSnapshotStore<readonly SessionId[]>((options.openTabs ?? []).map(sid))
  const openSession = vi.fn()
  const selectSessionSpace = vi.fn()
  const closeTab = vi.fn()
  const props: ActiveTabsProps = {
    useSessions: bindSnapshotSelector(sessions),
    useSessionStatus: bindSnapshotSelector(statuses),
    useWorkspaces: bindSnapshotSelector(workspaces),
    useWorkspaceGroups: bindSnapshotSelector(groups),
    useOpenTabs: bindSnapshotSelector(openTabs),
    ...allowAllAccess,
    useSessionRetainInfo: () => undefined,
    usePanelInfo,
    useContextMenu: contextMenuHook(),
    ...responsiveHooks(), ...themeHooks(),
    useResource,
    openSession,
    selectSessionSpace,
    closeTab,
    t: options.translate ?? t,
  }
  const view = render(<ActiveTabs {...props} />)
  return { view, props, sessions, workspaces, statuses, groups, openTabs, openSession, selectSessionSpace, closeTab }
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
})
