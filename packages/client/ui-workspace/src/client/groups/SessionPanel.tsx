/**
 * Left session panel filling `main.sessions`: space header, name search, new
 * session action, archive toggle, and the selected space's visible sessions
 * with always-visible quick actions, inline rename, hover cards, and the row
 * extension seats. Session rows never show hidden origins.
 */
import {
  useCallback, useEffect, useMemo, useRef, useState, useId, type MouseEvent, type PointerEvent as ReactPointerEvent,
} from 'react'
import clsx from 'clsx'
import {
  HoverCard, IconArchiveOutlineRegular, IconCloseFillRegular, IconFolderCloseRegular, IconNewChatOutlineRegular,
  IconPinFillRegular, IconSearchOutlineRegular, MarqueeText, StateDot, useHoverMarquee,
  type StateDotState,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { abbreviateHomePath } from '@deepseek-ai/dsh-util-workspace-path'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionDragType, SessionPanelProps } from '../contract/slots.ts'
import {
  LOOSE_SPACE_KEY, activeTabSessionId, orphanArchivedSessionSummaries, orphanSessionSummaries, sessionRowTitle,
  sessionTimeLabel, sessionHoverTimeLabel, sortPanelSessions, workspaceArchivedSessionSummaries, workspaceSessionSummaries,
} from '../groups.ts'
import { runningChildCount, visiblePendingKind } from '../tree.ts'
import { InlineTitleEditor } from './InlineTitleEditor.tsx'
import css from './SessionPanel.module.css'

/** Drag data type carrying a dragged Session row's id. */
const SESSION_DRAG_TYPE: SessionDragType = 'application/x-dsh-session'

/** localStorage key for the dragged Session panel width preference (px). */
const PANEL_WIDTH_KEY = 'dsh.sessionPanel.width'
/** Narrowest dragged panel width; persisted preferences below it clamp up. */
const PANEL_WIDTH_MIN = 240

/** Read a valid persisted panel width, or null when absent or corrupt. */
function readPanelWidth(): number | null {
  if (typeof localStorage === 'undefined') return null
  const raw = localStorage.getItem(PANEL_WIDTH_KEY)
  if (raw === null) return null
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? Math.max(value, PANEL_WIDTH_MIN) : null
}

/** Clamp a dragged width to the panel minimum and the centre column's width. */
function clampPanelWidth(width: number, available: number): number {
  return Math.min(Math.max(width, PANEL_WIDTH_MIN), Math.max(PANEL_WIDTH_MIN, available))
}

/** One row's status presentation; pending interaction is primary and live activity outranks unread. */
interface SessionRowStatus {
  state: StateDotState
  label: string
  trailingLabel?: string
  trailingTone?: 'accent'
}

/**
 * Derive row statuses from the Session summary and its UI status.
 * @param summary - Session catalog row.
 * @param status - current Session UI status, when known.
 * @param runningSubagentCount - running direct children of this Session.
 * @param t - workspace namespace translator.
 * @returns the primary status first.
 */
function sessionStatuses(
  summary: SessionSummary,
  status: SessionStatus | undefined,
  runningSubagentCount: number,
  t: SessionPanelProps['t'],
): readonly [SessionRowStatus, ...SessionRowStatus[]] {
  const running = status?.running ?? summary.running
  const completed = status?.completionUnread === true
  const failed = status?.completionFailed === true
  const subagentsKey = runningSubagentCount === 1 ? 'status.subagentsRunning.one' : 'status.subagentsRunning.other'
  const subagents: SessionRowStatus | undefined = runningSubagentCount === 0
    ? undefined
    : {
      state: 'ongoing',
      label: t(subagentsKey, { n: runningSubagentCount }),
    }
  let pending: SessionRowStatus | undefined
  switch (visiblePendingKind(status?.pendingInteraction?.kind)) {
    case 'approval':
      pending = {
        state: 'warning',
        label: t('status.waitingApproval'),
        trailingLabel: t('status.compact.approval'),
      }
      break
    case 'plan-review':
      pending = {
        state: 'warning',
        label: t('status.planReview'),
        trailingLabel: t('status.compact.planReview'),
      }
      break
    case 'question':
      pending = {
        state: 'warning',
        label: t('status.waitingAnswer'),
        trailingLabel: t('status.compact.answer'),
      }
      break
    case undefined: break
    /* v8 ignore next -- closed pending-kind union */
    default: break
  }
  const completion: SessionRowStatus = failed
    ? { state: 'error', label: t('status.failed') }
    : { state: 'done', label: t('status.unread') }
  const unread: SessionRowStatus[] = completed ? [completion] : []
  if (pending !== undefined) return subagents === undefined ? [pending, ...unread] : [pending, subagents, ...unread]
  if (running) {
    const primary: SessionRowStatus = {
      state: 'ongoing',
      label: t('status.running'),
      trailingLabel: t('status.compact.running'),
      trailingTone: 'accent',
    }
    return subagents === undefined ? [primary, ...unread] : [primary, subagents, ...unread]
  }
  if (subagents !== undefined) return [subagents, ...unread]
  if (completed) return [completion]
  return [{ state: 'idle', label: t('status.idle') }]
}

/** Primary status dot plus every status's screen-reader label. */
function SessionStatusDots({ statuses }: { statuses: readonly [SessionRowStatus, ...SessionRowStatus[]] }) {
  const primary = statuses[0]
  return (
    <>
      <StateDot
        state={primary.state}
        size={primary.state === 'ongoing' ? 20 : 12}
        appearance={primary.state === 'ongoing' ? 'segments' : 'dot'}
      />
      {statuses.map(status => (
        <span className={css.visuallyHidden} key={status.label}>{status.label}</span>
      ))}
    </>
  )
}

/** Non-interactive pinned-row marker; the enclosing row remains the only action. */
function PinnedIndicator({ t }: { t: SessionPanelProps['t'] }) {
  const label = t('row.pinned')
  return (
    <span className={css.pinIndicator} role="img" aria-label={label} title={label}>
      <IconPinFillRegular size={14} />
    </span>
  )
}

/** Hover-card body: full title, directory, relative time, row seat, live statuses, archived mark. */
function SessionHoverContent({ summary, statuses, archived, cwd, now, renderSlot, t }: {
  summary: SessionSummary
  statuses: readonly SessionRowStatus[]
  archived: boolean
  cwd: string | undefined
  now: number
  renderSlot: SessionPanelProps['renderSlot']
  t: SessionPanelProps['t']
}) {
  const title = sessionRowTitle(summary, t)
  return (
    <div className={css.hoverContent}>
      <div className={css.hoverTitle}>{title}</div>
      {cwd !== undefined && <div className={css.hoverPath}>{cwd}</div>}
      {!summary.blank && <div className={css.hoverTime}>{sessionHoverTimeLabel(summary.updatedAt, now, t)}</div>}
      {renderSlot('sidebar.session.row.hover', { sessionId: summary.id })}
      {statuses.map(status => (
        <div className={css.hoverStatus} key={status.label}>
          <StateDot state={status.state} />
          <span>{status.label}</span>
        </div>
      ))}
      {archived && (
        <div className={clsx(css.hoverStatus, css.hoverArchived)}>
          <IconArchiveOutlineRegular size={14} />
          <span>{t('row.archived')}</span>
        </div>
      )}
    </div>
  )
}

interface SessionRowProps {
  summary: SessionSummary
  list: SessionListState
  statuses: SessionStatusSnapshot
  status: SessionStatus | undefined
  selected: boolean
  archived: boolean
  pinned: boolean
  editing: boolean
  editInitial: string
  now: number
  home: string | undefined
  t: SessionPanelProps['t']
  onOpen: (summary: SessionSummary) => void
  onOpenInBackground: (summary: SessionSummary) => void
  onRenameRequest: (sessionId: SessionId, currentTitle: string) => void
  onRenameCommit: (sessionId: SessionId, value: string) => void
  onRenameCancel: () => void
  renderSlot: SessionPanelProps['renderSlot']
  renderFactorySlot: SessionPanelProps['renderFactorySlot']
  useSessionAccess: SessionPanelProps['useSessionAccess']
  useContextMenu: SessionPanelProps['useContextMenu']
  useContextMenuOpener: SessionPanelProps['useContextMenuOpener']
}

/**
 * Render one Session row with its status marker, title, meta line, quick
 * actions, context menu trigger, inline rename, and hover card.
 * @param props - row data, callbacks, slots, and hooks.
 * @returns the row element.
 */
function SessionRow({
  summary, list, statuses, status, selected, archived, pinned, editing, editInitial, now, home, t,
  onOpen, onOpenInBackground, onRenameRequest, onRenameCommit, onRenameCancel,
  renderSlot, renderFactorySlot, useSessionAccess, useContextMenu, useContextMenuOpener,
}: SessionRowProps) {
  const { getTriggerProps } = useContextMenu()
  const title = sessionRowTitle(summary, t)
  const rawTitle = summary.title ?? ''
  const renamable = useSessionAccess(summary.id, 'session/rename')
  const runningSubagentCount = runningChildCount(list, summary.id, statuses)
  const rowStatuses = sessionStatuses(summary, status, runningSubagentCount, t)
  const primaryStatus = rowStatuses[0]
  const showStatus = primaryStatus.state !== 'idle'
  const unread = status?.completionUnread === true
  const menuOpener = useId()
  const menuOpen = useContextMenuOpener(opener => opener === menuOpener)
  const titleDoubleClick = useCallback((event: MouseEvent<HTMLSpanElement>): void => {
    event.stopPropagation()
    onRenameRequest(summary.id, rawTitle)
  }, [onRenameRequest, summary.id, rawTitle])
  const titleDoubleClickHandler = summary.blank || !renamable ? undefined : titleDoubleClick
  const titleRef = useRef<HTMLSpanElement>(null)
  const marquee = useHoverMarquee(titleRef, { hold: menuOpen })
  const rowRef = useRef<HTMLDivElement>(null)
  const hoverStatuses = sessionStatuses(
    summary,
    archived && status !== undefined ? { ...status, completionUnread: false, completionFailed: false } : status,
    runningSubagentCount,
    t,
  ).filter(rowStatus => !(archived && rowStatus.state === 'idle'))
  const draggable = !summary.blank && !archived
  const ownRow = (
    <div
      ref={rowRef}
      data-session-id={summary.id}
      data-row-key={`session:${summary.id}`}
      className={clsx(
        css.row, selected && css.rowSelected, menuOpen && css.menuOpen,
        archived && css.rowArchived, unread && css.rowUnread,
      )}
      role="treeitem"
      aria-selected={selected}
      aria-description={archived ? t('toast.archivedNotOpenable') : undefined}
      tabIndex={0}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey) {
          onOpenInBackground(summary)
          return
        }
        onOpen(summary)
      }}
      draggable={draggable}
      onDragStart={draggable
        ? (event) => {
          event.dataTransfer.effectAllowed = 'copy'
          event.dataTransfer.setData(SESSION_DRAG_TYPE, summary.id)
        }
        : undefined}
      {...getTriggerProps(summary.blank ? undefined : { kind: 'session', value: { sessionId: summary.id, displayTitle: rawTitle } }, {
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
          event.preventDefault()
          onOpen(summary)
        },
      }, menuOpener)}
      onAuxClick={(event) => {
        if (event.button !== 1) return
        event.preventDefault()
        onOpenInBackground(summary)
      }}
      onPointerEnter={marquee.onPointerEnter}
      onPointerLeave={marquee.onPointerLeave}
    >
      {selected && <span className={css.selectedBar} aria-hidden="true" />}
      <span className={css.leadingSlot}>
        {!archived && !summary.blank && (showStatus
          ? <SessionStatusDots statuses={rowStatuses} />
          : renderSlot('sidebar.session.row.leading', { sessionId: summary.id }))}
      </span>
      <div className={css.rowMain}>
        <div className={css.rowTop}>
          {editing
            ? (
              <InlineTitleEditor
                key={`${summary.id}:${editInitial}`}
                target={summary.id}
                initial={editInitial}
                label={t('field.sessionName')}
                className={css.renameInput}
                commit={onRenameCommit}
                cancel={onRenameCancel}
              />
            )
            : (
              <MarqueeText
                ref={titleRef}
                className={css.rowTitle}
                onDoubleClick={titleDoubleClickHandler}
              >
                {title}
              </MarqueeText>
            )}
          {!summary.blank && primaryStatus.trailingLabel !== undefined && (
            <span
              className={clsx(css.statusPill, primaryStatus.trailingTone === 'accent' && css.statusAccent)}
              aria-hidden="true"
            >
              {primaryStatus.trailingLabel}
            </span>
          )}
        </div>
        <div className={css.rowMeta}>
          {!summary.blank && (
            <span className={css.rowResting}>
              <span className={css.time}>{sessionTimeLabel(summary.updatedAt, now, t)}</span>
              {renderSlot('sidebar.session.row.trailing', { sessionId: summary.id })}
              {pinned && !archived && <PinnedIndicator t={t} />}
            </span>
          )}
          {!summary.blank && (
            <span className={css.rowActions} onClick={(event) => { event.stopPropagation() }}>
              {renderFactorySlot('contextMenu.button', {
                target: { kind: 'session', value: { sessionId: summary.id, displayTitle: rawTitle } },
                label: t('actions.session.aria', { name: title }),
                size: 'row',
                opener: menuOpener,
              })}
              <span className={css.rowQuickActions}>
                {renderSlot('sidebar.workspaces.session.row.action', { sessionId: summary.id, displayTitle: rawTitle })}
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
  return (
    <HoverCard
      anchor={ownRow}
      content={<SessionHoverContent
        summary={summary}
        statuses={hoverStatuses}
        archived={archived}
        cwd={summary.cwd === undefined ? undefined : abbreviateHomePath(summary.cwd, home)}
        now={now}
        renderSlot={renderSlot}
        t={t}
      />}
      openDelayMs={800}
      grouped
      disabled={menuOpen}
      copyText={summary.blank || rawTitle === '' ? undefined : rawTitle}
      copyLabel={t('copy')}
      copiedLabel={t('hover.copied')}
    />
  )
}

/**
 * Render the session panel.
 * @param props - injected panel callbacks, standard hooks, row seats, and locale seat.
 * @returns the panel element tree, or null while closed.
 */
export function SessionPanel({
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceAccess,
  useSessionAccess,
  useSessionPanel,
  useOpenTabs,
  useSessionRenameTarget,
  useContextMenuOpener,
  useContextMenu,
  useHostInfo,
  closeSessionPanel,
  openSession,
  openTabInBackground,
  startSession,
  requestSessionRename,
  settleSessionRename,
  renameSession,
  notifySessionRenameFailed,
  notifyArchivedNotOpenable,
  renderSlot,
  renderFactorySlot,
  t,
}: SessionPanelProps) {
  const panel = useSessionPanel(state => state)
  const workspaceRows = useWorkspaces(state => state.items)
  const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds)
  const pinnedSessionIds = useWorkspaces(state => state.pinnedSessionIds)
  const list = useSessions(state => state)
  const statuses = useSessionStatus(state => state)
  const openIds = useOpenTabs(state => state)
  const renameTarget = useSessionRenameTarget(value => value)
  const home = useHostInfo(info => info.home)
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const [panelWidth, setPanelWidth] = useState<number | null>(readPanelWidth)
  const [resizing, setResizing] = useState(false)
  const resizeCapture = useRef<{ element: HTMLDivElement; pointerId: number } | null>(null)
  const resizeOrigin = useRef(0)
  const resizeLatest = useRef(0)
  const resizeBase = useRef(0)
  const resizeMoved = useRef(false)
  const resizeFrame = useRef<number | null>(null)
  const spaceId = panel.spaceId
  const workspaceIdForAccess = spaceId === null || spaceId === LOOSE_SPACE_KEY
    ? '' as WorkspaceId
    : spaceId
  const canCreate = useWorkspaceAccess(workspaceIdForAccess, 'session/create')
  const archived = useMemo(() => new Set(archivedSessionIds), [archivedSessionIds])
  const pinned = useMemo(() => new Set(pinnedSessionIds), [pinnedSessionIds])
  const workspace = spaceId === null || spaceId === LOOSE_SPACE_KEY
    ? undefined
    : workspaceRows.find(row => row.workspaceId === spaceId)
  const loose = spaceId === LOOSE_SPACE_KEY

  useEffect(() => { setQuery('') }, [spaceId])
  useEffect(() => { setShowArchived(false) }, [spaceId])
  useEffect(() => { setShowArchived(false) }, [panel])
  useEffect(() => {
    if (renameTarget === null) return
    setShowArchived(archived.has(renameTarget.sessionId))
  }, [renameTarget, archived])

  useEffect(() => {
    if (!panel.open || spaceId === null) return
    if (spaceId === LOOSE_SPACE_KEY || workspace !== undefined) return
    closeSessionPanel()
  }, [panel.open, spaceId, workspace, closeSessionPanel])

  useEffect(() => {
    if (!panel.open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null
      if (target !== null && panelRef.current?.contains(target) === true) return
      if (target instanceof Element && (target.closest('[role="menu"]') !== null || target.closest('[role="dialog"]') !== null)) return
      closeSessionPanel()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown) }
  }, [panel.open, closeSessionPanel])

  useEffect(() => {
    if (!panel.open && renameTarget !== null) settleSessionRename()
  }, [panel.open, renameTarget, settleSessionRename])

  const applyPanelWidth = useCallback((width: number | null): void => {
    const node = panelRef.current
    if (node === null) return
    if (width === null) node.style.removeProperty('width')
    else node.style.width = `${width}px`
  }, [])

  const resizeMaxWidth = useCallback((): number => {
    const parent = panelRef.current?.parentElement
    return Math.max(PANEL_WIDTH_MIN, parent?.clientWidth || window.innerWidth)
  }, [])

  const endPanelResize = useCallback((): void => {
    const active = resizeCapture.current
    if (active === null) return
    resizeCapture.current = null
    if (resizeFrame.current !== null) { cancelAnimationFrame(resizeFrame.current); resizeFrame.current = null }
    if (active.element.hasPointerCapture(active.pointerId)) active.element.releasePointerCapture(active.pointerId)
    setResizing(false)
  }, [])

  const onPanelResizeDown = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || resizeCapture.current !== null) return
    const node = panelRef.current
    /* v8 ignore next -- the handle renders inside the panel. */
    if (node === null) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    resizeCapture.current = { element: event.currentTarget, pointerId: event.pointerId }
    resizeOrigin.current = event.clientX
    resizeLatest.current = event.clientX
    resizeBase.current = node.getBoundingClientRect().width
    resizeMoved.current = false
    setResizing(true)
  }, [])

  const onPanelResizeMove = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    if (resizeCapture.current?.pointerId !== event.pointerId) return
    resizeLatest.current = event.clientX
    if (event.clientX !== resizeOrigin.current) resizeMoved.current = true
    if (!resizeMoved.current) return
    resizeFrame.current ??= requestAnimationFrame(() => {
      resizeFrame.current = null
      const next = clampPanelWidth(
        resizeBase.current + (resizeLatest.current - resizeOrigin.current),
        resizeMaxWidth(),
      )
      applyPanelWidth(next)
    })
  }, [applyPanelWidth, resizeMaxWidth])

  const onPanelResizeUp = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    if (resizeCapture.current?.pointerId !== event.pointerId) return
    if (resizeMoved.current || event.clientX !== resizeOrigin.current) {
      const next = clampPanelWidth(
        resizeBase.current + (event.clientX - resizeOrigin.current),
        resizeMaxWidth(),
      )
      localStorage.setItem(PANEL_WIDTH_KEY, `${Math.round(next)}`)
      setPanelWidth(next)
      applyPanelWidth(next)
    } else {
      applyPanelWidth(panelWidth)
    }
    endPanelResize()
  }, [applyPanelWidth, endPanelResize, panelWidth, resizeMaxWidth])

  const onPanelResizeCancel = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    if (resizeCapture.current?.pointerId !== event.pointerId) return
    applyPanelWidth(panelWidth)
    endPanelResize()
  }, [applyPanelWidth, endPanelResize, panelWidth])

  const normalSessions = useMemo(() => {
    if (loose) return sortPanelSessions(orphanSessionSummaries(workspaceRows, list, archived), statuses, pinned)
    if (workspace === undefined) return []
    return sortPanelSessions(workspaceSessionSummaries(workspace, list, archived), statuses, pinned)
  }, [loose, workspaceRows, list, archived, workspace, statuses, pinned])
  const archivedSessions = useMemo(() => {
    if (loose) return sortPanelSessions(orphanArchivedSessionSummaries(workspaceRows, list, archived), statuses, pinned)
    if (workspace === undefined) return []
    return sortPanelSessions(workspaceArchivedSessionSummaries(workspace, list, archived), statuses, pinned)
  }, [loose, workspaceRows, list, archived, workspace, statuses, pinned])
  const pool = showArchived ? archivedSessions : normalSessions
  const allIds = useMemo(
    () => new Set([...normalSessions, ...archivedSessions].map(session => session.id)),
    [normalSessions, archivedSessions],
  )

  useEffect(() => {
    if (renameTarget !== null && panel.open && !allIds.has(renameTarget.sessionId)) settleSessionRename()
  }, [renameTarget, panel.open, allIds, settleSessionRename])

  const openRow = useCallback((summary: SessionSummary): void => {
    if (archived.has(summary.id)) {
      notifyArchivedNotOpenable()
      return
    }
    openSession(summary.id)
  }, [archived, notifyArchivedNotOpenable, openSession])
  const openRowInBackground = useCallback((summary: SessionSummary): void => {
    if (archived.has(summary.id)) {
      notifyArchivedNotOpenable()
      return
    }
    openTabInBackground(summary.id)
  }, [archived, notifyArchivedNotOpenable, openTabInBackground])

  const commitSessionRename = useCallback((sessionId: SessionId, value: string): void => {
    const next = value.trim()
    settleSessionRename()
    if (next === '') return
    renameSession(sessionId, next).catch((reason: unknown) => {
      console.warn('session rename rejected:', reason)
      notifySessionRenameFailed()
    })
  }, [settleSessionRename, renameSession, notifySessionRenameFailed])

  if (!panel.open || spaceId === null) return null
  if (!loose && workspace === undefined) return null
  let title: string
  if (loose) title = t('group.loose')
  else if (workspace === undefined) title = ''
  else title = workspaceDisplayTitle(workspace.title, t('workspace.defaultName'))
  const normalizedQuery = query.trim().toLowerCase()
  const visible = normalizedQuery === ''
    ? pool
    : pool.filter(session => sessionRowTitle(session, t).toLowerCase().includes(normalizedQuery))
  const selectedId = activeTabSessionId(list, openIds)
  const now = Date.now()
  const poolCount = pool.length
  let emptyText = showArchived ? t('panel.archiveEmpty') : t('panel.empty')
  if (normalizedQuery !== '') emptyText = t('panel.noMatches')

  return (
    <section
      ref={panelRef}
      className={css.panel}
      style={panelWidth === null ? undefined : { width: `${panelWidth}px` }}
      data-workspace-session-panel=""
      aria-label={t('panel.aria')}
    >
      <header className={css.head}>
        <div className={css.titleRow}>
          <span className={css.folder} aria-hidden="true"><IconFolderCloseRegular size={15} /></span>
          <span className={css.title} title={title}>{title}</span>
          <span className={css.count}>{poolCount}</span>
        </div>
        <div className={css.actions}>
          {!loose && workspace !== undefined && canCreate && (
            <button
              type="button"
              className={css.iconButton}
              aria-label={t('actions.newSession.aria', { name: title })}
              title={t('actions.newSession')}
              onClick={() => { startSession(workspace.workspaceId) }}
            >
              <IconNewChatOutlineRegular size={15} />
            </button>
          )}
          <button
            type="button"
            className={css.iconButton}
            aria-label={t('panel.close')}
            title={t('panel.close')}
            onClick={closeSessionPanel}
          >
            <IconCloseFillRegular size={14} />
          </button>
        </div>
      </header>
      <div className={css.searchRow}>
        <IconSearchOutlineRegular size={13} className={css.searchIcon} />
        <input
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
      <div className={css.subhead}>
        <span className={css.subLabel}>{showArchived ? t('panel.archive') : t('section.sessions')}</span>
        <span className={css.subRight}>
          {!showArchived && <span className={css.orderHint}>{t('panel.orderHint')}</span>}
          {showArchived
            ? (
              <button
                type="button"
                className={css.archiveToggle}
                title={t('panel.backToSessions')}
                onClick={() => { setQuery(''); setShowArchived(false) }}
              >
                {t('panel.backToSessions')}
              </button>
            )
            : archivedSessions.length > 0 && (
              <button
                type="button"
                className={css.archiveToggle}
                title={t('panel.archive')}
                onClick={() => { setQuery(''); setShowArchived(true) }}
              >
                {t('panel.archiveToggle', { n: archivedSessions.length })}
              </button>
            )}
        </span>
      </div>
      <div className={css.list} role="tree" aria-label={t('section.sessions')}>
        {visible.length === 0
          ? (
            <div className={css.empty}>
              {emptyText}
            </div>
          )
          : visible.map(session => (
            <SessionRow
              key={session.id}
              summary={session}
              list={list}
              statuses={statuses}
              status={statuses.get(session.id)}
              selected={session.id === selectedId}
              archived={archived.has(session.id)}
              pinned={pinned.has(session.id)}
              editing={renameTarget?.sessionId === session.id}
              editInitial={renameTarget?.currentTitle ?? ''}
              now={now}
              home={home}
              t={t}
              onOpen={openRow}
              onOpenInBackground={openRowInBackground}
              onRenameRequest={requestSessionRename}
              onRenameCommit={commitSessionRename}
              onRenameCancel={settleSessionRename}
              renderSlot={renderSlot}
              renderFactorySlot={renderFactorySlot}
              useSessionAccess={useSessionAccess}
              useContextMenu={useContextMenu}
              useContextMenuOpener={useContextMenuOpener}
            />
          ))}
      </div>
      <div
        className={css.resizeHandle}
        data-panel-resize=""
        data-dragging={resizing || undefined}
        onPointerDown={onPanelResizeDown}
        onPointerMove={onPanelResizeMove}
        onPointerUp={onPanelResizeUp}
        onPointerCancel={onPanelResizeCancel}
        onLostPointerCapture={onPanelResizeCancel}
      />
    </section>
  )
}
