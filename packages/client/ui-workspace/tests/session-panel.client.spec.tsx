// @vitest-environment jsdom
/**
 * Left session panel component behavior.
 * spec: docs/plans/workspace-groups.md (Г4, Г7)
 * spec: docs/plans/session-tabs.md (Г2)
 * invariant: the panel shows only visible non-archived sessions of the chosen
 * space, sorted active/pinned/updatedAt, closes on outside pointer input, and
 * selects a row only when it is the active tab of the main Session.
 */
import { contextMenuHook, responsiveHooks, themeHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import type { SessionPanelProps, SessionPanelState, SessionRenameTarget } from '../src/client/contract/slots.ts'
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

/** Background-open callback the session panel adds for modified and middle clicks, typed locally for the base proof. */
type BackgroundSessionPanelProps = SessionPanelProps & {
  openTabInBackground: (sessionId: SessionId) => void
}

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
  renderSlot?: SessionPanelProps['renderSlot']
  renderFactorySlot?: SessionPanelProps['renderFactorySlot']
  useSessionAccess?: SessionPanelProps['useSessionAccess']
  contextMenuOpen?: Parameters<typeof contextMenuHook>[0]
  openTabs?: readonly string[]
} = {}) {
  const sessions = createSnapshotStore<SessionListState>(sessionState(options.sessions ?? []))
  const workspaces = createSnapshotStore<WorkspaceSnapshot>(workspaceState(
    options.workspaces ?? [], (options.archived ?? []).map(sid), (options.pinned ?? []).map(sid),
  ))
  const statuses = createSnapshotStore<SessionStatusSnapshot>(options.statuses ?? new Map())
  const panel = createSnapshotStore<SessionPanelState>(options.panel ?? { spaceId: null, open: false })
  const openTabs = createSnapshotStore<readonly SessionId[]>((options.openTabs ?? []).map(sid))
  const renameTarget = createSnapshotStore<SessionRenameTarget | null>(null)
  const closeSessionPanel = vi.fn(() => { panel.set({ ...panel.getSnapshot(), open: false }) })
  const openSession = vi.fn()
  const openTabInBackground = vi.fn()
  const startSession = vi.fn()
  const requestSessionRename = vi.fn((sessionId: SessionId, currentTitle: string) => {
    renameTarget.set({ sessionId, currentTitle })
  })
  const settleSessionRename = vi.fn(() => { renameTarget.set(null) })
  const renameSession = vi.fn(async () => {})
  const notifySessionRenameFailed = vi.fn()
  const notifyArchivedNotOpenable = vi.fn()
  const props: BackgroundSessionPanelProps = {
    useSessions: bindSnapshotSelector(sessions),
    useSessionStatus: bindSnapshotSelector(statuses),
    useWorkspaces: bindSnapshotSelector(workspaces),
    useSessionRenameTarget: bindSnapshotSelector(renameTarget),
    useContextMenuOpener: selector => selector(null),
    useHostInfo: selector => selector({ home: undefined, isLoopback: true }),
    ...allowAllAccess,
    ...(options.useSessionAccess === undefined ? {} : { useSessionAccess: options.useSessionAccess }),
    useSessionRetainInfo: () => undefined,
    usePanelInfo,
    useContextMenu: contextMenuHook(options.contextMenuOpen),
    ...responsiveHooks(), ...themeHooks(),
    useResource,
    useSessionPanel: bindSnapshotSelector(panel),
    useOpenTabs: bindSnapshotSelector(openTabs),
    closeSessionPanel,
    openSession,
    openTabInBackground,
    startSession,
    requestSessionRename,
    settleSessionRename,
    renameSession,
    notifySessionRenameFailed,
    notifyArchivedNotOpenable,
    renderSlot: options.renderSlot ?? vi.fn(() => null),
    renderFactorySlot: options.renderFactorySlot ?? vi.fn(() => null),
    t,
  }
  const view = render(<SessionPanel {...props} />)
  return {
    view, props, sessions, workspaces, statuses, panel, openTabs, renameTarget, closeSessionPanel, openSession,
    openTabInBackground, startSession,
    requestSessionRename, settleSessionRename, renameSession, notifySessionRenameFailed, notifyArchivedNotOpenable,
  }
}

function rowIds(): (string | null)[] {
  return Array.from(document.querySelectorAll('[data-session-id]')).map(el => el.getAttribute('data-session-id'))
}

function row(id: string): HTMLElement {
  return document.querySelector(`[data-session-id="${id}"]`) as HTMLElement
}

function selectedRowIds(): (string | null)[] {
  return Array.from(document.querySelectorAll('[data-session-id][aria-selected="true"]'))
    .map(el => el.getAttribute('data-session-id'))
}

describe('Session panel', () => {
  it('renders nothing while closed and opens with the selected space title, count, and search field', () => {
    const b = mount({ workspaces: [workspace('alpha', ['s1'])], sessions: [summary('s1', 1)] })
    expect(document.querySelector('[data-workspace-session-panel]')).toBeNull()
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    expect(document.querySelector('[data-workspace-session-panel]')).not.toBeNull()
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

  it('starts a Session drag with the row id and leaves blank rows undraggable', () => {
    mount({
      workspaces: [workspace('alpha', ['s1', 'blank'])],
      sessions: [summary('s1', 1), summary('blank', 2, { title: '', blank: true })],
      panel: { spaceId: wid('alpha'), open: true },
    })
    const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn() }
    const row = document.querySelector('[data-session-id="s1"]') as HTMLElement
    expect(row.getAttribute('draggable')).toBe('true')
    fireEvent.dragStart(row, { dataTransfer: transfer })
    expect(transfer.effectAllowed).toBe('copy')
    expect(transfer.setData).toHaveBeenCalledWith('application/x-dsh-session', 's1')
    expect(document.querySelector('[data-session-id="blank"]')?.getAttribute('draggable')).toBe('false')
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

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('opens a row in the background on middle click and Ctrl/Meta click without switching the main session', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['s1', 's2', 's3'])],
      sessions: [
        summary('s1', 3, { retainedBy: { mainView: 1 } }),
        summary('s2', 2),
        summary('s3', 1),
      ],
      openTabs: ['s1'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })
    fireEvent(row('s2'), middle)
    expect(middle.defaultPrevented).toBe(true)
    expect(b.openTabInBackground).toHaveBeenCalledWith(sid('s2'))
    expect(b.openSession).not.toHaveBeenCalled()

    fireEvent.click(row('s3'), { ctrlKey: true })
    expect(b.openTabInBackground).toHaveBeenLastCalledWith(sid('s3'))
    expect(b.openSession).not.toHaveBeenCalled()

    fireEvent.click(row('s3'), { metaKey: true })
    expect(b.openTabInBackground).toHaveBeenCalledTimes(3)
    expect(b.openSession).not.toHaveBeenCalled()

    fireEvent.click(row('s2'))
    expect(b.openSession).toHaveBeenCalledExactlyOnceWith(sid('s2'))
    expect(b.openTabInBackground).toHaveBeenCalledTimes(3)
  })

  // spec: docs/plans/session-tabs-management.md (Г4)
  it('does not background-open an archived row on modified or middle click', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['old'])],
      sessions: [summary('old', 1)],
      archived: ['old'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    fireEvent.click(screen.getByRole('button', { name: '归档 1' }))
    fireEvent.click(row('old'), { ctrlKey: true })
    fireEvent(row('old'), new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }))
    expect(b.openTabInBackground).not.toHaveBeenCalled()
    expect(b.openSession).not.toHaveBeenCalled()
    expect(b.notifyArchivedNotOpenable).toHaveBeenCalledTimes(2)
  })

  it('shows the non-archived count in the header like the Workspace card and switches to the archive count in archive view', () => {
    mount({
      workspaces: [workspace('alpha', ['s1', 's2', 'old'])],
      sessions: [summary('s1', 2), summary('s2', 1), summary('old', 3)],
      archived: ['old'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    const headerTitle = screen.getByTitle('alpha')
    expect(headerTitle.parentElement?.textContent).toBe('alpha2')
    fireEvent.click(screen.getByRole('button', { name: '归档 1' }))
    expect(headerTitle.parentElement?.textContent).toBe('alpha1')
  })

  /**
   * spec: docs/plans/session-tabs.md (Г2)
   * invariant: a row is selected only when it is the active tab: the main
   * Session present in the open tab list.
   */
  it('selects the main Session row only while it is an open tab', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['main', 'other'])],
      sessions: [summary('main', 2, { retainedBy: { mainView: 1 } }), summary('other', 1)],
      openTabs: ['main', 'other'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(selectedRowIds()).toEqual(['main'])
    expect(row('other').getAttribute('aria-selected')).toBe('false')

    act(() => { b.openTabs.set([sid('other')]) })
    expect(selectedRowIds()).toEqual([])
    expect(row('main').getAttribute('aria-selected')).toBe('false')
  })

  /** spec: docs/plans/session-tabs.md (Г2) — К2.1: без основной сессии ни одна строка не выделена. */
  it('selects no row when the main area shows no Session', () => {
    mount({
      workspaces: [workspace('alpha', ['one', 'two'])],
      sessions: [summary('one', 2), summary('two', 1)],
      openTabs: ['one', 'two'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(selectedRowIds()).toEqual([])
  })

  /**
   * spec: docs/plans/session-tabs.md (Г2)
   * invariant: a hidden-origin main Session selects no ancestor row and no row at all.
   */
  it('selects no ancestor row when the main area shows a hidden-origin Session', () => {
    mount({
      workspaces: [workspace('alpha', ['parent'])],
      sessions: [
        summary('parent', 2),
        summary('child', 3, { origin: 'subagent', parentId: sid('parent'), retainedBy: { mainView: 1 } }),
      ],
      openTabs: ['parent', 'child'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(selectedRowIds()).toEqual([])
    expect(row('parent').getAttribute('aria-selected')).toBe('false')
  })

  /**
   * spec: docs/plans/session-tabs.md (Г2)
   * invariant: running and waiting rows keep their status indicators without
   * becoming the selected row unless they are the active tab.
   */
  it('keeps status indicators on non-main active rows without selecting them', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('running'), { running: true, pendingInteraction: undefined, completionUnread: false, completionFailed: false }],
      [sid('waiting'), { running: false, pendingInteraction: { kind: 'approval' } as never, completionUnread: false, completionFailed: false }],
    ])
    mount({
      workspaces: [workspace('alpha', ['running', 'waiting'])],
      sessions: [summary('running', 2), summary('waiting', 1)],
      statuses,
      openTabs: ['running'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(selectedRowIds()).toEqual([])
    expect(row('running').querySelector('[data-state="ongoing"]')).not.toBeNull()
    expect(row('waiting').querySelector('[data-state="warning"]')).not.toBeNull()
  })

  it('closes from its close button and from pointer input outside the panel', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['s1'])],
      sessions: [summary('s1', 1)],
      panel: { spaceId: wid('alpha'), open: true },
    })
    fireEvent.click(screen.getByLabelText('关闭面板'))
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(1)
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    document.body.appendChild(menu)
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    fireEvent.pointerDown(menu)
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(1)
    menu.remove()
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    fireEvent.pointerDown(document.body)
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(2)
    act(() => { b.panel.set({ spaceId: wid('alpha'), open: true }) })
    fireEvent.pointerDown(screen.getByPlaceholderText('搜索会话名称'))
    expect(b.closeSessionPanel).toHaveBeenCalledTimes(2)
  })

  it('resizes from the right edge, clamps to the minimum, and restores the persisted width', () => {
    mount({
      workspaces: [workspace('alpha', ['s1'])],
      sessions: [summary('s1', 1)],
      panel: { spaceId: wid('alpha'), open: true },
    })
    const panel = document.querySelector('[data-workspace-session-panel]') as HTMLElement
    const handle = panel.querySelector('[data-panel-resize]') as HTMLElement
    const captured = new Set<number>()
    handle.setPointerCapture = (id) => { captured.add(id) }
    handle.releasePointerCapture = (id) => { captured.delete(id) }
    handle.hasPointerCapture = id => captured.has(id)
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({
      width: 320, height: 600, top: 0, left: 0, right: 320, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })
    Object.defineProperty(panel.parentElement as HTMLElement, 'clientWidth', { configurable: true, value: 900 })
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})

    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 400 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 520 })
    expect(panel.style.width).toBe('440px')
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 520 })
    expect(localStorage.getItem('dsh.sessionPanel.width')).toBe('440')
    expect(panel.style.width).toBe('440px')

    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 400 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 0 })
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 0 })
    expect(localStorage.getItem('dsh.sessionPanel.width')).toBe('240')
    expect(panel.style.width).toBe('240px')

    cleanup()
    vi.restoreAllMocks()
    mount({
      workspaces: [workspace('alpha', ['s1'])],
      sessions: [summary('s1', 1)],
      panel: { spaceId: wid('alpha'), open: true },
    })
    const restored = document.querySelector('[data-workspace-session-panel]') as HTMLElement
    expect(restored.style.width).toBe('240px')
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
    expect(document.querySelector('[data-workspace-session-panel]')).toBeNull()
  })

  it('shows the quick action strip and row seats for non-blank rows, hides blocked origins, and omits actions for blank rows', () => {
    const slotCalls: { key: string; owner: { sessionId: SessionId; displayTitle?: string } }[] = []
    const renderSlot = ((key: string, owner: { sessionId: SessionId; displayTitle?: string }) => {
      slotCalls.push({ key, owner })
      if (key === 'sidebar.session.row.leading') return <span data-testid={`leading-${owner.sessionId}`}>lead</span>
      if (key === 'sidebar.session.row.trailing') return <span data-testid={`trailing-${owner.sessionId}`}>trail</span>
      if (key === 'sidebar.workspaces.session.row.action') {
        return <button type="button" aria-label={`slot action ${owner.sessionId}`}>action</button>
      }
      return null
    }) as SessionPanelProps['renderSlot']
    const factoryCalls: { name: string; props: { target: unknown; label: string } }[] = []
    const renderFactorySlot = ((name: string, props: { target: unknown; label: string }) => {
      factoryCalls.push({ name, props })
      if (name !== 'contextMenu.button') return null
      return <button type="button" aria-label={props.label}>menu</button>
    }) as SessionPanelProps['renderFactorySlot']
    mount({
      workspaces: [workspace('alpha', ['normal', 'blank', 'sub', 'side', 'mission', 'rewind'])],
      sessions: [
        summary('normal', 1, { title: 'Normal title' }), summary('blank', 2, { title: '', blank: true }),
        summary('sub', 3, { origin: 'subagent' }), summary('side', 4, { origin: 'side' }),
        summary('mission', 5, { origin: 'mission' }), summary('rewind', 6, { origin: 'rewind' }),
      ],
      panel: { spaceId: wid('alpha'), open: true },
      renderSlot,
      renderFactorySlot,
    })
    expect(new Set(rowIds())).toEqual(new Set(['normal', 'blank', 'rewind']))
    const normalRow = document.querySelector('[data-session-id="normal"]') as HTMLElement
    expect(within(normalRow).getByRole('button', { name: 'slot action normal' })).toBeTruthy()
    expect(within(normalRow).getByRole('button', { name: '会话“Normal title”的操作' })).toBeTruthy()
    expect(within(normalRow).getByTestId('leading-normal')).toBeTruthy()
    expect(within(normalRow).getByTestId('trailing-normal')).toBeTruthy()
    const blankRow = document.querySelector('[data-session-id="blank"]') as HTMLElement
    expect(within(blankRow).queryByRole('button')).toBeNull()
    expect(slotCalls).toContainEqual({
      key: 'sidebar.workspaces.session.row.action',
      owner: { sessionId: sid('normal'), displayTitle: 'Normal title' },
    })
    expect(slotCalls.some(call => call.key === 'sidebar.workspaces.session.row.action'
      && call.owner.sessionId === sid('blank'))).toBe(false)
    expect(factoryCalls).toContainEqual({
      name: 'contextMenu.button',
      props: expect.objectContaining({
        target: { kind: 'session', value: { sessionId: sid('normal'), displayTitle: 'Normal title' } },
      }),
    })
    expect(factoryCalls.some(call => call.name === 'contextMenu.button'
      && (call.props.target as { value?: { sessionId?: SessionId } }).value?.sessionId === sid('blank'))).toBe(false)
  })

  it('binds the shared context menu target to non-blank Session rows only', () => {
    const open = vi.fn()
    mount({
      workspaces: [workspace('alpha', ['normal', 'blank'])],
      sessions: [summary('normal', 1, { title: 'Normal' }), summary('blank', 2, { title: '', blank: true })],
      panel: { spaceId: wid('alpha'), open: true },
      contextMenuOpen: open,
    })
    fireEvent.contextMenu(document.querySelector('[data-session-id="normal"]') as HTMLElement)
    expect(open).toHaveBeenCalledWith(
      { kind: 'session', value: { sessionId: sid('normal'), displayTitle: 'Normal' } },
      expect.any(Object),
      expect.any(String),
    )
    fireEvent.contextMenu(document.querySelector('[data-session-id="blank"]') as HTMLElement)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('renames a Session inline on Enter/blur, cancels Escape, skips blank but writes unchanged titles, and reports host rejection', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const b = mount({
        workspaces: [workspace('alpha', ['s1'])],
        sessions: [summary('s1', 1, { title: 'Old title' })],
        panel: { spaceId: wid('alpha'), open: true },
      })
      const title = () => screen.getByText('Old title')
      fireEvent.doubleClick(title())
      const input = screen.getByLabelText<HTMLInputElement>('会话名称')
      expect(input.value).toBe('Old title')
      fireEvent.change(input, { target: { value: '  New title  ' } })
      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
      expect(b.renameSession).not.toHaveBeenCalled()
      await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }) })
      expect(b.renameSession).toHaveBeenLastCalledWith(sid('s1'), 'New title')
      expect(b.settleSessionRename).toHaveBeenCalled()

      fireEvent.doubleClick(title())
      const blurInput = screen.getByLabelText<HTMLInputElement>('会话名称')
      fireEvent.change(blurInput, { target: { value: 'Blur title' } })
      fireEvent.blur(blurInput)
      expect(b.renameSession).toHaveBeenLastCalledWith(sid('s1'), 'Blur title')

      const renameCalls = b.renameSession.mock.calls.length
      fireEvent.doubleClick(title())
      const escapeInput = screen.getByLabelText<HTMLInputElement>('会话名称')
      fireEvent.change(escapeInput, { target: { value: 'Discard me' } })
      fireEvent.keyDown(escapeInput, { key: 'Escape' })
      expect(b.renameSession).toHaveBeenCalledTimes(renameCalls)
      expect(screen.queryByLabelText('会话名称')).toBeNull()

      fireEvent.doubleClick(title())
      const emptyInput = screen.getByLabelText<HTMLInputElement>('会话名称')
      fireEvent.change(emptyInput, { target: { value: '   ' } })
      fireEvent.blur(emptyInput)
      expect(b.renameSession).toHaveBeenCalledTimes(renameCalls)
      fireEvent.doubleClick(title())
      fireEvent.blur(screen.getByLabelText<HTMLInputElement>('会话名称'))
      expect(b.renameSession).toHaveBeenLastCalledWith(sid('s1'), 'Old title')
      expect(b.renameSession).toHaveBeenCalledTimes(renameCalls + 1)

      b.renameSession.mockRejectedValueOnce(new Error('host refused'))
      fireEvent.doubleClick(title())
      const failingInput = screen.getByLabelText<HTMLInputElement>('会话名称')
      fireEvent.change(failingInput, { target: { value: 'Rejected title' } })
      await act(async () => { fireEvent.keyDown(failingInput, { key: 'Enter' }) })
      await waitFor(() => { expect(b.notifySessionRenameFailed).toHaveBeenCalled() })
      expect(screen.getByText('Old title')).toBeTruthy()
    } finally {
      warn.mockRestore()
    }
  })

  it('opens the inline editor from a shared rename request and refuses double-click rename without access', () => {
    const denied = mount({
      workspaces: [workspace('alpha', ['s1'])],
      sessions: [summary('s1', 1, { title: 'Old title' })],
      panel: { spaceId: wid('alpha'), open: true },
      useSessionAccess: (_id, action: string) => action !== 'session/rename',
    })
    fireEvent.doubleClick(screen.getByText('Old title'))
    expect(screen.queryByLabelText('会话名称')).toBeNull()
    act(() => { denied.renameTarget.set({ sessionId: sid('s1'), currentTitle: 'Old title' }) })
    expect(screen.getByLabelText<HTMLInputElement>('会话名称').value).toBe('Old title')
  })

  it('toggles the archive view, excludes archived Sessions from the normal list and name search, and returns to sessions', () => {
    const renderSlot = vi.fn(() => null)
    mount({
      workspaces: [workspace('alpha', ['live', 'gone', 'hidden'])],
      sessions: [
        summary('live', 1, { title: 'Live session' }), summary('gone', 2, { title: 'Gone session' }),
        summary('hidden', 3, { title: 'Hidden session', origin: 'subagent' }),
      ],
      archived: ['gone', 'hidden'],
      panel: { spaceId: wid('alpha'), open: true },
      renderSlot,
    })
    expect(rowIds()).toEqual(['live'])
    expect(screen.getByTitle('alpha').parentElement?.textContent).toBe('alpha1')
    const toggle = screen.getByRole('button', { name: '归档 1' })
    const search = screen.getByPlaceholderText('搜索会话名称')
    fireEvent.change(search, { target: { value: 'Gone' } })
    expect(rowIds()).toEqual([])
    expect(screen.getByText('没有匹配的会话')).toBeTruthy()
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.click(toggle)
    expect(rowIds()).toEqual(['gone'])
    expect(screen.getByRole('button', { name: '返回会话' })).toBeTruthy()
    expect(renderSlot).toHaveBeenCalledWith('sidebar.workspaces.session.row.action', {
      sessionId: sid('gone'), displayTitle: 'Gone session',
    })
    expect(screen.queryByText('Hidden session')).toBeNull()
    expect(screen.getByTitle('alpha').parentElement?.textContent).toBe('alpha1')
    fireEvent.click(screen.getByRole('button', { name: '返回会话' }))
    expect(rowIds()).toEqual(['live'])
    fireEvent.click(screen.getByRole('button', { name: '归档 1' }))
    expect(rowIds()).toEqual(['gone'])
  })

  it('shows archived orphan Sessions only in the loose archive toggle, hides origin-hidden rows everywhere, and counts visible sessions', () => {
    mount({
      workspaces: [],
      sessions: [
        summary('o1', 3, { title: 'Orphan one' }), summary('o2', 2, { title: 'Orphan two' }),
        summary('archived', 1, { title: 'Archived orphan' }),
        summary('hidden-archive', 4, { title: 'Hidden archived', origin: 'mission' }),
        summary('hidden-live', 5, { title: 'Hidden live', origin: 'subagent' }),
      ],
      archived: ['archived', 'hidden-archive'],
      panel: { spaceId: LOOSE_SPACE_KEY, open: true },
    })
    expect(rowIds()).toEqual(['o1', 'o2'])
    expect(screen.getByTitle('未分组').parentElement?.textContent).toBe('未分组2')
    expect(screen.getByRole('button', { name: '归档 1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '归档 1' }))
    expect(rowIds()).toEqual(['archived'])
    expect(screen.getByTitle('未分组').parentElement?.textContent).toBe('未分组1')
    expect(screen.queryByText('Hidden archived')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '返回会话' }))
    expect(rowIds()).toEqual(['o1', 'o2'])
  })

  it('resets the archive view when the selected space changes or is selected again', () => {
    const b = mount({
      workspaces: [workspace('alpha', ['a-live', 'a-arch']), workspace('beta', ['b-live', 'b-arch'])],
      sessions: [
        summary('a-live', 1, { title: 'Alpha live' }), summary('a-arch', 2, { title: 'Alpha archived' }),
        summary('b-live', 3, { title: 'Beta live' }), summary('b-arch', 4, { title: 'Beta archived' }),
      ],
      archived: ['a-arch', 'b-arch'],
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(rowIds()).toEqual(['a-live'])
    fireEvent.click(screen.getByRole('button', { name: '归档 1' }))
    expect(rowIds()).toEqual(['a-arch'])
    act(() => { b.panel.set({ spaceId: wid('beta'), open: true }) })
    expect(rowIds()).toEqual(['b-live'])
    expect(screen.getByRole('button', { name: '归档 1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '归档 1' }))
    expect(rowIds()).toEqual(['b-arch'])
    act(() => { b.panel.set({ ...b.panel.getSnapshot() }) })
    expect(rowIds()).toEqual(['b-live'])
  })

  it('shows the unread marker without making the row active or changing its sorted position', () => {
    const statuses: SessionStatusSnapshot = new Map([
      [sid('unread'), {
        running: false, pendingInteraction: undefined, completionUnread: true, completionFailed: false,
      }],
    ])
    mount({
      workspaces: [workspace('alpha', ['unread', 'newer'])],
      sessions: [summary('unread', 1, { title: 'Older unread' }), summary('newer', 2, { title: 'Newer' })],
      statuses,
      panel: { spaceId: wid('alpha'), open: true },
    })
    expect(rowIds()).toEqual(['newer', 'unread'])
    const unreadRow = document.querySelector('[data-session-id="unread"]') as HTMLElement
    expect(within(unreadRow).getByText('未读')).toBeTruthy()
    expect(unreadRow.querySelector('[data-state="done"]')).not.toBeNull()
  })

  it('opens the Session hover card with the hover seat and directory', async () => {
    const renderSlot = vi.fn(() => null)
    mount({
      workspaces: [workspace('alpha', ['s1'])],
      sessions: [summary('s1', 1, { title: 'Hover me', cwd: '/projects/alpha' })],
      panel: { spaceId: wid('alpha'), open: true },
      renderSlot,
    })
    fireEvent.pointerEnter(document.querySelector('[data-session-id="s1"]') as HTMLElement)
    await waitFor(() => {
      expect(renderSlot).toHaveBeenCalledWith('sidebar.session.row.hover', { sessionId: sid('s1') })
    }, { timeout: 2500 })
    expect(screen.getByText('/projects/alpha')).toBeTruthy()
  })
})
