/**
 * Group sidebar filling `sidebar.workspaces`: durable group cards with
 * synthetic "No group" and "Ungrouped sessions", Workspace cards with counts
 * and context menu, inline group rename, group/Workspace drag, name search,
 * and the existing directory flow. Session rows live in the separate left
 * session panel.
 */
import {
  type CSSProperties, useCallback, useEffect, useMemo, useRef, useState,
} from 'react'
import clsx from 'clsx'
import {
  IconChevronDownOutlineRegular, IconChevronUpOutlineRegular, IconCloseFillRegular, IconDragHandleOutlineRegular,
  IconFolderCloseRegular, IconPlusOutlineRegular, IconProjectAddOutlineRegular, IconSearchOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { GroupId, WorkspaceGroupsLayout, WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import { GROUP_TITLE_MAX_LENGTH } from '@deepseek-ai/dsh-api-workspace-controller/types'
import type { DirectoryFlowOwnerProps, WorkspaceGroupsBrowserProps } from '../contract/slots.ts'
import {
  LOOSE_GROUP_COLOR, LOOSE_SPACE_KEY, UNGROUPED_GROUP_COLOR, UNGROUPED_GROUP_KEY, isActiveSession,
  localTitleMatches, nextGroupTitle, orphanSessionSummaries, sessionRowTitle, sortPanelSessions,
  workspaceSessionSummaries, type SessionPanelSpaceId,
} from '../groups.ts'
import { WorkspacePickFlow } from '../WorkspacePicker.tsx'
import { WorkspaceDialogs } from '../rows/WorkspaceDialogs.tsx'
import css from './GroupsBrowser.module.css'

interface SpaceDrag {
  readonly workspaceId: WorkspaceId
  target: { readonly groupId: GroupId | null; readonly beforeWorkspaceId?: WorkspaceId; readonly overId?: WorkspaceId }
}

interface GroupDrag {
  readonly groupId: GroupId
  target: { readonly beforeGroupId?: GroupId; readonly overId?: GroupId }
}

/** Clamp a title draft by Unicode code points, not UTF-16 code units. */
function clampGroupTitle(value: string): string {
  const codePoints = Array.from(value)
  return codePoints.length <= GROUP_TITLE_MAX_LENGTH
    ? value
    : codePoints.slice(0, GROUP_TITLE_MAX_LENGTH).join('')
}

/** Inline title editor for one real group: Enter/blur commits, Escape cancels. */
function GroupTitleEditor({ initial, label, groupId, commit, cancel }: {
  initial: string
  label: string
  groupId: GroupId
  commit: (groupId: GroupId, value: string) => void
  cancel: () => void
}) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)
  const onCommit = useCallback((next: string): void => { commit(groupId, next) }, [commit, groupId])
  const onCancel = useCallback((): void => { cancel() }, [cancel])
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  return (
    <input
      ref={ref}
      className={css.groupNameInput}
      value={value}
      maxLength={GROUP_TITLE_MAX_LENGTH * 2}
      aria-label={label}
      onChange={(event) => { setValue(clampGroupTitle(event.target.value)) }}
      onClick={(event) => { event.stopPropagation() }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          cancelled.current = true
          onCancel()
        }
      }}
      onBlur={() => { if (!cancelled.current) onCommit(value) }}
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
  renameWorkspace,
  deleteWorkspace,
  useWorkspaceActionRequest,
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceGroups,
  useSessionPanel,
  useGroupEditTarget,
  useWorkspaceShortcuts,
  useDirectoryFlow,
  useRemoteAccess,
  createGroup,
  renameGroup,
  deleteGroup,
  moveWorkspaceToGroup,
  moveGroup,
  openSessionPanel,
  setGroupEditTarget,
  notifyGroupFailed,
  createWorkspace,
  requestAddWorkspace,
  closeAddWorkspace,
  setDirectoryBusy,
  renderSlot,
  renderFactorySlot,
  useContextMenu,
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
  const shortcutState = useWorkspaceShortcuts(state => state)
  const workspaceActionRequest = useWorkspaceActionRequest(value => value)
  const directoryFlowAvailable = useDirectoryFlow(occupied => occupied)
  const canCreateGroup = useRemoteAccess('workspaceGroups/create')
  const canRenameGroup = useRemoteAccess('workspaceGroups/rename')
  const canDeleteGroup = useRemoteAccess('workspaceGroups/delete')
  const canMoveWorkspace = useRemoteAccess('workspaceGroups/moveWorkspace')
  const canMoveGroup = useRemoteAccess('workspaceGroups/moveGroup')
  const { getTriggerProps } = useContextMenu()
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [query, setQuery] = useState('')
  const [spaceDrag, setSpaceDrag] = useState<SpaceDrag | null>(null)
  const [groupDrag, setGroupDrag] = useState<GroupDrag | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const plusRef = useRef<HTMLButtonElement>(null)
  const lastSearchRequest = useRef(shortcutState.searchRequest)

  const archived = useMemo(() => new Set(archivedSessionIds), [archivedSessionIds])
  const pinned = useMemo(() => new Set(pinnedSessionIds), [pinnedSessionIds])
  const ungroupedTitle = t('group.noGroup')
  const looseTitle = t('group.loose')
  const normalizedQuery = query.trim().toLowerCase()
  const searchResults = useMemo(
    () => localTitleMatches(normalizedQuery, layout, workspaces, list, archived),
    [normalizedQuery, layout, workspaces, list, archived],
  )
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

  const addSpaceCard = (
    workspace: WorkspaceView,
    orderedIds: readonly WorkspaceId[],
    groupId: GroupId | null,
  ) => {
    const cardSessions = workspaceSessionSummaries(workspace, list, archived)
    const activeCount = cardSessions.filter(session => isActiveSession(session, statuses.get(session.id))).length
    const visibleCount = cardSessions.length
    const selected = panel.open && panel.spaceId === workspace.workspaceId
    const menuTarget = {
      kind: 'workspace' as const,
      value: { workspaceId: workspace.workspaceId, path: workspace.path, displayTitle: workspace.title },
    }
    const index = orderedIds.indexOf(workspace.workspaceId)
    const nextId = orderedIds[index + 1]
    const dropBefore = spaceDrag?.target.overId === workspace.workspaceId && spaceDrag.target.groupId === groupId
    const marker = dropBefore ? 'before' : null
    return (
      <div
        key={workspace.workspaceId}
        className={clsx(css.spaceCard, selected && css.spaceSelected, marker && css.dropBefore)}
        data-space-id={workspace.workspaceId}
        draggable={canMoveWorkspace}
        role="button"
        aria-label={workspace.title}
        onClick={() => { selectSpace(workspace.workspaceId) }}
        {...getTriggerProps(menuTarget, {
          onKeyDown: (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            selectSpace(workspace.workspaceId)
          },
        })}
        onDragStart={(event) => {
          if (!canMoveWorkspace) {
            event.preventDefault()
            return
          }
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', workspace.workspaceId)
          setGroupDrag(null)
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
        <span className={css.spaceTitle} title={workspace.title}>{workspace.title}</span>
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
          })}
        </span>
      </div>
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
              <GroupTitleEditor
                initial={group.title}
                label={t('group.nameField')}
                groupId={group.groupId}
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
              spaceDrag?.target.groupId === group.groupId && spaceDrag.target.overId === undefined && css.dragOver)}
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
            {spaces.map(workspace => addSpaceCard(workspace, orderedIds, group.groupId))}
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
            className={clsx(css.groupBody, spaceDrag?.target.groupId === null && spaceDrag.target.overId === undefined && css.dragOver)}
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
            {workspacesInGroup.map(workspace => addSpaceCard(workspace, orderedIds, null))}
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
            renameWorkspace={renameWorkspace}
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
        {normalizedQuery !== ''
          ? (searchResults.length === 0
            ? <div className={css.emptyHint}>{t('search.noMatches')}</div>
            : searchResults.map(result => (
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
                </span>
              </button>
            )))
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
          renameWorkspace={renameWorkspace}
          deleteWorkspace={deleteWorkspace}
          settleWorkspaceAction={settleWorkspaceAction}
          t={t}
        />
      )}
    </div>
  )
}
