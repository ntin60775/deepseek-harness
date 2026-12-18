// @vitest-environment jsdom
/**
 * Active-session tab strip component behavior.
 * spec: docs/plans/workspace-groups.md (Г6, Г7)
 * invariant: the strip is always visible, lists only active visible Sessions
 * in updatedAt/layout order with group colors, and opens a Session without
 * expanding the left session panel.
 */
import { contextMenuHook, responsiveHooks, themeHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  GroupColor, GroupId, WorkspaceGroupsLayout, WorkspaceGroupsSnapshot, WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionPendingInteraction } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import type { ActiveTabsProps } from '../src/client/contract/slots.ts'
import { LOOSE_SPACE_KEY } from '../src/client/groups.ts'
import { ActiveTabs } from '../src/client/groups/ActiveTabs.tsx'
import { zh } from '../src/client/locales.ts'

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
const sessionState = (items: readonly SessionSummary[]): SessionListState => ({
  ids: items.map(item => item.id),
  byId: Object.fromEntries(items.map(item => [item.id, item])),
  phase: 'ready',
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
} = {}) {
  const sessions = createSnapshotStore<SessionListState>(sessionState(options.sessions ?? []))
  const workspaces = createSnapshotStore<WorkspaceSnapshot>(workspaceState(options.workspaces ?? [], options.archived))
  const statuses = createSnapshotStore<SessionStatusSnapshot>(options.statuses ?? new Map())
  const groups = createSnapshotStore<WorkspaceGroupsSnapshot>(groupsState(options.layout ?? { groups: [], ungroupedWorkspaceIds: [] }))
  const openSession = vi.fn()
  const selectSessionSpace = vi.fn()
  const props: ActiveTabsProps = {
    useSessions: bindSnapshotSelector(sessions),
    useSessionStatus: bindSnapshotSelector(statuses),
    useWorkspaces: bindSnapshotSelector(workspaces),
    useWorkspaceGroups: bindSnapshotSelector(groups),
    ...allowAllAccess,
    useSessionRetainInfo: () => undefined,
    usePanelInfo,
    useContextMenu: contextMenuHook(),
    ...responsiveHooks(), ...themeHooks(),
    useResource,
    openSession,
    selectSessionSpace,
    t,
  }
  const view = render(<ActiveTabs {...props} />)
  return { view, props, sessions, workspaces, statuses, groups, openSession, selectSessionSpace }
}

function tabIds(): (string | null)[] {
  return Array.from(document.querySelectorAll('[data-active-tab]')).map(el => el.getAttribute('data-session-id'))
}

describe('Active session strip', () => {
  it('renders the strip even when no Session is active', () => {
    mount({
      workspaces: [workspace('a', ['s1'])],
      sessions: [summary('s1', 1)],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    expect(screen.getByRole('region', { name: '活动会话' })).toBeTruthy()
    expect(tabIds()).toEqual([])
  })

  it('lists only pending or running visible Sessions and includes orphan Sessions', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('run'), status({ running: true })],
      [sid('wait'), status({ pendingInteraction: pendingApproval(sid('wait')) })],
      [sid('idle'), status()],
      [sid('archived'), status({ running: true })],
      [sid('sub'), status({ running: true })],
      [sid('side'), status({ running: true })],
      [sid('mission'), status({ running: true })],
      [sid('rewind'), status({ running: true })],
      [sid('orphan'), status({ running: true })],
    ])
    mount({
      workspaces: [workspace('a', ['run', 'wait', 'idle', 'archived', 'sub', 'side', 'mission', 'rewind'])],
      sessions: [
        summary('run', 9), summary('wait', 8), summary('idle', 7),
        summary('archived', 6), summary('sub', 5, { origin: 'subagent' }),
        summary('side', 4, { origin: 'side' }), summary('mission', 3, { origin: 'mission' }),
        summary('rewind', 2, { origin: 'rewind' }),
        summary('orphan', 10), summary('summary-running', 11, { running: true }),
      ],
      statuses,
      archived: ['archived'],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    // The summary-only running Session is active too; the archived and hidden
    // origins are excluded while rewind and orphans stay visible.
    expect(tabIds()).toEqual(['summary-running', 'orphan', 'run', 'wait', 'rewind'])
  })

  it('sorts by updatedAt descending and breaks ties by layout, Workspace, membership, then orphan order', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('a1'), status({ running: true })],
      [sid('a2'), status({ running: true })],
      [sid('b1'), status({ running: true })],
      [sid('c1'), status({ running: true })],
      [sid('o1'), status({ running: true })],
      [sid('o2'), status({ running: true })],
    ])
    mount({
      workspaces: [
        workspace('w1', ['a1', 'a2']),
        workspace('w2', ['b1']),
        workspace('w3', ['c1']),
      ],
      sessions: [
        summary('c1', 500), summary('b1', 500), summary('o1', 100),
        summary('o2', 100), summary('a2', 100), summary('a1', 100),
      ],
      statuses,
      layout: {
        groups: [group('g1', ['w1']), group('g2', ['w2'])],
        ungroupedWorkspaceIds: [wid('w3')],
      },
    })
    expect(tabIds()).toEqual(['b1', 'c1', 'a1', 'a2', 'o1', 'o2'])
  })

  it('colors tabs by their group and both reserved synthetic group colors', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('s1'), status({ running: true })],
      [sid('s2'), status({ running: true })],
      [sid('s3'), status({ running: true })],
    ])
    mount({
      workspaces: [workspace('w1', ['s1']), workspace('w2', ['s2'])],
      sessions: [summary('s1', 3), summary('s2', 2), summary('s3', 1)],
      statuses,
      layout: {
        groups: [group('g1', ['w1'], 'Alpha', '#4fb3a5')],
        ungroupedWorkspaceIds: [wid('w2')],
      },
    })
    const color = (id: string): string =>
      (document.querySelector(`[data-session-id="${id}"]`) as HTMLElement).style.getPropertyValue('--gc')
    expect(color('s1')).toBe('#4fb3a5')
    expect(color('s2')).toBe('#6e6e76')
    expect(color('s3')).toBe('#8f7f6a')
  })

  it('shows title, aggregated status pill, space, specific pending label, updated time, and the full tooltip', () => {
    const now = Date.now()
    const statuses: SessionStatusSnapshot = new Map([
      [sid('wait'), status({ pendingInteraction: pendingApproval(sid('wait')) })],
      [sid('run'), status({ running: true })],
    ])
    mount({
      workspaces: [workspace('a', ['wait', 'run'], 'Alpha workspace')],
      sessions: [
        summary('wait', now - 5 * 60_000, { title: 'Review task' }),
        summary('run', now - 60_000, { title: 'Build task' }),
      ],
      statuses,
      layout: { groups: [group('g1', ['a'], 'Alpha')], ungroupedWorkspaceIds: [] },
    })
    const waiting = document.querySelector('[data-session-id="wait"]') as HTMLElement
    const running = document.querySelector('[data-session-id="run"]') as HTMLElement
    expect(waiting.textContent).toContain('Review task')
    expect(waiting.textContent).toContain('等待输入')
    expect(waiting.textContent).toContain('Alpha workspace')
    expect(waiting.textContent).toContain('等待审批')
    expect(waiting.textContent).toContain('更新于')
    expect(waiting.getAttribute('title')).toContain('Review task')
    expect(waiting.getAttribute('title')).toContain('Alpha workspace')
    expect(waiting.getAttribute('title')).toContain('等待输入')
    expect(waiting.getAttribute('title')).toContain('等待审批')
    expect(waiting.getAttribute('title')).toContain('更新于')
    expect(running.textContent).toContain('进行中')
    expect(running.getAttribute('title')).toContain('Build task')
    expect(running.getAttribute('title')).toContain('进行中')
  })

  it('marks the selected tab and scrolls it into view when the selected Session changes', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    const scrolled: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: function scrollIntoView(this: Element) { scrolled.push(this) },
    })
    try {
      const b = mount({
        workspaces: [workspace('a', ['s1', 's2'])],
        sessions: [
          summary('s1', 2, { running: true, retainedBy: { mainView: 1 } }),
          summary('s2', 1, { running: true }),
        ],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
      })
      const first = document.querySelector('[data-session-id="s1"]') as HTMLElement
      const second = document.querySelector('[data-session-id="s2"]') as HTMLElement
      expect(first.getAttribute('aria-current')).toBe('page')
      expect(first.hasAttribute('data-selected')).toBe(true)
      expect(second.getAttribute('aria-current')).toBeNull()
      expect(scrolled.at(-1)).toBe(first)
      act(() => {
        b.sessions.set(sessionState([
          summary('s1', 2, { running: true }),
          summary('s2', 1, { running: true, retainedBy: { mainView: 1 } }),
        ]))
      })
      expect(scrolled.at(-1)).toBe(second)
    } finally {
      if (original === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
      else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original)
    }
  })

  it('opens the space and Session from a click or keyboard without touching the panel visibility', () => {
    const b = mount({
      workspaces: [workspace('a', ['s1', 's2'])],
      sessions: [summary('s1', 2, { running: true }), summary('s2', 1, { running: true })],
      statuses: new Map([
        [sid('s1'), status({ running: true })],
        [sid('s2'), status({ running: true })],
      ]),
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    const first = document.querySelector('[data-session-id="s1"]') as HTMLElement
    const second = document.querySelector('[data-session-id="s2"]') as HTMLElement
    fireEvent.click(first)
    expect(b.selectSessionSpace).toHaveBeenLastCalledWith('a')
    expect(b.openSession).toHaveBeenLastCalledWith('s1')
    fireEvent.keyDown(second, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'Enter' })
    expect(b.openSession).toHaveBeenLastCalledWith('s1')
    expect(b.selectSessionSpace).toHaveBeenLastCalledWith('a')
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(second)
    fireEvent.keyDown(second, { key: ' ' })
    expect(b.openSession).toHaveBeenLastCalledWith('s2')
    expect(b.selectSessionSpace).toHaveBeenLastCalledWith('a')
    // An orphan Session opens the synthetic ungrouped-sessions space.
    act(() => {
      b.sessions.set(sessionState([
        summary('s1', 2, { running: true }),
        summary('s2', 1, { running: true }),
        summary('orphan', 3, { running: true }),
      ]))
    })
    fireEvent.click(document.querySelector('[data-session-id="orphan"]')!)
    expect(b.selectSessionSpace).toHaveBeenLastCalledWith(LOOSE_SPACE_KEY)
    expect(b.openSession).toHaveBeenLastCalledWith('orphan')
  })

})
