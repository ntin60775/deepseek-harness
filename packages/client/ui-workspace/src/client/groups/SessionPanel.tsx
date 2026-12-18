/**
 * Left session panel filling `main.sessions`: header, name search, new-session
 * action, close button, and the selected space's non-archived sessions sorted
 * by activity, pin, and update time. Actions and inline renames live in the
 * row extensions; this surface owns navigation only.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import {
  IconCloseFillRegular, IconFolderCloseRegular, IconNewChatOutlineRegular, IconSearchOutlineRegular, relativeTime,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { SessionPanelProps } from '../contract/slots.ts'
import {
  LOOSE_SPACE_KEY, isActiveSession, orphanSessionSummaries, sessionRowTitle, sortPanelSessions,
  workspaceSessionSummaries,
} from '../groups.ts'
import { currentRowSessionId } from '../tree.ts'
import css from './SessionPanel.module.css'

/** Localized compact relative time. */
function timeLabel(updatedAt: number, now: number, t: SessionPanelProps['t']): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n })
}

/**
 * Render the session panel.
 * @param props - injected panel callbacks, standard hooks, and locale seat.
 * @returns the panel element tree, or null while closed.
 */
export function SessionPanel({
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceAccess,
  useSessionPanel,
  closeSessionPanel,
  openSession,
  startSession,
  t,
}: SessionPanelProps) {
  const panel = useSessionPanel(state => state)
  const workspaceRows = useWorkspaces(state => state.items)
  const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds)
  const pinnedSessionIds = useWorkspaces(state => state.pinnedSessionIds)
  const list = useSessions(state => state)
  const statuses = useSessionStatus(state => state)
  const [query, setQuery] = useState('')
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
      closeSessionPanel()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown) }
  }, [panel.open, closeSessionPanel])

  if (!panel.open || spaceId === null) return null
  if (!loose && workspace === undefined) return null
  const title = loose
    ? t('group.loose')
    : workspace === undefined ? '' : workspaceDisplayTitle(workspace.title, t('workspace.defaultName'))
  const sessions = sortPanelSessions(
    loose
      ? orphanSessionSummaries(workspaceRows, list, archived)
      : workspace === undefined ? [] : workspaceSessionSummaries(workspace, list, archived),
    statuses,
    pinned,
  )
  const normalizedQuery = query.trim().toLowerCase()
  const visible = normalizedQuery === ''
    ? sessions
    : sessions.filter(session => sessionRowTitle(session, t).toLowerCase().includes(normalizedQuery))
  const currentId = currentRowSessionId(list)
  const now = Date.now()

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
          <span className={css.count}>{sessions.length}</span>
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
      <div className={css.list}>
        {visible.length === 0
          ? (
            <div className={css.empty}>
              {normalizedQuery === '' ? t('panel.empty') : t('panel.noMatches')}
            </div>
          )
          : visible.map((session) => {
            const status = statuses.get(session.id)
            const active = isActiveSession(session, status)
            const selected = session.id === currentId
            return (
              <button
                key={session.id}
                type="button"
                className={clsx(css.row, selected && css.rowSelected)}
                data-session-id={session.id}
                aria-current={selected ? 'true' : undefined}
                title={sessionRowTitle(session, t)}
                onClick={() => { openSession(session.id) }}
              >
                <span
                  className={clsx(css.statusDot, active && css.statusActive)}
                  aria-hidden="true"
                />
                <span className={css.rowTitle}>{sessionRowTitle(session, t)}</span>
                {pinned.has(session.id) && <span className={css.pinDot} aria-hidden="true" />}
                <span className={css.time}>{timeLabel(session.updatedAt, now, t)}</span>
              </button>
            )
          })}
      </div>
    </section>
  )
}
