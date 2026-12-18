/**
 * Left session panel filling `main.sessions`: space header, name search, new
 * session action, archive toggle, and the selected space's visible sessions
 * with always-visible quick actions, inline rename, hover cards, and the row
 * extension seats. Session rows never show hidden origins.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useId, type MouseEvent } from 'react'
import clsx from 'clsx'
import {
  HoverCard, IconArchiveOutlineRegular, IconCloseFillRegular, IconFolderCloseRegular, IconNewChatOutlineRegular,
  IconPinFillRegular, IconSearchOutlineRegular, MarqueeText, StateDot, relativeTime, useHoverMarquee,
  type StateDotState,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { abbreviateHomePath } from '@deepseek-ai/dsh-util-workspace-path'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionPanelProps } from '../contract/slots.ts'
import {
  LOOSE_SPACE_KEY, orphanArchivedSessionSummaries, orphanSessionSummaries, sessionRowTitle,
  sortPanelSessions, workspaceArchivedSessionSummaries, workspaceSessionSummaries,
} from '../groups.ts'
import { currentRowSessionId } from '../tree.ts'
import css from './SessionPanel.module.css'

/** Localized compact relative time. */
function timeLabel(updatedAt: number, now: number, t: SessionPanelProps['t']): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n })
}

/** Hover-card variant: distances wrap in the ago template; the now bucket stays bare. */
function hoverTimeLabel(updatedAt: number, now: number, t: SessionPanelProps['t']): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t('time.ago', { t: t(`time.${unit}`, { n }) })
}

/** One row's status presentation; pending interaction is primary and live activity outranks unread. */
interface SessionRowStatus {
  state: StateDotState
  label: string
  trailingLabel?: string
  trailingTone?: 'accent'
}

/** Pending-interaction kinds this sidebar renders; unknown domain kinds are hidden. */
function visiblePendingKind(kind: string | undefined): 'approval' | 'plan-review' | 'question' | undefined {
  switch (kind) {
    case 'approval':
    case 'plan-review':
    case 'question':
      return kind
    default:
      return undefined
  }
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
  const subagents: SessionRowStatus | undefined = runningSubagentCount === 0
    ? undefined
    : {
      state: 'ongoing',
      label: t(
        runningSubagentCount === 1 ? 'status.subagentsRunning.one' : 'status.subagentsRunning.other',
        { n: runningSubagentCount },
      ),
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

/** Running direct children of one Session, from the loaded subagent catalog. */
function runningChildCount(list: SessionListState, parentId: SessionId, statuses: SessionStatusSnapshot): number {
  return list.projectionsBySession[parentId]?.values.subagentCatalog?.reduce(
    (count, child) => count + ((statuses.get(child.id)?.running ?? list.byId[child.id]?.running) === true ? 1 : 0),
    0,
  ) ?? 0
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

/** Inline Session title editor: Enter/blur commits, Escape cancels. */
function SessionTitleEditor({ sessionId, currentTitle, initial, label, commit, cancel }: {
  sessionId: SessionId
  currentTitle: string
  initial: string
  label: string
  commit: (sessionId: SessionId, value: string, currentTitle: string) => void
  cancel: () => void
}) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (save: boolean): void => {
    if (finished.current) return
    finished.current = true
    if (save) commit(sessionId, value, currentTitle)
    else cancel()
  }
  return (
    <input
      ref={ref}
      className={css.renameInput}
      value={value}
      aria-label={label}
      onClick={(event) => { event.stopPropagation() }}
      onDoubleClick={(event) => { event.stopPropagation() }}
      onChange={(event) => { setValue(event.target.value) }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(false)
        }
      }}
      onBlur={() => { finish(true) }}
    />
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
      {!summary.blank && <div className={css.hoverTime}>{hoverTimeLabel(summary.updatedAt, now, t)}</div>}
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
  onRenameRequest: (sessionId: SessionId, currentTitle: string) => void
  onRenameCommit: (sessionId: SessionId, value: string, currentTitle: string) => void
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
  onOpen, onRenameRequest, onRenameCommit, onRenameCancel,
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
  const titleRef = useRef<HTMLSpanElement>(null)
  const marquee = useHoverMarquee(titleRef, { hold: menuOpen })
  const rowRef = useRef<HTMLDivElement>(null)
  const hoverStatuses = sessionStatuses(
    summary,
    archived && status !== undefined ? { ...status, completionUnread: false, completionFailed: false } : status,
    runningSubagentCount,
    t,
  ).filter(rowStatus => !(archived && rowStatus.state === 'idle'))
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
      onClick={() => { onOpen(summary) }}
      {...getTriggerProps(summary.blank ? undefined : { kind: 'session', value: { sessionId: summary.id, displayTitle: rawTitle } }, {
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
          event.preventDefault()
          onOpen(summary)
        },
      }, menuOpener)}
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
              <SessionTitleEditor
                key={`${summary.id}:${editInitial}`}
                sessionId={summary.id}
                currentTitle={rawTitle}
                initial={editInitial}
                label={t('field.sessionName')}
                commit={onRenameCommit}
                cancel={onRenameCancel}
              />
            )
            : (
              <MarqueeText
                ref={titleRef}
                className={css.rowTitle}
                onDoubleClick={summary.blank || !renamable ? undefined : titleDoubleClick}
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
              <span className={css.time}>{timeLabel(summary.updatedAt, now, t)}</span>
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
  useSessionRenameTarget,
  useContextMenuOpener,
  useContextMenu,
  useHostInfo,
  closeSessionPanel,
  openSession,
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
  const renameTarget = useSessionRenameTarget(value => value)
  const home = useHostInfo(info => info.home)
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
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
  useEffect(() => { setShowArchived(false) }, [panel.open])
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
      if (target instanceof Element && target.closest('[role="menu"]') !== null) return
      closeSessionPanel()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown) }
  }, [panel.open, closeSessionPanel])

  useEffect(() => {
    if (!panel.open && renameTarget !== null) settleSessionRename()
  }, [panel.open, renameTarget, settleSessionRename])

  const normalSessions = useMemo(() => sortPanelSessions(
    loose
      ? orphanSessionSummaries(workspaceRows, list, archived)
      : workspace === undefined ? [] : workspaceSessionSummaries(workspace, list, archived),
    statuses,
    pinned,
  ), [loose, workspaceRows, list, archived, workspace, statuses, pinned])
  const archivedSessions = useMemo(() => sortPanelSessions(
    loose
      ? orphanArchivedSessionSummaries(workspaceRows, list, archived)
      : workspace === undefined ? [] : workspaceArchivedSessionSummaries(workspace, list, archived),
    statuses,
    pinned,
  ), [loose, workspaceRows, list, archived, workspace, statuses, pinned])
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

  const commitSessionRename = useCallback((
    sessionId: SessionId,
    value: string,
    currentTitle: string,
  ): void => {
    const next = value.trim()
    settleSessionRename()
    if (next === '' || next === currentTitle) return
    renameSession(sessionId, next).catch((reason: unknown) => {
      console.warn('session rename rejected:', reason)
      notifySessionRenameFailed()
    })
  }, [settleSessionRename, renameSession, notifySessionRenameFailed])

  if (!panel.open || spaceId === null) return null
  if (!loose && workspace === undefined) return null
  const title = loose
    ? t('group.loose')
    : workspace === undefined ? '' : workspaceDisplayTitle(workspace.title, t('workspace.defaultName'))
  const normalizedQuery = query.trim().toLowerCase()
  const visible = normalizedQuery === ''
    ? pool
    : pool.filter(session => sessionRowTitle(session, t).toLowerCase().includes(normalizedQuery))
  const currentId = currentRowSessionId(list)
  const now = Date.now()
  const totalCount = normalSessions.length + archivedSessions.length
  let emptyText = showArchived ? t('panel.archiveEmpty') : t('panel.empty')
  if (normalizedQuery !== '') emptyText = t('panel.noMatches')

  return (
    <section
      ref={panelRef}
      className={css.panel}
      data-session-panel=""
      aria-label={t('panel.aria')}
    >
      <header className={css.head}>
        <div className={css.titleRow}>
          <span className={css.folder} aria-hidden="true"><IconFolderCloseRegular size={15} /></span>
          <span className={css.title} title={title}>{title}</span>
          <span className={css.count}>{totalCount}</span>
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
              selected={session.id === currentId}
              archived={archived.has(session.id)}
              pinned={pinned.has(session.id)}
              editing={renameTarget?.sessionId === session.id}
              editInitial={renameTarget?.currentTitle ?? ''}
              now={now}
              home={home}
              t={t}
              onOpen={openRow}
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
    </section>
  )
}
