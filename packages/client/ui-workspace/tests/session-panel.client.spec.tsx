// @vitest-environment jsdom
/**
 * Left session panel component behavior.
 * spec: docs/plans/workspace-groups.md (Г4, Г7)
 * invariant: the panel shows only visible non-archived sessions of the chosen
 * space, sorted active/pinned/updatedAt, and closes on outside pointer input.
 */
import { contextMenuHook, responsiveHooks, themeHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import type { SessionPanelProps, SessionPanelState } from '../src/client/contract/slots.ts'
import { LOOSE_SPACE_KEY } from '../src/client/groups.ts'
import { SessionPanel } from '../src/client/groups/SessionPanel.tsx'
import { zh } from '../src/client/locales.ts'

const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })
const t: SessionPanelProps['t'] = makeTranslate(zh, commonZh)
const sid = (id: string) => id as SessionId
const wid = (id: string) => id as WorkspaceId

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
  archivedSessionIds: readonly SessionId[] = [],
  pinnedSessionIds: readonly SessionId[] = [],
): WorkspaceSnapshot => ({
  items, archivedSessionIds, pinnedSessionIds, state: 'idle', phase: 'ready', error: null,
})

function mount(options: {
  workspaces?: WorkspaceView[]
  sessions?: SessionSummary[]
  panel?: SessionPanelState
  archived?: readonly string[]
  pinned?: readonly string[]
  statuses?: SessionStatusSnapshot
} = {}) {
  const sessions = createSnapshotStore<SessionListState>(sessionState(options.sessions ?? []))
  const workspaces = createSnapshotStore<WorkspaceSnapshot>(workspaceState(
    options.workspaces ?? [], (options.archived ?? []).map(sid), (options.pinned ?? []).map(sid),
  ))
  const statuses = createSnapshotStore<SessionStatusSnapshot>(options.statuses ?? new Map())
  const panel = createSnapshotStore<SessionPanelState>(options.panel ?? { spaceId: null, open: false })
  const closeSessionPanel = vi.fn(() => { panel.set({ ...panel.getSnapshot(), open: false }) })
  const openSession = vi.fn()
  const startSession = vi.fn()
  const props: SessionPanelProps = {
    useSessions: bindSnapshotSelector(sessions),
    useSessionStatus: bindSnapshotSelector(statuses),
    useWorkspaces: bindSnapshotSelector(workspaces),
    ...allowAllAccess,
    useSessionRetainInfo: () => undefined,
    usePanelInfo,
    useContextMenu: contextMenuHook(),
    ...responsiveHooks(), ...themeHooks(),
    useResource,
    useSessionPanel: bindSnapshotSelector(panel),
    closeSessionPanel,
    openSession,
    startSession,
    t,
  }
  const view = render(<SessionPanel {...props} />)
  return { view, props, sessions, workspaces, statuses, panel, closeSessionPanel, openSession, startSession }
}

function rowIds(): (string | null)[] {
  return Array.from(document.querySelectorAll('[data-session-id]')).map(el => el.getAttribute('data-session-id'))
}

describe('Session panel', () => {
  it('renders nothing while closed and opens with the selected space title, count, and search field', () => {
    const b = mount({ workspaces: [workspace('alpha', ['s1'])], sessions: [summary('s1', 1)] })
    expect(document.querySelector('[data-session-panel]')).toBeNull()
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    expect(document.querySelector('[data-session-panel]')).not.toBeNull()
    expect(screen.getByText('alpha')).toBeTruthy()
    expect(screen.getByText('1')).toBeTruthy()
    expect(screen.getByPlaceholderText('搜索会话名称')).toBeTruthy()
  })

  it('uses the localized default Workspace name for an automatically named Workspace', () => {
    mount({
      workspaces: [workspace('alpha', ['s1'], 'default-workspace')],
      sessions: [summary('s1', 1)],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(screen.getByText('默认工作区')).toBeTruthy()
  })

  it('sorts active first, then pinned within active and idle groups, then updatedAt descending', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('idle-pinned'), { running: false, pendingInteraction: undefined, completionUnread: false, completionFailed: false }],
      [sid('active-wait'), { running: false, pendingInteraction: { kind: 'approval' } as never, completionUnread: false, completionFailed: false }],
      [sid('active-run'), { running: true, pendingInteraction: undefined, completionUnread: false, completionFailed: false }],
    ])
    mount({
      workspaces: [workspace('alpha', ['idle-old', 'idle-new', 'idle-pinned', 'active-wait', 'active-run', 'active-run-pinned'])],
      sessions: [
        summary('idle-old', 1), summary('idle-new', 9), summary('idle-pinned', 2),
        summary('active-wait', 5), summary('active-run', 3), summary('active-run-pinned', 4, { running: true }),
      ],
      pinned: ['idle-pinned', 'active-run-pinned'],
      statuses,
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(rowIds()).toEqual([
      'active-run-pinned', 'active-wait', 'active-run',
      'idle-pinned', 'idle-new', 'idle-old',
    ])
  })

  it('filters rows by displayed name and shows localized empty copy for no matches or an empty space', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['a', 'b', 'blank'])],
      sessions: [summary('a', 1, { title: 'Alpha task' }), summary('b', 2, { title: 'Beta task' }), summary('blank', 3, { title: '', blank: true })],
      panel: { spaceId: wid('alpha'), open: true },
    })
    const input = screen.getByPlaceholderText('搜索会话名称')
    fireEvent.change(input, { target: { value: 'ALPHA' } })
    expect(rowIds()).toEqual(['a'])
    fireEvent.change(input, { target: { value: 'missing' } })
    expect(screen.getByText('没有匹配的会话')).toBeTruthy()
    fireEvent.change(input, { target: { value: '' } })
    expect(rowIds()).toEqual(['blank', 'b', 'a'])
    // A space with no sessions shows its own localized empty state.
    act(() => {
      b.workspaces.set({ ...b.workspaces.getSnapshot(), items: [workspace('empty', [])] })
      b.panel.set({ spaceId: wid('empty'), open: true })
    })
    expect(screen.getByText('此工作区还没有会话')).toBeTruthy()
  })

  it('uses the untitled label for unnamed rows, opens a session on click, and starts a session from the header', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['unnamed'])],
      sessions: [summary('unnamed', 1, { title: '' })],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(screen.getByText('未命名')).toBeTruthy()
    fireEvent.click(screen.getByText('未命名'))
    expect(b.openSession).toHaveBeenCalledWith('unnamed')
    fireEvent.click(screen.getByLabelText('在“alpha”中新建会话'))
    expect(b.startSession).toHaveBeenCalledWith('alpha')
  })

  it('closes from its close button and from pointer input outside the panel', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['s1'])],
      sessions: [summary('s1', 1)],
      panel: { spaceId: wid('alpha'), open: true },
    })
    fireEvent.click(screen.getByLabelText('关闭面板'))
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(1)
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    fireEvent.pointerDown(document.body)
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(2)
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    fireEvent.pointerDown(screen.getByPlaceholderText('搜索会话名称'))
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(2)
  })

  it('shows orphan sessions in the loose group, excludes archived and hidden origins, and has no new-session button', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['owned'])],
      sessions: [
        summary('owned', 1),
        summary('orphan', 2),
        summary('rewind', 3, { origin: 'rewind' }),
        summary('subagent', 4, { origin: 'subagent' }),
        summary('mission', 5, { origin: 'mission' }),
        summary('side', 6, { origin: 'side' }),
        summary('archived', 7),
      ],
      archived: ['archived'],
      panel: { spaceId: LOOSE_SPACE_KEY, open: true },
    })
    expect(screen.getByText('未分组')).toBeTruthy()
    expect(rowIds()).toEqual(['rewind', 'orphan'])
    expect(screen.queryByLabelText(/新建会话/)).toBeNull()
    expect(screen.queryByRole('button', { name: /新会话/ })).toBeNull()
    fireEvent.click(screen.getByText('orphan'))
    expect(b.openSession).toHaveBeenCalledWith('orphan')
  })

  it('keeps sessions after their workspace registration is deleted and closes when a selected workspace disappears', async () => {
    const b = mount({
      workspaces: [workspace('gone', ['s1'])],
      sessions: [summary('s1', 1)],
      panel: { spaceId: wid('gone'), open: true },
    })
    expect(rowIds()).toEqual(['s1'])
    act(() => { b.workspaces.set({ ...b.workspaces.getSnapshot(), items: [] }) })
    await waitFor(() => { expect(b.closeSessionPanel).toHaveBeenCalled() })
    expect(document.querySelector('[data-session-panel]')).toBeNull()
  })
})
