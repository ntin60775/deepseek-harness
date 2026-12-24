// @vitest-environment jsdom
/**
 * Group sidebar component behavior.
 * spec: docs/plans/workspace-groups.md (Г3, Г4, Г6, Г7)
 * spec: docs/plans/session-tabs.md (Г2)
 * invariant: synthetic groups are always present with reserved colors and no
 * mutation controls; every card/group action reaches the corresponding command.
 */
import { contextMenuHook, responsiveHooks, themeHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  GroupColor, GroupId, WorkspaceGroupsLayout, WorkspaceGroupsSnapshot, WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import type {
  DirectoryFlowOwnerProps, SessionPanelState, WorkspaceGroupsBrowserProps, WorkspaceActionRequest,
} from '../src/client/contract/slots.ts'
import { createWorkspaceShortcutControls } from '../src/client/shortcuts.ts'
import { createWorkspaceViewStore } from '../src/client/stores.ts'
import { LOOSE_SPACE_KEY } from '../src/client/groups.ts'
import { WorkspaceGroupsBrowser } from '../src/client/groups/GroupsBrowser.tsx'
import { renderMenuButton } from './menu-button.tsx'
import { zh } from '../src/client/locales.ts'

const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })
const t: WorkspaceGroupsBrowserProps['t'] = makeTranslate(zh, commonZh)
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
const workspaceState = (items: readonly WorkspaceView[]): WorkspaceSnapshot => ({
  items, archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
})
const emptyLayout = (ungrouped: readonly string[] = []): WorkspaceGroupsLayout => ({
  groups: [], ungroupedWorkspaceIds: ungrouped.map(wid),
})
const groupsState = (layout: WorkspaceGroupsLayout): WorkspaceGroupsSnapshot => ({
  layout, state: 'idle', phase: 'ready', error: null,
})
const group = (id: string, workspaceIds: readonly string[], title = id, color: GroupColor = '#e08b46') => ({
  groupId: gid(id), title, color, workspaceIds: workspaceIds.map(wid),
})

interface HarnessOverrides {
  workspaces?: WorkspaceView[]
  layout?: WorkspaceGroupsLayout
  sessions?: SessionSummary[]
  statuses?: SessionStatusSnapshot
  panel?: SessionPanelState
  edit?: GroupId | null
  directoryOccupied?: boolean
  pinned?: readonly string[]
  archived?: readonly string[]
  renderSlot?: WorkspaceGroupsBrowserProps['renderSlot']
  renderFactorySlot?: WorkspaceGroupsBrowserProps['renderFactorySlot']
  useWorkspaceAccess?: WorkspaceGroupsBrowserProps['useWorkspaceAccess']
  searchSessions?: WorkspaceGroupsBrowserProps['searchSessions']
  searchResultLimit?: number
}

function mount(overrides: HarnessOverrides = {}) {
  const controls = createWorkspaceShortcutControls()
  const sessions = createSnapshotStore<SessionListState>(sessionState(overrides.sessions ?? []))
  const workspaceSnapshot = workspaceState(overrides.workspaces ?? [])
  const workspaces = createSnapshotStore<WorkspaceSnapshot>({
    ...workspaceSnapshot,
    pinnedSessionIds: (overrides.pinned ?? []).map(sid),
    archivedSessionIds: (overrides.archived ?? []).map(sid),
  })
  const groups = createSnapshotStore<WorkspaceGroupsSnapshot>(groupsState(overrides.layout ?? emptyLayout()))
  const updateLayout = (mutate: (layout: {
    groups: { groupId: GroupId; title: string; color: GroupColor; workspaceIds: WorkspaceId[] }[]
    ungroupedWorkspaceIds: WorkspaceId[]
  }) => void): void => {
    const current = groups.getSnapshot()
    const next = {
      groups: current.layout.groups.map(item => ({
        ...item, workspaceIds: [...item.workspaceIds],
      })),
      ungroupedWorkspaceIds: [...current.layout.ungroupedWorkspaceIds],
    }
    mutate(next)
    groups.set({ ...current, layout: next })
  }
  const statuses = createSnapshotStore<SessionStatusSnapshot>(overrides.statuses ?? new Map())
  const panel = createSnapshotStore<SessionPanelState>(overrides.panel ?? { spaceId: null, open: false })
  const edit = createSnapshotStore<GroupId | null>(overrides.edit ?? null)
  const workspaceEdit = createSnapshotStore<WorkspaceId | null>(null)
  const directory = createSnapshotStore(overrides.directoryOccupied ?? true)
  const actionRequest = createSnapshotStore<WorkspaceActionRequest | null>(null)
  const open = vi.fn()
  const startSession = vi.fn()
  const notifyGroupFailed = vi.fn()
  const openSessionPanel = vi.fn((spaceId, sessionId?: SessionId) => {
    panel.set({ spaceId, open: true })
    if (sessionId !== undefined) open(sessionId)
  })
  const closeSessionPanel = vi.fn(() => { panel.set({ ...panel.getSnapshot(), open: false }) })
  const setGroupEditTarget = vi.fn((groupId: GroupId | null) => { edit.set(groupId) })
  const setWorkspaceEditTarget = vi.fn((workspaceId: WorkspaceId | null) => { workspaceEdit.set(workspaceId) })
  const notifyWorkspaceRenameFailed = vi.fn()
  const renameWorkspace = vi.fn(async () => {})
  const deleteWorkspace = vi.fn(async () => {})
  const createGroup = vi.fn(async (title: string) => {
    const created = group(`group-${groups.getSnapshot().layout.groups.length + 1}`, [], title)
    updateLayout((layout) => { layout.groups = [...layout.groups, created] })
    return created
  })
  const renameGroup = vi.fn(async (groupId: GroupId, title: string) => {
    updateLayout((layout) => {
      layout.groups = layout.groups.map(item => item.groupId === groupId ? { ...item, title } : item)
    })
    return groups.getSnapshot().layout.groups.find(item => item.groupId === groupId)!
  })
  const deleteGroup = vi.fn(async (groupId: GroupId) => {
    updateLayout((layout) => {
      const target = layout.groups.find(item => item.groupId === groupId)
      layout.groups = layout.groups.filter(item => item.groupId !== groupId)
      if (target !== undefined) layout.ungroupedWorkspaceIds = [...layout.ungroupedWorkspaceIds, ...target.workspaceIds]
    })
  })
  const moveWorkspaceToGroup = vi.fn(async (workspaceId: WorkspaceId, groupId: GroupId | null, beforeWorkspaceId?: WorkspaceId) => {
    updateLayout((layout) => {
      layout.groups = layout.groups.map(item => ({
        ...item, workspaceIds: item.workspaceIds.filter(id => id !== workspaceId),
      }))
      layout.ungroupedWorkspaceIds = layout.ungroupedWorkspaceIds.filter(id => id !== workspaceId)
      const target = groupId === null
        ? layout.ungroupedWorkspaceIds
        : layout.groups.find(item => item.groupId === groupId)?.workspaceIds
      if (target === undefined) return
      const at = beforeWorkspaceId === undefined ? target.length : target.indexOf(beforeWorkspaceId)
      if (at === -1) target.push(workspaceId)
      else target.splice(at, 0, workspaceId)
    })
  })
  const moveGroup = vi.fn(async (groupId: GroupId, beforeGroupId?: GroupId) => {
    updateLayout((layout) => {
      const target = layout.groups.find(item => item.groupId === groupId)
      if (target === undefined) return
      const without = layout.groups.filter(item => item.groupId !== groupId)
      const at = beforeGroupId === undefined ? without.length : without.findIndex(item => item.groupId === beforeGroupId)
      const index = at === -1 ? without.length : at
      layout.groups = [...without.slice(0, index), target, ...without.slice(index)]
    })
  })
  const props: WorkspaceGroupsBrowserProps = {
    useWorkspaceActionRequest: bindSnapshotSelector(actionRequest),
    settleWorkspaceAction: () => { actionRequest.set(null) },
    useContextMenuOpener: selector => selector(null),
    useShortcuts: select => select([]),
    useWorkspaceShortcuts: bindSnapshotSelector(controls.state),
    requestSearch: controls.search,
    requestAddWorkspace: controls.add,
    closeAddWorkspace: controls.closeAdd,
    setDirectoryBusy: controls.directoryBusy,
    requestSessionRename: controls.rename,
    wide: true,
    expandSidebar: vi.fn(),
    useSessions: bindSnapshotSelector(sessions),
    useSessionStatus: bindSnapshotSelector(statuses),
    useSessionRetainInfo: () => undefined,
    usePanelInfo,
    useContextMenu: contextMenuHook(),
    ...responsiveHooks(), ...themeHooks(),
    useResource,
    useWorkspaces: bindSnapshotSelector(workspaces),
    ...allowAllAccess,
    ...(overrides.useWorkspaceAccess === undefined ? {} : { useWorkspaceAccess: overrides.useWorkspaceAccess }),
    useStore: bindSnapshotSelector(createWorkspaceViewStore().create()),
    actions: createWorkspaceViewStore().create().actions,
    startSession,
    open,
    searchSessions: overrides.searchSessions ?? vi.fn(async () => ({ items: [], hasMore: false })),
    searchResultLimit: overrides.searchResultLimit ?? 20,
    notifyArchivedNotOpenable: vi.fn(),
    renameWorkspace,
    deleteWorkspace,
    unarchiveSession: vi.fn(async () => {}),
    insertWorkspaceBefore: vi.fn(async () => {}),
    createWorkspace: vi.fn(async () => workspace('created', [])),
    useDirectoryFlow: bindSnapshotSelector(directory),
    useHostInfo: selector => selector({ home: undefined, isLoopback: true }),
    renderSlot: overrides.renderSlot ?? (() => null),
    renderFactorySlot: overrides.renderFactorySlot ?? renderMenuButton,
    t,
    createGroup,
    renameGroup,
    deleteGroup,
    moveWorkspaceToGroup,
    moveGroup,
    openSessionPanel,
    closeSessionPanel,
    setGroupEditTarget,
    notifyGroupFailed,
    setWorkspaceEditTarget,
    notifyWorkspaceRenameFailed,
    useWorkspaceGroups: bindSnapshotSelector(groups),
    useSessionPanel: bindSnapshotSelector(panel),
    useGroupEditTarget: bindSnapshotSelector(edit),
    useWorkspaceEditTarget: bindSnapshotSelector(workspaceEdit),
  }
  const view = render(<WorkspaceGroupsBrowser {...props} />)
  return {
    view, props, sessions, workspaces, groups, statuses, panel, edit, workspaceEdit, directory,
    open, startSession, openSessionPanel, closeSessionPanel, createGroup, renameGroup, deleteGroup,
    moveWorkspaceToGroup, moveGroup, setGroupEditTarget, setWorkspaceEditTarget, notifyGroupFailed,
    notifyWorkspaceRenameFailed, renameWorkspace, deleteWorkspace, actionRequest, controls,
  }
}

function card(workspaceId: string): HTMLElement {
  return document.querySelector(`[data-space-id="${workspaceId}"]`) as HTMLElement
}

describe('Workspace group sidebar', () => {
  it('renders real groups in layout order, then both synthetic groups, with cards and counts', () => {
    mount({
      workspaces: [workspace('a', ['s1', 's2']), workspace('b', [])],
      sessions: [summary('s1', 10), summary('s2', 20, { running: true })],
      layout: {
        groups: [group('g1', ['a'], 'Alpha', '#e08b46'), group('g2', ['b'], 'Beta', '#4fb3a5')],
        ungroupedWorkspaceIds: [],
      },
    })
    const groups = Array.from(document.querySelectorAll('[data-group-id], [data-group-key]')).map(el => el.getAttribute('data-group-id') ?? el.getAttribute('data-group-key'))
    expect(groups).toEqual(['g1', 'g2', '__ungrouped', '__loose'])
    expect(within(card('a')).getByText('a')).toBeTruthy()
    expect(card('a').textContent).toContain('2')
    const indicator = within(card('a')).getByTitle('活动会话数：1')
    expect(indicator.textContent).toBe('')
    expect(indicator.querySelector('[data-state="ongoing"]')).not.toBeNull()
    expect(within(card('a')).getByTitle('会话数：2').textContent).toBe('2')
    expect(screen.getByText('无分组')).toBeTruthy()
    expect(screen.getByText('未分组')).toBeTruthy()
  })

  /**
   * spec: docs/plans/session-tabs.md (Г2)
   * invariant: opening a space panel changes neither the main Session, the active
   * tab, nor the open tab list, and selects no Session row.
   */
  it('opens the panel for a space without selecting its top session or changing the main session', () => {
    const sessions = [
      summary('idle-old', 1, { retainedBy: { mainView: 1 } }),
      summary('pinned-idle', 2),
      summary('active', 3, { running: true }),
    ]
    const b = mount({
      workspaces: [workspace('a', ['idle-old', 'pinned-idle', 'active'])],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
      sessions,
      pinned: ['pinned-idle'],
    })
    fireEvent.click(card('a'))
    expect(b.openSessionPanel.mock.calls).toEqual([['a']])
    expect(b.open).not.toHaveBeenCalled()
    expect(b.startSession).not.toHaveBeenCalled()
    expect(b.panel.getSnapshot()).toEqual({ spaceId: wid('a'), open: true })
    b.openSessionPanel.mockClear()
    act(() => { b.panel.set({ spaceId: wid('a'), open: true }) })
    fireEvent.click(card('a'))
    // A repeated click keeps opening only the panel.
    expect(b.openSessionPanel.mock.calls).toEqual([['a']])
    expect(b.open).not.toHaveBeenCalled()

    b.openSessionPanel.mockClear()
    act(() => { b.panel.set({ spaceId: wid('other'), open: true }) })
    fireEvent.click(card('a'))
    expect(b.openSessionPanel.mock.calls).toEqual([['a']])
    expect(b.open).not.toHaveBeenCalled()
  })

  it('selects a space without sessions and opens the panel without choosing a session', () => {
    const b = mount({
      workspaces: [workspace('empty', [])],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('empty')] },
    })
    fireEvent.click(card('empty'))
    expect(b.openSessionPanel.mock.calls).toEqual([['empty']])
    expect(b.open).not.toHaveBeenCalled()
  })

  it('shows localized empty-group copy for an empty real group and the ungrouped bucket', () => {
    mount({
      workspaces: [],
      layout: {
        groups: [group('g1', [], 'Empty')],
        ungroupedWorkspaceIds: [],
      },
    })
    expect(screen.getByText('将工作区拖到此处')).toBeTruthy()
    expect(screen.getByText('没有未分组的工作区')).toBeTruthy()
  })

  it('renders no Session rows or old view-mode controls in the sidebar', () => {
    mount({
      workspaces: [workspace('a', ['s1'])],
      sessions: [summary('s1', 1, { title: 'Session one' })],
      layout: { groups: [group('g1', ['a'])], ungroupedWorkspaceIds: [] },
    })
    expect(screen.queryByRole('tree')).toBeNull()
    expect(document.querySelectorAll('[role="treeitem"]')).toHaveLength(0)
    expect(document.querySelectorAll('[data-session-id]')).toHaveLength(0)
    expect(screen.queryByLabelText('视图选项')).toBeNull()
    expect(screen.queryByText('分组方式')).toBeNull()
    expect(screen.queryByText('手动排序')).toBeNull()
    expect(screen.queryByText('筛选会话')).toBeNull()
  })

  it('selects a space with Enter and Space on its card', () => {
    const b = mount({
      workspaces: [workspace('a', ['s1'])],
      sessions: [summary('s1', 1)],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    fireEvent.keyDown(card('a'), { key: 'Enter' })
    expect(b.openSessionPanel.mock.calls).toEqual([['a']])
    b.openSessionPanel.mockClear()
    fireEvent.keyDown(card('a'), { key: ' ' })
    expect(b.openSessionPanel.mock.calls).toEqual([['a']])
  })

  it('mounts the Workspace delete dialog on the shared request', async () => {
    const b = mount({
      workspaces: [workspace('a', [], 'Alpha')],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    act(() => {
      b.actionRequest.set({
        action: 'delete', workspaceId: wid('a'), displayTitle: 'Alpha',
      })
    })
    expect((await screen.findAllByText('删除工作区')).length).toBeGreaterThan(0)
  })

  it('renames a Workspace inline on double click, Enter/blur commit, Escape cancels, and host rejection keeps the title', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const b = mount({
        workspaces: [workspace('a', [], 'Alpha')],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
      })
      fireEvent.doubleClick(screen.getByText('Alpha'))
      const input = screen.getByLabelText<HTMLInputElement>('工作区名称')
      expect(input.value).toBe('Alpha')
      fireEvent.change(input, { target: { value: '  Renamed  ' } })
      fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
      expect(b.renameWorkspace).not.toHaveBeenCalled()
      await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }) })
      expect(b.renameWorkspace).toHaveBeenCalledWith(wid('a'), 'Renamed')
      expect(b.setWorkspaceEditTarget).toHaveBeenCalledWith(null)

      fireEvent.doubleClick(screen.getByText('Alpha'))
      const blurInput = screen.getByLabelText<HTMLInputElement>('工作区名称')
      fireEvent.change(blurInput, { target: { value: 'Blurred' } })
      fireEvent.blur(blurInput)
      expect(b.renameWorkspace).toHaveBeenLastCalledWith(wid('a'), 'Blurred')

      const calls = b.renameWorkspace.mock.calls.length
      fireEvent.doubleClick(screen.getByText('Alpha'))
      const escapeInput = screen.getByLabelText<HTMLInputElement>('工作区名称')
      fireEvent.change(escapeInput, { target: { value: 'Discard' } })
      fireEvent.keyDown(escapeInput, { key: 'Escape' })
      expect(b.renameWorkspace).toHaveBeenCalledTimes(calls)
      expect(screen.queryByLabelText('工作区名称')).toBeNull()

      fireEvent.doubleClick(screen.getByText('Alpha'))
      fireEvent.blur(screen.getByLabelText<HTMLInputElement>('工作区名称'))
      expect(b.renameWorkspace).toHaveBeenCalledTimes(calls)

      fireEvent.doubleClick(screen.getByText('Alpha'))
      const emptyInput = screen.getByLabelText<HTMLInputElement>('工作区名称')
      fireEvent.change(emptyInput, { target: { value: '   ' } })
      fireEvent.keyDown(emptyInput, { key: 'Enter' })
      expect(b.renameWorkspace).toHaveBeenCalledTimes(calls)
      expect(screen.queryByLabelText('工作区名称')).toBeNull()

      b.renameWorkspace.mockRejectedValueOnce(new Error('name-conflict'))
      fireEvent.doubleClick(screen.getByText('Alpha'))
      const failingInput = screen.getByLabelText<HTMLInputElement>('工作区名称')
      fireEvent.change(failingInput, { target: { value: 'Conflict' } })
      await act(async () => { fireEvent.keyDown(failingInput, { key: 'Enter' }) })
      await waitFor(() => { expect(b.notifyWorkspaceRenameFailed).toHaveBeenCalled() })
      expect(screen.getByText('Alpha')).toBeTruthy()
    } finally {
      warn.mockRestore()
    }
  })

  it('starts inline Workspace rename from a shared edit target and keeps it hidden without rename access', () => {
    const b = mount({
      workspaces: [workspace('a', [], 'Alpha')],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    act(() => {
      b.workspaceEdit.set(wid('a'))
    })
    expect(screen.getByLabelText<HTMLInputElement>('工作区名称').value).toBe('Alpha')
    cleanup()
    mount({
      workspaces: [workspace('a', [], 'Alpha')],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
      useWorkspaceAccess: (_id: WorkspaceId, action: string) => action !== 'workspace/rename',
    })
    fireEvent.doubleClick(screen.getByText('Alpha'))
    expect(screen.queryByLabelText('工作区名称')).toBeNull()
  })

  it('pins an automatically named Workspace by writing its displayed localized title', async () => {
    const b = mount({
      workspaces: [workspace('a', [], 'default-workspace')],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    expect(screen.getByText('默认工作区')).toBeTruthy()
    fireEvent.doubleClick(screen.getByText('默认工作区'))
    const input = screen.getByLabelText<HTMLInputElement>('工作区名称')
    expect(input.value).toBe('默认工作区')
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }) })
    expect(b.renameWorkspace).toHaveBeenCalledWith(wid('a'), '默认工作区')
  })

  it('opens the Workspace hover card with its directory path', async () => {
    mount({
      workspaces: [workspace('a', [], 'Alpha')],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    fireEvent.pointerEnter(card('a'))
    expect(await screen.findByText('/projects/a', undefined, { timeout: 2500 })).toBeTruthy()
  })

  it('raises the localized group-failure notice when a group command rejects', async () => {
    const b = mount({
      workspaces: [workspace('a', [])],
      layout: { groups: [group('g1', ['a'], 'Alpha')], ungroupedWorkspaceIds: [] },
    })
    b.renameGroup.mockRejectedValueOnce(new Error('host refused'))
    fireEvent.doubleClick(screen.getByText('Alpha'))
    const input = screen.getByLabelText('分组名称') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Beta' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => { expect(b.notifyGroupFailed).toHaveBeenCalled() })
  })

  it('collapses a real group and the No group bucket by their headers', () => {
    mount({
      workspaces: [workspace('a', []), workspace('b', [])],
      layout: { groups: [group('g1', ['a'])], ungroupedWorkspaceIds: [wid('b')] },
    })
    expect(card('a')).toBeTruthy()
    fireEvent.click(screen.getByText('g1'))
    expect(card('a')).toBeNull()
    fireEvent.click(screen.getByText('g1'))
    expect(card('a')).toBeTruthy()
    fireEvent.click(screen.getByText('无分组'))
    expect(card('b')).toBeNull()
    fireEvent.click(screen.getByText('无分组'))
    expect(card('b')).toBeTruthy()
  })

  it('renames a group inline on double click, committing Enter/blur and cancelling Escape without blank writes', async () => {
    const b = mount({
      workspaces: [workspace('a', [])],
      layout: { groups: [group('g1', ['a'], 'Alpha')], ungroupedWorkspaceIds: [] },
    })
    fireEvent.doubleClick(screen.getByText('Alpha'))
    const input = screen.getByLabelText('分组名称') as HTMLInputElement
    fireEvent.change(input, { target: { value: '  Renamed  ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => { expect(b.renameGroup).toHaveBeenCalledWith('g1', 'Renamed') })

    fireEvent.doubleClick(screen.getByText('Renamed'))
    const second = screen.getByLabelText('分组名称') as HTMLInputElement
    fireEvent.change(second, { target: { value: '   ' } })
    fireEvent.blur(second)
    expect(b.renameGroup).toHaveBeenCalledTimes(1)

    fireEvent.doubleClick(screen.getByText('Renamed'))
    const third = screen.getByLabelText('分组名称') as HTMLInputElement
    fireEvent.change(third, { target: { value: 'Never' } })
    fireEvent.keyDown(third, { key: 'Escape' })
    expect(b.renameGroup).toHaveBeenCalledTimes(1)
  })

  it('clamps inline group titles by Unicode code points rather than UTF-16 units', () => {
    mount({
      workspaces: [workspace('a', [])],
      layout: { groups: [group('g1', ['a'], 'Alpha')], ungroupedWorkspaceIds: [] },
    })
    fireEvent.doubleClick(screen.getByText('Alpha'))
    const input = screen.getByLabelText('分组名称') as HTMLInputElement
    const forty = '😀'.repeat(40)
    fireEvent.change(input, { target: { value: `${forty}😀` } })
    expect(Array.from(input.value)).toHaveLength(40)
    expect(input.value).toBe(forty)
    expect(input.maxLength).toBe(80)
  })

  it('deletes a real group but offers no delete, drag, or rename controls on synthetic groups', () => {
    const b = mount({
      workspaces: [workspace('a', []), workspace('b', [])],
      layout: { groups: [group('g1', ['a'])], ungroupedWorkspaceIds: [wid('b')] },
    })
    expect(screen.getAllByLabelText('删除分组')).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('删除分组'))
    expect(b.deleteGroup).toHaveBeenCalledWith('g1')
    expect(screen.queryByLabelText('删除分组')).toBeNull()
    const ungrouped = document.querySelector('[data-group-key="__ungrouped"]') as HTMLElement
    const loose = document.querySelector('[data-group-key="__loose"]') as HTMLElement
    expect(ungrouped.firstElementChild?.getAttribute('draggable')).toBeNull()
    expect(loose.firstElementChild?.getAttribute('draggable')).toBeNull()
    fireEvent.doubleClick(screen.getByText('无分组'))
    expect(screen.queryByLabelText('分组名称')).toBeNull()
  })

  it('creates a new group with the client temporary name and opens inline rename', async () => {
    const b = mount({
      workspaces: [workspace('a', [])],
      layout: { groups: [group('g1', [], '新分组')], ungroupedWorkspaceIds: [] },
    })
    fireEvent.click(screen.getByLabelText('新分组'))
    await waitFor(() => { expect(b.createGroup).toHaveBeenCalledWith('新分组 2') })
    await waitFor(() => { expect(b.setGroupEditTarget).toHaveBeenCalledWith('group-2') })
    await waitFor(() => { expect(screen.getByLabelText('分组名称')).toBeTruthy() })
  })

  it('applies the reserved synthetic colors and excludes hidden-origin or archived sessions from counters', () => {
    mount({
      workspaces: [workspace('a', ['normal', 'hidden', 'archived', 'rewind'])],
      sessions: [
        summary('normal', 1),
        summary('hidden', 2, { origin: 'subagent' }),
        summary('archived', 3),
        summary('rewind', 4, { origin: 'rewind' }),
        summary('orphan', 5, { running: true }),
      ],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
      archived: ['archived'],
    })
    const ungrouped = document.querySelector('[data-group-key="__ungrouped"]') as HTMLElement
    const loose = document.querySelector('[data-group-key="__loose"]') as HTMLElement
    expect(ungrouped.style.getPropertyValue('--gc')).toBe('#6e6e76')
    expect(loose.style.getPropertyValue('--gc')).toBe('#8f7f6a')
    // Normal + rewind are visible; subagent and archived do not count.
    expect(ungrouped.textContent).toContain('2')
    expect(loose.textContent).toContain('1')
  })

  /**
   * spec: docs/plans/session-tabs.md (Г2)
   * invariant: the Ungrouped header opens its panel without selecting an orphan Session.
   */
  it('selects the ungrouped-sessions header and opens its panel without selecting a session', () => {
    const b = mount({
      workspaces: [workspace('a', ['owned'])],
      sessions: [summary('owned', 1), summary('orphan-old', 2), summary('orphan-new', 3)],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
    })
    fireEvent.click(screen.getByText('未分组'))
    expect(b.openSessionPanel.mock.calls).toEqual([[LOOSE_SPACE_KEY]])
    expect(b.open).not.toHaveBeenCalled()
  })

  it('computes orphan sessions from the visible catalog after the owning workspace disappears', () => {
    const b = mount({
      workspaces: [],
      sessions: [summary('left-behind', 1), summary('hidden', 2, { origin: 'side' })],
      layout: emptyLayout(),
    })
    const loose = document.querySelector('[data-group-key="__loose"]') as HTMLElement
    expect(loose.textContent).toContain('1')
    fireEvent.click(screen.getByText('未分组'))
    expect(b.openSessionPanel.mock.calls).toEqual([[LOOSE_SPACE_KEY]])
    expect(b.open).not.toHaveBeenCalled()
  })

  it('opens the existing directory flow from the add button and adopts a picked workspace', async () => {
    let picked = ''
    const renderSlot = ((_name: string, owner: DirectoryFlowOwnerProps) => owner.open
      ? (
        <button type="button" onClick={() => {
          picked = '/picked'
          owner.onPicked(picked)
        }}>
          pick
        </button>
      )
      : null) as WorkspaceGroupsBrowserProps['renderSlot']
    const b = mount({ renderSlot })
    fireEvent.click(screen.getByLabelText('添加工作区'))
    fireEvent.click(await screen.findByRole('button', { name: 'pick' }))
    await waitFor(() => { expect(b.props.createWorkspace).toHaveBeenCalledWith({ path: '/picked' }) })
    await waitFor(() => { expect(b.openSessionPanel).toHaveBeenCalledWith('created') })
    expect(picked).toBe('/picked')
  })

  it('renders the workspace context-menu button and passes the workspace target', () => {
    let capturedTarget: unknown
    const renderFactorySlot = ((_name: string, owner: unknown) => {
      capturedTarget = (owner as { target: unknown }).target
      return <button type="button" aria-label="space menu" />
    }) as WorkspaceGroupsBrowserProps['renderFactorySlot']
    mount({
      workspaces: [workspace('alpha', [], 'Alpha Workspace')],
      layout: { groups: [], ungroupedWorkspaceIds: [wid('alpha')] },
      renderFactorySlot,
    })
    expect(screen.getByLabelText('space menu')).toBeTruthy()
    expect(capturedTarget).toEqual({
      kind: 'workspace',
      value: { workspaceId: 'alpha', path: '/projects/alpha', displayTitle: 'Alpha Workspace' },
    })
  })

  it('moves a workspace by dragging its card onto another group', async () => {
    const b = mount({
      workspaces: [workspace('a', []), workspace('b', [])],
      layout: { groups: [group('g1', ['a']), group('g2', ['b'])], ungroupedWorkspaceIds: [] },
    })
    const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn() }
    fireEvent.dragStart(card('a'), { dataTransfer: transfer })
    const target = document.querySelector('[data-group-id="g2"]') as HTMLElement
    fireEvent.dragOver(target, { dataTransfer: transfer })
    fireEvent.drop(target, { dataTransfer: transfer })
    await waitFor(() => { expect(b.moveWorkspaceToGroup).toHaveBeenCalledWith('a', 'g2', undefined) })
    expect(transfer.setData).toHaveBeenCalledWith('text/plain', 'a')
  })

  it('reorders groups by dragging a group header onto another group', async () => {
    const b = mount({
      workspaces: [workspace('a', []), workspace('b', [])],
      layout: { groups: [group('g1', ['a']), group('g2', ['b'])], ungroupedWorkspaceIds: [] },
    })
    const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn() }
    const header = screen.getByText('g1').closest('[data-group-id="g1"]')!.querySelector('[draggable="true"]') as HTMLElement
    fireEvent.dragStart(header, { dataTransfer: transfer })
    const target = document.querySelector('[data-group-id="g2"]') as HTMLElement
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 40 } as DOMRect)
    fireEvent.dragOver(target, { dataTransfer: transfer, clientY: 35 })
    fireEvent.drop(target, { dataTransfer: transfer, clientY: 35 })
    await waitFor(() => { expect(b.moveGroup).toHaveBeenCalledWith('g1', undefined) })
  })

  /**
   * spec: docs/plans/session-tabs.md (Г2)
   * invariant: choosing a search result opens the Session and its tab through the shared open path.
   */
  it('shows a localized sidebar search for session names and opens the matching session on pick', () => {
    const b = mount({
      workspaces: [workspace('a', ['s1']), workspace('b', ['s2'])],
      sessions: [
        summary('s1', 1, { title: 'Alpha task' }),
        summary('s2', 2, { title: 'Alpha other' }),
        summary('blank', 3, { title: '', blank: true }),
      ],
      layout: { groups: [group('g1', ['b']), group('g2', ['a'])], ungroupedWorkspaceIds: [] },
    })
    fireEvent.change(screen.getByPlaceholderText('搜索会话名称'), { target: { value: 'alpha' } })
    const results = Array.from(document.querySelectorAll('[data-session-id]')).map(el => el.getAttribute('data-session-id'))
    // Layout order: group g1 (b → s2), then group g2 (a → s1).
    expect(results).toEqual(['s2', 's1'])
    fireEvent.click(document.querySelector('[data-session-id="s1"]')!)
    expect(b.openSessionPanel.mock.calls).toEqual([['a', 's1']])
    expect(b.open).toHaveBeenCalledWith('s1')
    expect(screen.queryByText('Alpha task')).toBeNull()
  })

  it('merges local title matches in layout order with host content hits, dedupes snippets, and filters hidden rows', async () => {
    vi.useFakeTimers()
    try {
      const searchSessions = vi.fn(async () => ({
        items: [
          { sessionId: sid('local-dup'), snippet: 'host snippet dup' },
          { sessionId: sid('host-only'), snippet: 'snippet host' },
          { sessionId: sid('content-only'), snippet: 'snippet content' },
          { sessionId: sid('orphan'), snippet: 'snippet orphan' },
          { sessionId: sid('archived'), snippet: 'snippet archived' },
          { sessionId: sid('hidden'), snippet: 'snippet hidden' },
          { sessionId: sid('side-hidden'), snippet: 'snippet side' },
          { sessionId: sid('mission-hidden'), snippet: 'snippet mission' },
          { sessionId: sid('blank'), snippet: 'snippet blank' },
        ],
        hasMore: false,
      }))
      const b = mount({
        workspaces: [
          workspace('a', ['local-dup', 'local-only', 'rewind', 'archived', 'hidden', 'side-hidden', 'mission-hidden', 'blank']),
          workspace('b', ['host-only', 'content-only']),
        ],
        sessions: [
          summary('local-dup', 10, { title: 'Needle duplicate' }),
          summary('local-only', 20, { title: 'Needle local' }),
          summary('rewind', 25, { title: 'Needle rewind', origin: 'rewind' }),
          summary('archived', 30, { title: 'Needle archived' }),
          summary('hidden', 40, { title: 'Needle hidden', origin: 'subagent' }),
          summary('side-hidden', 41, { title: 'Needle side', origin: 'side' }),
          summary('mission-hidden', 42, { title: 'Needle mission', origin: 'mission' }),
          summary('blank', 50, { title: 'Needle blank', blank: true }),
          summary('host-only', 60, { title: 'Unrelated title' }),
          summary('content-only', 70, { title: 'Content hit' }),
          summary('orphan', 80, { title: 'Needle orphan' }),
        ],
        layout: {
          groups: [group('g1', ['a'], 'Alpha'), group('g2', ['b'], 'Beta')],
          ungroupedWorkspaceIds: [],
        },
        archived: ['archived'],
        searchSessions,
      })
      fireEvent.change(screen.getByPlaceholderText('搜索会话名称'), { target: { value: 'needle' } })
      await act(async () => {
        vi.advanceTimersByTime(250)
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(searchSessions).toHaveBeenCalledWith('needle', expect.any(AbortSignal))
      // Local title matches follow the layout order (group g1 -> a, then the
      // orphan group); content-only rows follow in host order.
      expect(Array.from(document.querySelectorAll('[data-session-id]'))
        .map(el => el.getAttribute('data-session-id'))).toEqual([
        'local-dup', 'local-only', 'rewind', 'orphan', 'host-only', 'content-only',
      ])
      expect(document.querySelector('[data-session-id="local-dup"]')?.textContent).toContain('host snippet dup')
      expect(document.querySelector('[data-session-id="orphan"]')?.textContent).toContain('snippet orphan')
      expect(document.querySelector('[data-session-id="host-only"]')?.textContent).toContain('snippet host')
      expect(document.querySelector('[data-session-id="hidden"]')).toBeNull()
      expect(document.querySelector('[data-session-id="side-hidden"]')).toBeNull()
      expect(document.querySelector('[data-session-id="mission-hidden"]')).toBeNull()
      expect(document.querySelector('[data-session-id="archived"]')).toBeNull()
      expect(document.querySelector('[data-session-id="blank"]')).toBeNull()
      fireEvent.click(document.querySelector('[data-session-id="host-only"]')!)
      expect(b.openSessionPanel).toHaveBeenLastCalledWith('b', 'host-only')
      expect(b.open).toHaveBeenCalledWith('host-only')
    } finally {
      vi.useRealTimers()
    }
  })

  it('debounces host search by 250 ms, cancels the previous request, and keeps only the latest response', async () => {
    vi.useFakeTimers()
    try {
      const calls: {
        query: string
        signal: AbortSignal
        resolve: (value: {
          items: { sessionId: SessionId; snippet: string }[]
          hasMore: boolean
        }) => void
      }[] = []
      const searchSessions = vi.fn((query: string, signal: AbortSignal) => new Promise<{
        items: { sessionId: SessionId; snippet: string }[]
        hasMore: boolean
      }>((resolve) => { calls.push({ query, signal, resolve }) }))
      mount({
        workspaces: [workspace('a', [])],
        sessions: [summary('new-hit', 1, { title: 'Other new' }), summary('old-hit', 2, { title: 'Other old' })],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
        searchSessions,
      })
      const input = screen.getByPlaceholderText('搜索会话名称')
      fireEvent.change(input, { target: { value: 'first' } })
      await act(async () => { vi.advanceTimersByTime(100) })
      expect(searchSessions).not.toHaveBeenCalled()
      await act(async () => {
        vi.advanceTimersByTime(150)
        await Promise.resolve()
      })
      expect(searchSessions).toHaveBeenCalledTimes(1)
      expect(calls[0]?.query).toBe('first')
      expect(calls[0]?.signal.aborted).toBe(false)

      fireEvent.change(input, { target: { value: 'second' } })
      expect(calls[0]?.signal.aborted).toBe(true)
      await act(async () => {
        vi.advanceTimersByTime(250)
        await Promise.resolve()
      })
      expect(searchSessions).toHaveBeenCalledTimes(2)
      expect(calls[1]?.query).toBe('second')
      await act(async () => {
        calls[1]?.resolve({ items: [{ sessionId: sid('new-hit'), snippet: 'second snippet' }], hasMore: false })
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(document.querySelector('[data-session-id="new-hit"]')).not.toBeNull()

      await act(async () => {
        calls[0]?.resolve({ items: [{ sessionId: sid('old-hit'), snippet: 'stale snippet' }], hasMore: false })
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(document.querySelector('[data-session-id="old-hit"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves local title matches visible when the host content search fails', async () => {
    vi.useFakeTimers()
    try {
      const searchSessions = vi.fn(async () => { throw new Error('index unavailable') })
      mount({
        workspaces: [workspace('a', ['s1'])],
        sessions: [summary('s1', 1, { title: 'Needle local' })],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
        searchSessions,
      })
      fireEvent.change(screen.getByPlaceholderText('搜索会话名称'), { target: { value: 'needle' } })
      await act(async () => {
        vi.advanceTimersByTime(250)
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(document.querySelector('[data-session-id="s1"]')?.textContent).toContain('Needle local')
      expect(screen.queryByText('无匹配会话')).toBeNull()
      expect(screen.getByRole('status').textContent).toContain('文本搜索失败，仅显示标题匹配')
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the localized search error when the host fails with no local title match', async () => {
    vi.useFakeTimers()
    try {
      const searchSessions = vi.fn(async () => { throw new Error('index unavailable') })
      mount({
        workspaces: [workspace('a', ['s1'])],
        sessions: [summary('s1', 1, { title: 'Ordinary title' })],
        layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
        searchSessions,
      })
      fireEvent.change(screen.getByPlaceholderText('搜索会话名称'), { target: { value: 'missing' } })
      await act(async () => {
        vi.advanceTimersByTime(250)
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(screen.getByText('文本搜索失败，仅显示标题匹配')).toBeTruthy()
      expect(screen.getByText('无匹配会话')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('caps sidebar search results at the 20-row limit and shows the refine hint', async () => {
    vi.useFakeTimers()
    try {
      const ids = Array.from({ length: 25 }, (_, index) => `s${String(index + 1).padStart(2, '0')}`)
      mount({
        workspaces: [workspace('a', ids)],
        sessions: ids.map((id, index) => summary(id, index + 1, { title: `Needle ${id}` })),
        layout: { groups: [], ungroupedWorkspaceIds: [wid('a')] },
      })
      fireEvent.change(screen.getByPlaceholderText('搜索会话名称'), { target: { value: 'needle' } })
      await act(async () => {
        vi.advanceTimersByTime(250)
        await Promise.resolve()
      })
      expect(document.querySelectorAll('[data-session-id]')).toHaveLength(20)
      expect(screen.getByText('仅显示前 20 条结果，请缩小搜索范围。')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})
