/**
 * Group sidebar filling `sidebar.workspaces`: durable group cards with
 * synthetic "No group" and "Ungrouped sessions", Workspace cards with counts
 * and context menu, inline group rename, group/Workspace drag, title and
 * content search, and the existing directory flow. Session rows live in the
 * separate left session panel.
 */
import {
  type CSSProperties, type Dispatch, type SetStateAction, useCallback, useEffect, useId, useMemo, useRef, useState,
} from 'react'
import clsx from 'clsx'
import {
  HoverCard, IconChevronDownOutlineRegular, IconChevronUpOutlineRegular, IconCloseFillRegular,
  IconDragHandleOutlineRegular, IconFolderCloseRegular, IconPlusOutlineRegular, IconProjectAddOutlineRegular,
  IconSearchOutlineRegular, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionSearchResultItem } from '@deepseek-ai/dsh-api-session-controller/client'
import type { GroupId, WorkspaceGroupsLayout, WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import { GROUP_TITLE_MAX_LENGTH, abbreviateHomePath } from '@deepseek-ai/dsh-util-workspace-path'
import type { DirectoryFlowOwnerProps, WorkspaceGroupsBrowserProps } from '../contract/slots.ts'
import {
  LOOSE_GROUP_COLOR, LOOSE_SPACE_KEY, SEARCH_DEBOUNCE_MS, UNGROUPED_GROUP_COLOR, UNGROUPED_GROUP_KEY,
  isActiveSession, mergeSearchResults, nextGroupTitle, orphanSessionSummaries, sanitizeSearchQuery,
  sessionRowTitle, sortPanelSessions, workspaceSessionSummaries, type SessionPanelSpaceId,
} from '../groups.ts'
import { WorkspacePickFlow } from '../WorkspacePicker.tsx'
import { WorkspaceDialogs } from '../rows/WorkspaceDialogs.tsx'
import rowCss from '../rows/Rows.module.css'
import { InlineTitleEditor } from './InlineTitleEditor.tsx'
import css from './GroupsBrowser.module.css'

interface SpaceDrag {
  readonly workspaceId: WorkspaceId
  target: { readonly groupId: GroupId | null; readonly beforeWorkspaceId?: WorkspaceId; readonly overId?: WorkspaceId }
}

interface GroupDrag {
  readonly groupId: GroupId
  target: { readonly beforeGroupId?: GroupId; readonly overId?: GroupId }
}

interface RemoteSearchState {
  query: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: readonly SessionSearchResultItem[]
  hasMore: boolean
}

const EMPTY_REMOTE_SEARCH: RemoteSearchState = { query: '', status: 'idle', items: [], hasMore: false }

/** Clamp a title draft by Unicode code points, not UTF-16 code units. */
function clampGroupTitle(value: string): string {
  const codePoints = Array.from(value)
  return codePoints.length <= GROUP_TITLE_MAX_LENGTH
    ? value
    : codePoints.slice(0, GROUP_TITLE_MAX_LENGTH).join('')
}

/** Hover-card body of one Workspace: display title, directory path, absolute creation time. */
function WorkspaceHoverContent({ label, cwd, createdAt, t }: {
  label: string
  cwd: string
  createdAt: number | undefined
  t: WorkspaceGroupsBrowserProps['t']
}) {
  let time: string | undefined
  if (createdAt !== undefined && !Number.isNaN(createdAt)) {
    const date = new Date(createdAt)
    const pad2 = (value: number): string => String(value).padStart(2, '0')
    const day = t('date.ymd', { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() })
    time = t('hover.created', { time: `${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}` })
  }
  return (
    <div className={rowCss.hoverContent}>
      <div className={rowCss.hoverTitle}>{label}</div>
      <div className={rowCss.hoverPath}>{cwd}</div>
      {time !== undefined && <div className={rowCss.hoverTime}>{time}</div>}
    </div>
  )
}

interface SpaceCardProps {
  workspace: WorkspaceView
  orderedIds: readonly WorkspaceId[]
  groupId: GroupId | null
  selected: boolean
  activeCount: number
  visibleCount: number
  canMoveWorkspace: boolean
  editingRequested: boolean
  spaceDrag: SpaceDrag | null
  setSpaceDrag: Dispatch<SetStateAction<SpaceDrag | null>>
  clearGroupDrag: () => void
  endDrag: () => void
  moveSpace: (workspaceId: WorkspaceId, groupId: GroupId | null, beforeWorkspaceId?: WorkspaceId) => void
  onSelect: (workspaceId: WorkspaceId) => void
  onStartRename: (workspaceId: WorkspaceId) => void
  onCommitRename: (workspaceId: WorkspaceId, value: string) => void
  onCancelRename: () => void
  home: string | undefined
  t: WorkspaceGroupsBrowserProps['t']
  renderFactorySlot: WorkspaceGroupsBrowserProps['renderFactorySlot']
  useContextMenu: WorkspaceGroupsBrowserProps['useContextMenu']
  useContextMenuOpener: WorkspaceGroupsBrowserProps['useContextMenuOpener']
  useWorkspaceAccess: WorkspaceGroupsBrowserProps['useWorkspaceAccess']
}

/** One Workspace card with counts, group menu, inline rename, drag wiring, and hover card. */
function SpaceCard({
  workspace, orderedIds, groupId, selected, activeCount, visibleCount, canMoveWorkspace, editingRequested,
  spaceDrag, setSpaceDrag, clearGroupDrag, endDrag, moveSpace, onSelect, onStartRename, onCommitRename, onCancelRename,
  home, t, renderFactorySlot, useContextMenu, useContextMenuOpener, useWorkspaceAccess,
}: SpaceCardProps) {
  const { getTriggerProps } = useContextMenu()
  const canRename = useWorkspaceAccess(workspace.workspaceId, 'workspace/rename')
  const menuOpener = useId()
  const menuOpen = useContextMenuOpener(opener => opener === menuOpener)
  const editing = editingRequested && canRename
  const menuTarget = {
    kind: 'workspace' as const,
    value: { workspaceId: workspace.workspaceId, path: workspace.path, displayTitle: workspace.title },
  }
  const index = orderedIds.indexOf(workspace.workspaceId)
  const nextId = orderedIds[index + 1]
  const dropBefore = spaceDrag !== null
    && spaceDrag.target.overId === workspace.workspaceId && spaceDrag.target.groupId === groupId
  const ownCard = (
    <div
      className={clsx(css.spaceCard, selected && css.spaceSelected, dropBefore && css.dropBefore)}
      data-space-id={workspace.workspaceId}
      draggable={canMoveWorkspace && !editing}
      role="button"
      aria-label={workspace.title}
      onClick={() => { if (!editing) onSelect(workspace.workspaceId) }}
      {...getTriggerProps(menuTarget, {
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onSelect(workspace.workspaceId)
        },
      }, menuOpener)}
      onDragStart={(event) => {
        if (!canMoveWorkspace || editing || (event.target as HTMLElement).closest('input') !== null) {
          event.preventDefault()
          return
        }
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', workspace.workspaceId)
        clearGroupDrag()
        setSpaceDrag({ workspaceId: workspace.workspaceId, target: { groupId } })
      }}
      onDragOver={(event) => {
        if (spaceDrag === null || !canMoveWorkspace) return
        event.preventDefault()
        event.stopPropagation()
        const rect = event.currentTarget.getBoundingClientRect()
        const before = event.clientY < rect.top + rect.height / 2
        const beforeWorkspaceId = before ? workspace.workspaceId : nextId
        setSpaceDrag(current => current === null ? current : {
          ...current,
          target: {
            groupId,
            ...(beforeWorkspaceId === undefined ? {} : { beforeWorkspaceId }),
            overId: workspace.workspaceId,
          },
        })
        const same = spaceDrag.workspaceId === workspace.workspaceId
        event.dataTransfer.dropEffect = same ? 'none' : 'move'
      }}
      onDrop={(event) => {
        if (spaceDrag === null) return
        event.preventDefault()
        event.stopPropagation()
        const target = spaceDrag.target
        endDrag()
        if (target.overId === spaceDrag.workspaceId) return
        moveSpace(spaceDrag.workspaceId, target.groupId, target.beforeWorkspaceId)
      }}
      onDragEnd={endDrag}
    >
      <span className={css.folder} aria-hidden="true"><IconFolderCloseRegular size={15} /></span>
      {editing
        ? (
          <InlineTitleEditor
            key={`${workspace.workspaceId}:${workspace.title}`}
            target={workspace.workspaceId}
            initial={workspace.title}
            label={t('field.workspaceName')}
            className={css.spaceNameInput}
            commit={onCommitRename}
            cancel={onCancelRename}
          />
        )
        : (
          <span
            className={css.spaceTitle}
            title={workspace.title}
            onDoubleClick={(event) => {
              event.stopPropagation()
              if (canRename) onStartRename(workspace.workspaceId)
            }}
          >
            {workspace.title}
          </span>
        )}
      {activeCount > 0 && (
        <span className={css.activeCount} title={t('group.activeSessions', { n: activeCount })}>
          <span className={css.miniSpinner} aria-hidden="true" />
          {activeCount}
        </span>
      )}
      <span className={css.count}>{visibleCount}</span>
      <span className={css.cardMenu}>
        {renderFactorySlot('contextMenu.button', {
          target: menuTarget,
          label: t('actions.workspace.aria', { name: workspace.title }),
          size: 'row',
          opener: menuOpener,
        })}
      </span>
    </div>
  )
  return (
    <HoverCard
      anchor={ownCard}
      content={<WorkspaceHoverContent
        label={workspace.title}
        cwd={abbreviateHomePath(workspace.path, home)}
        createdAt={Date.parse(workspace.createdAt)}
        t={t}
      />}
      openDelayMs={800}
      grouped
      disabled={menuOpen}
      copyText={workspace.path}
      copyLabel={t('copy')}
      copiedLabel={t('hover.copied')}
    />
  )
}

/** Display title of a space, using the picker's default-workspace fallback. */
function spaceTitle(workspace: WorkspaceView, defaultName: string): string {
  return workspaceDisplayTitle(workspace.title, defaultName)
}

/**
 * Render the group sidebar.
 * @param props - shell owner share, injected group actions and locale seat.
 * @returns the sidebar element tree.
 */
export function WorkspaceGroupsBrowser({
  wide,
  expandSidebar,
  settleWorkspaceAction,
  searchSessions,
  searchResultLimit,
  renameWorkspace,
  deleteWorkspace,
  useWorkspaceActionRequest,
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceGroups,
  useSessionPanel,
  useGroupEditTarget,
  useWorkspaceEditTarget,
  useWorkspaceShortcuts,
  useShortcuts,
  useDirectoryFlow,
  useContextMenuOpener,
  useContextMenu,
  useHostInfo,
  useRemoteAccess,
  useWorkspaceAccess,
  createGroup,
  renameGroup,
  deleteGroup,
  moveWorkspaceToGroup,
  moveGroup,
  openSessionPanel,
  setGroupEditTarget,
  setWorkspaceEditTarget,
  notifyGroupFailed,
  notifyWorkspaceRenameFailed,
  createWorkspace,
  requestAddWorkspace,
  closeAddWorkspace,
  setDirectoryBusy,
  renderSlot,
  renderFactorySlot,
  t,
}: WorkspaceGroupsBrowserProps) {
  const defaultWorkspaceName = t('workspace.defaultName')
  const workspaceRows = useWorkspaces(state => state.items)
  const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds)
  const pinnedSessionIds = useWorkspaces(state => state.pinnedSessionIds)
  const workspaces = useMemo(() => workspaceRows.map(workspace => ({
    ...workspace,
    title: spaceTitle(workspace, defaultWorkspaceName),
  })), [workspaceRows, defaultWorkspaceName])
  const layout = useWorkspaceGroups(state => state.layout)
  const list = useSessions(state => state)
  const statuses = useSessionStatus(state => state)
  const panel = useSessionPanel(state => state)
  const editTarget = useGroupEditTarget(value => value)
  const workspaceEditTarget = useWorkspaceEditTarget(value => value)
  const shortcutState = useWorkspaceShortcuts(state => state)
  const searchShortcut = useShortcuts(rows => rows.find(row => row.id === 'session.search'))
  const workspaceActionRequest = useWorkspaceActionRequest(value => value)
  const directoryFlowAvailable = useDirectoryFlow(occupied => occupied)
  const canCreateGroup = useRemoteAccess('workspaceGroups/create')
  const canRenameGroup = useRemoteAccess('workspaceGroups/rename')
  const canDeleteGroup = useRemoteAccess('workspaceGroups/delete')
  const canMoveWorkspace = useRemoteAccess('workspaceGroups/moveWorkspace')
  const canMoveGroup = useRemoteAccess('workspaceGroups/moveGroup')
  const home = useHostInfo(info => info.home)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [query, setQuery] = useState('')
  const [remoteSearch, setRemoteSearch] = useState<RemoteSearchState>(EMPTY_REMOTE_SEARCH)
  const [spaceDrag, setSpaceDrag] = useState<SpaceDrag | null>(null)
  const [groupDrag, setGroupDrag] = useState<GroupDrag | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const plusRef = useRef<HTMLButtonElement>(null)
  const lastSearchRequest = useRef(shortcutState.searchRequest)

  const archived = useMemo(() => new Set(archivedSessionIds), [archivedSessionIds])
  const pinned = useMemo(() => new Set(pinnedSessionIds), [pinnedSessionIds])
  const ungroupedTitle = t('group.noGroup')
  const looseTitle = t('group.loose')
  const searchQuery = sanitizeSearchQuery(query).trim()
  const normalizedQuery = searchQuery.toLowerCase()
  const searchResults = useMemo(
    () => mergeSearchResults(
      normalizedQuery,
      layout,
      workspaces,
      list,
      archived,
      remoteSearch.query === searchQuery
        ? { items: remoteSearch.items, hasMore: remoteSearch.hasMore }
        : { items: [], hasMore: false },
      searchResultLimit,
    ),
    [normalizedQuery, layout, workspaces, list, archived, remoteSearch, searchQuery, searchResultLimit],
  )
  const searchPending = searchQuery !== ''
    && (remoteSearch.query !== searchQuery || remoteSearch.status === 'loading')
  const searchFailed = searchQuery !== ''
    && remoteSearch.query === searchQuery && remoteSearch.status === 'error'
  const workspaceById = useMemo(
    () => new Map(workspaces.map(workspace => [workspace.workspaceId, workspace])),
    [workspaces],
  )
  const groupWorkspaces = useMemo(() => ({
    groups: layout.groups.map(group => ({
      group,
      workspaces: group.workspaceIds.flatMap((id) => {
        const workspace = workspaceById.get(id)
        return workspace === undefined ? [] : [workspace]
      }),
    })),
    ungrouped: layout.ungroupedWorkspaceIds.flatMap((id) => {
      const workspace = workspaceById.get(id)
      return workspace === undefined ? [] : [workspace]
    }),
  }), [layout, workspaceById])
  const looseSessions = useMemo(
    () => sortPanelSessions(orphanSessionSummaries(workspaces, list, archived), statuses, pinned),
    [workspaces, list, archived, statuses, pinned],
  )

  useEffect(() => {
    if (shortcutState.searchRequest === lastSearchRequest.current) return
    lastSearchRequest.current = shortcutState.searchRequest
    if (!wide) expandSidebar()
    window.setTimeout(() => { searchInput.current?.focus() }, 0)
  }, [shortcutState.searchRequest, wide, expandSidebar])

  useEffect(() => {
    if (searchQuery === '') {
      setRemoteSearch(current => current.status === 'idle' && current.query === '' ? current : EMPTY_REMOTE_SEARCH)
      return
    }
    const controller = new AbortController()
    setRemoteSearch({ query: searchQuery, status: 'loading', items: [], hasMore: false })
    const timer = window.setTimeout(() => {
      searchSessions(searchQuery, controller.signal).then((result) => {
        if (controller.signal.aborted) return
        setRemoteSearch({
          query: searchQuery, status: 'ready', items: result.items, hasMore: result.hasMore,
        })
      }).catch(() => {
        if (controller.signal.aborted) return
        setRemoteSearch({ query: searchQuery, status: 'error', items: [], hasMore: false })
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [searchQuery, searchSessions])

  const toggleCollapse = useCallback((key: string): void => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const sessionsOfSpace = useCallback((spaceId: Exclude<SessionPanelSpaceId, typeof LOOSE_SPACE_KEY>) => {
    const workspace = workspaceById.get(spaceId)
    if (workspace === undefined) return []
    return sortPanelSessions(workspaceSessionSummaries(workspace, list, archived), statuses, pinned)
  }, [workspaceById, list, archived, statuses, pinned])

  const selectSpace = useCallback((spaceId: SessionPanelSpaceId): void => {
    const sessions = spaceId === LOOSE_SPACE_KEY
      ? looseSessions
      : sessionsOfSpace(spaceId)
    openSessionPanel(spaceId, sessions[0]?.id)
  }, [looseSessions, sessionsOfSpace, openSessionPanel])

  const openSearchResult = useCallback((spaceId: SessionPanelSpaceId, sessionId: SessionId): void => {
    setQuery('')
    openSessionPanel(spaceId, sessionId)
    searchInput.current?.blur()
  }, [openSessionPanel])

  const startNewGroup = useCallback((): void => {
    const title = nextGroupTitle(layout.groups, t)
    createGroup(title).then((group) => {
      setCollapsed((current) => {
        if (!current.has(String(group.groupId))) return current
        const next = new Set(current)
        next.delete(String(group.groupId))
        return next
      })
      setGroupEditTarget(group.groupId)
    }).catch((reason: unknown) => {
      console.warn('workspace group create rejected:', reason)
      notifyGroupFailed()
    })
  }, [layout.groups, t, createGroup, setGroupEditTarget, notifyGroupFailed])

  const commitGroupTitle = useCallback((groupId: GroupId, value: string): void => {
    setGroupEditTarget(null)
    const group = layout.groups.find(candidate => candidate.groupId === groupId)
    const title = value.trim()
    if (group === undefined || title === '' || title === group.title) return
    renameGroup(groupId, title).catch((reason: unknown) => {
      console.warn('workspace group rename rejected:', reason)
      notifyGroupFailed()
    })
  }, [layout.groups, renameGroup, setGroupEditTarget, notifyGroupFailed])

  const clearGroupEdit = useCallback((): void => { setGroupEditTarget(null) }, [setGroupEditTarget])

  const commitWorkspaceTitle = useCallback((workspaceId: WorkspaceId, value: string): void => {
    setWorkspaceEditTarget(null)
    const stored = workspaceRows.find(row => row.workspaceId === workspaceId)
    const title = value.trim()
    if (stored === undefined || title === '' || title === stored.title) return
    renameWorkspace(workspaceId, title).catch((reason: unknown) => {
      console.warn('workspace rename rejected:', reason)
      notifyWorkspaceRenameFailed()
    })
  }, [workspaceRows, renameWorkspace, setWorkspaceEditTarget, notifyWorkspaceRenameFailed])

  const clearWorkspaceEdit = useCallback((): void => { setWorkspaceEditTarget(null) }, [setWorkspaceEditTarget])

  useEffect(() => {
    if (workspaceEditTarget === null) return
    const group = layout.groups.find(candidate => candidate.workspaceIds.includes(workspaceEditTarget))
    if (group === undefined) return
    setCollapsed((current) => {
      const key = String(group.groupId)
      if (!current.has(key)) return current
      const next = new Set(current)
      next.delete(key)
      return next
    })
  }, [workspaceEditTarget, layout.groups])

  const removeGroup = useCallback((groupId: GroupId): void => {
    deleteGroup(groupId).catch((reason: unknown) => {
      console.warn('workspace group delete rejected:', reason)
      notifyGroupFailed()
    })
  }, [deleteGroup, notifyGroupFailed])

  const moveSpace = useCallback((workspaceId: WorkspaceId, groupId: GroupId | null, beforeWorkspaceId?: WorkspaceId): void => {
    moveWorkspaceToGroup(workspaceId, groupId, beforeWorkspaceId)
      .catch((reason: unknown) => {
        console.warn('workspace group move rejected:', reason)
        notifyGroupFailed()
      })
  }, [moveWorkspaceToGroup, notifyGroupFailed])

  const reorderGroup = useCallback((groupId: GroupId, beforeGroupId?: GroupId): void => {
    moveGroup(groupId, beforeGroupId).catch((reason: unknown) => {
      console.warn('workspace group reorder rejected:', reason)
      notifyGroupFailed()
    })
  }, [moveGroup, notifyGroupFailed])

  const pickWorkspace = useCallback((workspaceId: WorkspaceId): void => {
    closeAddWorkspace()
    openSessionPanel(workspaceId)
  }, [closeAddWorkspace, openSessionPanel])

  const renderDirectoryFlow = useCallback(
    (owner: DirectoryFlowOwnerProps) => renderSlot('sidebar.workspaces.directoryFlow', owner),
    [renderSlot],
  )

  const endDrag = useCallback((): void => {
    setSpaceDrag(null)
    setGroupDrag(null)
  }, [])
  const clearGroupDrag = useCallback((): void => { setGroupDrag(null) }, [])

  const renderSpaceCard = (
    workspace: WorkspaceView,
    orderedIds: readonly WorkspaceId[],
    groupId: GroupId | null,
  ) => {
    const cardSessions = workspaceSessionSummaries(workspace, list, archived)
    const activeCount = cardSessions.filter(session => isActiveSession(session, statuses.get(session.id))).length
    const visibleCount = cardSessions.length
    const selected = panel.open && panel.spaceId === workspace.workspaceId
    return (
      <SpaceCard
        key={workspace.workspaceId}
        workspace={workspace}
        orderedIds={orderedIds}
        groupId={groupId}
        selected={selected}
        activeCount={activeCount}
        visibleCount={visibleCount}
        canMoveWorkspace={canMoveWorkspace}
        editingRequested={workspaceEditTarget === workspace.workspaceId}
        spaceDrag={spaceDrag}
        setSpaceDrag={setSpaceDrag}
        clearGroupDrag={clearGroupDrag}
        endDrag={endDrag}
        moveSpace={moveSpace}
        onSelect={selectSpace}
        onStartRename={setWorkspaceEditTarget}
        onCommitRename={commitWorkspaceTitle}
        onCancelRename={clearWorkspaceEdit}
        home={home}
        t={t}
        renderFactorySlot={renderFactorySlot}
        useContextMenu={useContextMenu}
        useContextMenuOpener={useContextMenuOpener}
        useWorkspaceAccess={useWorkspaceAccess}
      />
    )
  }

  const renderGroup = (group: WorkspaceGroupsLayout['groups'][number]) => {
    const groupKey = String(group.groupId)
    const isCollapsed = collapsed.has(groupKey)
    const editing = editTarget === group.groupId
    const spaces = group.workspaceIds.flatMap((id) => {
      const workspace = workspaceById.get(id)
      return workspace === undefined ? [] : [workspace]
    })
    const orderedIds = group.workspaceIds.filter(id => workspaceById.has(id))
    const groupNames = groupWorkspaces.groups.map(entry => entry.group)
    const groupOver = groupDrag?.target.overId === group.groupId
    const sourceGroupDrag = groupDrag?.groupId === group.groupId
    return (
      <section
        key={group.groupId}
        className={clsx(css.groupCard, isCollapsed && css.groupCollapsed, groupOver && css.groupDragOver,
          sourceGroupDrag && css.dragging)}
        data-group-id={group.groupId}
        style={{ '--gc': group.color } as CSSProperties}
        onDragOver={(event) => {
          if (spaceDrag !== null && canMoveWorkspace) {
            event.preventDefault()
            setSpaceDrag(current => current === null ? current : {
              ...current, target: { groupId: group.groupId },
            })
          } else if (groupDrag !== null && groupDrag.groupId !== group.groupId && canMoveGroup) {
            event.preventDefault()
            const rect = event.currentTarget.getBoundingClientRect()
            const before = event.clientY < rect.top + rect.height / 2
            const remainingGroups = groupNames.filter(candidate => candidate.groupId !== groupDrag.groupId)
            const targetAt = remainingGroups.findIndex(candidate => candidate.groupId === group.groupId)
            const anchor = before ? group.groupId : remainingGroups[targetAt + 1]?.groupId
            setGroupDrag(current => current === null ? current : {
              ...current, target: { ...(anchor === undefined ? {} : { beforeGroupId: anchor }), overId: group.groupId },
            })
          }
        }}
        onDrop={(event) => {
          if (spaceDrag !== null && canMoveWorkspace) {
            event.preventDefault()
            event.stopPropagation()
            const drag = spaceDrag
            endDrag()
            moveSpace(drag.workspaceId, group.groupId, drag.target.beforeWorkspaceId)
          } else if (groupDrag !== null && canMoveGroup) {
            event.preventDefault()
            event.stopPropagation()
            const drag = groupDrag
            endDrag()
            if (drag.groupId !== group.groupId) reorderGroup(drag.groupId, drag.target.beforeGroupId)
          }
        }}
      >
        <div
          className={css.groupHead}
          draggable={!editing && canMoveGroup}
          onDragStart={(event) => {
            if (editing || !canMoveGroup) {
              event.preventDefault()
              return
            }
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', groupKey)
            setGroupDrag({ groupId: group.groupId, target: {} })
          }}
          onDragEnd={endDrag}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('input, button')) return
            toggleCollapse(groupKey)
          }}
        >
          <span className={css.groupDrag} title={t('group.drag')} aria-hidden="true"><IconDragHandleOutlineRegular size={13} /></span>
          <span className={css.groupDot} aria-hidden="true" />
          {editing && canRenameGroup
            ? (
              <InlineTitleEditor
                target={group.groupId}
                initial={group.title}
                label={t('group.nameField')}
                className={css.groupNameInput}
                maxLength={GROUP_TITLE_MAX_LENGTH * 2}
                clamp={clampGroupTitle}
                commit={commitGroupTitle}
                cancel={clearGroupEdit}
              />
            )
            : (
              <span
                className={css.groupName}
                title={`${group.title} · ${t('group.renameHint')}`}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  if (canRenameGroup) setGroupEditTarget(group.groupId)
                }}
              >
                {group.title}
              </span>
            )}
          <span className={css.groupCount}>{spaces.length}</span>
          {canDeleteGroup && (
            <Tooltip label={t('group.delete')} side="bottom" delayMs={500} portal>
              <button
                type="button"
                className={css.miniButton}
                aria-label={t('group.delete')}
                onClick={(event) => {
                  event.stopPropagation()
                  removeGroup(group.groupId)
                }}
              >
                <IconCloseFillRegular size={11} />
              </button>
            </Tooltip>
          )}
          <span className={css.groupCaret} aria-hidden="true">
            {isCollapsed ? <IconChevronUpOutlineRegular size={12} /> : <IconChevronDownOutlineRegular size={12} />}
          </span>
        </div>
        {!isCollapsed && (
          <div
            className={clsx(css.groupBody,
              spaceDrag !== null && spaceDrag.target.groupId === group.groupId
              && spaceDrag.target.overId === undefined && css.dragOver)}
            onDragOver={(event) => {
              if (spaceDrag === null || !canMoveWorkspace) return
              event.preventDefault()
              event.stopPropagation()
              setSpaceDrag(current => current === null ? current : {
                ...current, target: { groupId: group.groupId },
              })
            }}
            onDrop={(event) => {
              if (spaceDrag === null || !canMoveWorkspace) return
              event.preventDefault()
              event.stopPropagation()
              const drag = spaceDrag
              endDrag()
              moveSpace(drag.workspaceId, group.groupId, drag.target.beforeWorkspaceId)
            }}
          >
            {spaces.map(workspace => renderSpaceCard(workspace, orderedIds, group.groupId))}
            {spaces.length === 0 && <div className={css.groupEmpty}>{t('group.empty')}</div>}
          </div>
        )}
      </section>
    )
  }

  const renderUngrouped = () => {
    const groupKey = UNGROUPED_GROUP_KEY
    const isCollapsed = collapsed.has(groupKey)
    const workspacesInGroup = groupWorkspaces.ungrouped
    const orderedIds = groupWorkspaces.ungrouped.map(workspace => workspace.workspaceId)
    const groupDropOver = groupDrag !== null && !groupDrag.target.overId
    return (
      <section
        key={groupKey}
        className={clsx(css.groupCard, css.syntheticGroup, isCollapsed && css.groupCollapsed, groupDropOver && css.groupDragOver)}
        data-group-key={groupKey}
        style={{ '--gc': UNGROUPED_GROUP_COLOR } as CSSProperties}
        onDragOver={(event) => {
          if (spaceDrag !== null && canMoveWorkspace) {
            event.preventDefault()
            setSpaceDrag(current => current === null ? current : {
              ...current, target: { groupId: null },
            })
          } else if (groupDrag !== null && canMoveGroup) {
            event.preventDefault()
            setGroupDrag(current => current === null ? current : { ...current, target: {} })
          }
        }}
        onDrop={(event) => {
          if (spaceDrag !== null && canMoveWorkspace) {
            event.preventDefault()
            const drag = spaceDrag
            endDrag()
            moveSpace(drag.workspaceId, null, drag.target.beforeWorkspaceId)
          } else if (groupDrag !== null && canMoveGroup) {
            event.preventDefault()
            const drag = groupDrag
            endDrag()
            reorderGroup(drag.groupId, undefined)
          }
        }}
      >
        <div
          className={css.groupHead}
          role="button"
          tabIndex={0}
          title={t('group.noGroup')}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('input, button')) return
            toggleCollapse(groupKey)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            toggleCollapse(groupKey)
          }}
        >
          <span className={css.groupDot} aria-hidden="true" />
          <span className={css.groupName}>{ungroupedTitle}</span>
          <span className={css.groupCount}>{workspacesInGroup.length}</span>
          <span className={css.groupCaret} aria-hidden="true">
            {isCollapsed ? <IconChevronUpOutlineRegular size={12} /> : <IconChevronDownOutlineRegular size={12} />}
          </span>
        </div>
        {!isCollapsed && (
          <div
            className={clsx(css.groupBody,
              spaceDrag !== null && spaceDrag.target.groupId === null
              && spaceDrag.target.overId === undefined && css.dragOver)}
            onDragOver={(event) => {
              if (spaceDrag === null || !canMoveWorkspace) return
              event.preventDefault()
              event.stopPropagation()
              setSpaceDrag(current => current === null ? current : {
                ...current, target: { groupId: null },
              })
            }}
            onDrop={(event) => {
              if (spaceDrag === null || !canMoveWorkspace) return
              event.preventDefault()
              event.stopPropagation()
              const drag = spaceDrag
              endDrag()
              moveSpace(drag.workspaceId, null, drag.target.beforeWorkspaceId)
            }}
          >
            {workspacesInGroup.map(workspace => renderSpaceCard(workspace, orderedIds, null))}
            {workspacesInGroup.length === 0 && <div className={css.groupEmpty}>{t('group.ungroupedEmpty')}</div>}
          </div>
        )}
      </section>
    )
  }

  const renderLoose = () => {
    const activeCount = looseSessions.filter(session => isActiveSession(session, statuses.get(session.id))).length
    const selected = panel.open && panel.spaceId === LOOSE_SPACE_KEY
    return (
      <section
        key={LOOSE_SPACE_KEY}
        className={clsx(css.groupCard, css.syntheticGroup, selected && css.spaceSelected)}
        data-group-key={LOOSE_SPACE_KEY}
        style={{ '--gc': LOOSE_GROUP_COLOR } as CSSProperties}
      >
        <div
          className={css.groupHead}
          role="button"
          tabIndex={0}
          title={t('group.loose')}
          onClick={() => { selectSpace(LOOSE_SPACE_KEY) }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            selectSpace(LOOSE_SPACE_KEY)
          }}
        >
          <span className={css.groupDot} aria-hidden="true" />
          <span className={css.groupName}>{looseTitle}</span>
          {activeCount > 0 && (
            <span className={css.activeCount} title={t('group.activeSessions', { n: activeCount })}>
              <span className={css.miniSpinner} aria-hidden="true" />
              {activeCount}
            </span>
          )}
          <span className={css.groupCount}>{looseSessions.length}</span>
        </div>
      </section>
    )
  }

  if (!wide) {
    return (
      <div className={clsx(css.root, css.rail)}>
        <Tooltip label={t('search.sessions.aria')} side="right" delayMs={500} portal>
          <button
            type="button"
            className={css.railButton}
            aria-label={t('search.sessions.aria')}
            aria-keyshortcuts={searchShortcut?.aria}
            onClick={() => {
              expandSidebar()
              window.setTimeout(() => { searchInput.current?.focus() }, 0)
            }}
          >
            <IconSearchOutlineRegular size={18} />
          </button>
        </Tooltip>
        {directoryFlowAvailable && (
          <Tooltip label={t('workspace.add')} side="right" delayMs={500} portal>
            <button
              ref={plusRef}
              type="button"
              className={css.railButton}
              aria-label={t('workspace.add')}
              onClick={() => { requestAddWorkspace() }}
            >
              <IconProjectAddOutlineRegular size={18} />
            </button>
          </Tooltip>
        )}
        <WorkspacePickFlow
          t={t}
          open={shortcutState.addRequested}
          anchorRef={plusRef}
          useWorkspaces={useWorkspaces}
          createWorkspace={createWorkspace}
          useDirectoryFlow={useDirectoryFlow}
          renderDirectoryFlow={renderDirectoryFlow}
          addOnly
          onBusyChange={setDirectoryBusy}
          side="right"
          onPick={pickWorkspace}
          onClose={closeAddWorkspace}
        />
        {workspaceActionRequest !== null && (
          <WorkspaceDialogs
            key={`${workspaceActionRequest.action}/${workspaceActionRequest.workspaceId}`}
            request={workspaceActionRequest}
            workspaces={workspaces}
            deleteWorkspace={deleteWorkspace}
            settleWorkspaceAction={settleWorkspaceAction}
            t={t}
          />
        )}
      </div>
    )
  }

  return (
    <div className={css.root}>
      <div className={css.sectionHeader} data-sidebar-workspace-header="">
        <span className={css.sectionLabel}>{t('section.workspaces')}</span>
        <div className={css.headerActions}>
          <Tooltip label={t('search.sessions.aria')} side="bottom" delayMs={500} portal>
            <button
              type="button"
              className={css.iconButton}
              aria-label={t('search.sessions.aria')}
              aria-keyshortcuts={searchShortcut?.aria}
              onClick={() => { searchInput.current?.focus() }}
            >
              <IconSearchOutlineRegular size={15} />
            </button>
          </Tooltip>
          {directoryFlowAvailable && (
            <Tooltip label={t('workspace.add')} side="bottom" delayMs={500} portal>
              <button
                ref={plusRef}
                type="button"
                className={css.iconButton}
                aria-label={t('workspace.add')}
                onClick={() => { requestAddWorkspace() }}
              >
                <IconProjectAddOutlineRegular size={16} />
              </button>
            </Tooltip>
          )}
          {canCreateGroup && (
            <Tooltip label={t('group.new')} side="bottom" delayMs={500} portal>
              <button
                type="button"
                className={css.iconButton}
                aria-label={t('group.new')}
                onClick={startNewGroup}
              >
                <IconPlusOutlineRegular size={16} />
              </button>
            </Tooltip>
          )}
        </div>
      </div>
      <div className={css.searchRow}>
        <input
          ref={searchInput}
          className={css.searchInput}
          type="text"
          value={query}
          placeholder={t('search.placeholder')}
          aria-label={t('search.sessions.aria')}
          onChange={(event) => { setQuery(event.target.value) }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setQuery('')
              event.currentTarget.blur()
            }
          }}
        />
      </div>
      <div className={css.scroll} data-groups-scroll="">
        {searchQuery !== ''
          ? (searchResults.items.length === 0
            ? (searchPending
              ? (
                <div className={css.emptyHint} role="status" aria-label={t('search.pending')}>
                  {t('search.pending')}
                </div>
              )
              : (
                <>
                  {searchFailed && <div className={css.searchStatus} role="status">{t('search.error')}</div>}
                  <div className={css.emptyHint}>{t('search.noMatches')}</div>
                </>
              ))
            : (
              <>
                {searchResults.items.map(result => (
                  <button
                    key={result.session.id}
                    type="button"
                    className={css.searchResult}
                    data-space-id={result.spaceId}
                    data-session-id={result.session.id}
                    onClick={() => { openSearchResult(result.spaceId, result.session.id) }}
                  >
                    <span className={css.searchResultIcon} aria-hidden="true">
                      {isActiveSession(result.session, statuses.get(result.session.id))
                        ? <span className={css.miniSpinner} />
                        : <span className={css.searchDot} />}
                    </span>
                    <span className={css.searchResultMain}>
                      <span className={css.searchResultTitle}>{sessionRowTitle(result.session, t)}</span>
                      <span className={css.searchResultSpace}>
                        {result.spaceId === LOOSE_SPACE_KEY
                          ? looseTitle
                          : workspaceById.get(result.spaceId)?.title ?? ''}
                      </span>
                      {result.snippet !== undefined && result.snippet !== '' && (
                        <span className={css.searchResultSnippet}>{result.snippet}</span>
                      )}
                    </span>
                  </button>
                ))}
                {searchPending && (
                  <div className={css.searchStatus} role="status" aria-label={t('search.pending')}>
                    {t('search.pending')}
                  </div>
                )}
                {searchFailed && (
                  <div className={css.searchStatus} role="status">{t('search.error')}</div>
                )}
                {searchResults.hasMore && (
                  <div className={css.searchStatus}>{t('search.hasMore', { n: searchResultLimit })}</div>
                )}
              </>
            ))
          : (
            <>
              {groupWorkspaces.groups.map(entry => renderGroup(entry.group))}
              {renderUngrouped()}
              {renderLoose()}
            </>
          )}
      </div>
      <WorkspacePickFlow
        t={t}
        open={shortcutState.addRequested}
        anchorRef={plusRef}
        useWorkspaces={useWorkspaces}
        createWorkspace={createWorkspace}
        useDirectoryFlow={useDirectoryFlow}
        renderDirectoryFlow={renderDirectoryFlow}
        addOnly
        onBusyChange={setDirectoryBusy}
        side="right"
        onPick={pickWorkspace}
        onClose={closeAddWorkspace}
      />
      {workspaceActionRequest !== null && (
        <WorkspaceDialogs
          key={`${workspaceActionRequest.action}/${workspaceActionRequest.workspaceId}`}
          request={workspaceActionRequest}
          workspaces={workspaces}
          deleteWorkspace={deleteWorkspace}
          settleWorkspaceAction={settleWorkspaceAction}
          t={t}
        />
      )}
    </div>
  )
}
