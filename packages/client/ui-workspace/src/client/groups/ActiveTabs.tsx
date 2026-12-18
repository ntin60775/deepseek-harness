/**
 * Active-session strip filling the central column's `main.tabs` slot above the
 * selected main panel. Active rows always show, including on plugin and task
 * pages and while no Session is active; each tab opens its Session without
 * opening the left session panel and scrolls into view when selected.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import clsx from 'clsx'
import { StateDot, relativeTime } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { ActiveTabsProps } from '../contract/slots.ts'
import {
  LOOSE_SPACE_KEY, activeTabColor, activeTabEntries, sessionRowTitle, type SessionPanelSpaceId,
} from '../groups.ts'
import { currentRowSessionId, visiblePendingKind } from '../tree.ts'
import css from './ActiveTabs.module.css'

/** Localized compact relative time. */
function timeLabel(updatedAt: number, now: number, t: ActiveTabsProps['t']): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n })
}

/** Specific pending-interaction label, or nothing for an unknown kind. */
function pendingLabel(kind: string | undefined, t: ActiveTabsProps['t']): string | undefined {
  switch (visiblePendingKind(kind)) {
    case 'approval': return t('status.waitingApproval')
    case 'plan-review': return t('status.planReview')
    case 'question': return t('status.waitingAnswer')
    case undefined: return undefined
    /* v8 ignore next -- closed pending-kind union */
    default: return undefined
  }
}

/**
 * Render the active-session tab strip.
 * @param props - framework hooks, navigation callbacks, and locale seat.
 * @returns the strip, always mounted even with no active Session.
 */
export function ActiveTabs({
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceGroups,
  openSession,
  selectSessionSpace,
  t,
}: ActiveTabsProps) {
  const list = useSessions(state => state)
  const statuses = useSessionStatus(state => state)
  const workspaceRows = useWorkspaces(state => state.items)
  const layout = useWorkspaceGroups(state => state.layout)
  const defaultWorkspaceName = t('workspace.defaultName')
  const workspaces = useMemo(
    () => workspaceRows.map(workspace => ({
      ...workspace, title: workspaceDisplayTitle(workspace.title, defaultWorkspaceName),
    })),
    [workspaceRows, defaultWorkspaceName],
  )
  const archived = useWorkspaces(state => state.archivedSessionIds)
  const archivedSet = useMemo(() => new Set(archived), [archived])
  const entries = useMemo(
    () => activeTabEntries(layout, workspaces, list, archivedSet, statuses),
    [layout, workspaces, list, archivedSet, statuses],
  )
  const workspaceById = useMemo(
    () => new Map(workspaces.map(workspace => [workspace.workspaceId, workspace])),
    [workspaces],
  )
  const currentId = currentRowSessionId(list)
  const tabsRef = useRef<HTMLDivElement>(null)
  const entryKey = entries.map(entry => entry.session.id).join('\u0000')
  useEffect(() => {
    const selected = tabsRef.current?.querySelector<HTMLElement>('[data-active-tab][aria-current="page"]')
    if (selected === null || selected === undefined) return
    /* v8 ignore next -- browsers provide scrollIntoView; jsdom omits it. */
    if (typeof selected.scrollIntoView === 'function') selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [currentId, entryKey])

  const activate = (spaceId: SessionPanelSpaceId, sessionId: SessionId): void => {
    selectSessionSpace(spaceId)
    openSession(sessionId)
  }
  const focusTab = (index: number): void => {
    const tabs = tabsRef.current?.querySelectorAll<HTMLButtonElement>('[data-active-tab]')
    if (tabs === undefined || tabs.length === 0) return
    tabs[(index + tabs.length) % tabs.length]?.focus()
  }
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (event.target !== event.currentTarget) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
    switch (event.key) {
      case 'ArrowRight': event.preventDefault(); focusTab(index + 1); break
      case 'ArrowLeft': event.preventDefault(); focusTab(index - 1); break
      case 'Home': event.preventDefault(); focusTab(0); break
      case 'End': event.preventDefault(); focusTab(entries.length - 1); break
      case 'Enter':
      case ' ': {
        const entry = entries[index]
        if (entry === undefined) return
        event.preventDefault()
        activate(entry.spaceId, entry.session.id)
        break
      }
      default: break
    }
  }
  const now = Date.now()

  return (
    <div className={css.strip} data-active-strip="" role="region" aria-label={t('tab.aria')}>
      <div ref={tabsRef} className={css.tabs} data-active-tabs="">
        {entries.map((entry, index) => {
          const { spaceId, session } = entry
          const status = statuses.get(session.id)
          const waiting = status?.pendingInteraction !== undefined
          const pending = pendingLabel(status?.pendingInteraction?.kind, t)
          const statusText = waiting
            ? t('status.waitingInput')
            : (status?.running ?? session.running) ? t('status.running') : t('status.idle')
          const title = sessionRowTitle(session, t)
          const spaceTitle = spaceId === LOOSE_SPACE_KEY
            ? t('group.loose')
            : workspaceById.get(spaceId)?.title ?? ''
          const updated = t('tab.updated', { t: timeLabel(session.updatedAt, now, t) })
          const tooltip = [title, spaceTitle, statusText, pending, updated].filter(Boolean).join(' · ')
          const selected = session.id === currentId
          return (
            <button
              key={session.id}
              type="button"
              className={clsx(css.tab, selected && css.tabSelected, waiting ? css.tabWaiting : css.tabRunning)}
              data-active-tab=""
              data-session-id={session.id}
              data-space-id={spaceId}
              data-selected={selected || undefined}
              aria-current={selected ? 'page' : undefined}
              style={{ '--gc': activeTabColor(layout, spaceId) } as CSSProperties}
              title={tooltip}
              onClick={() => { activate(spaceId, session.id) }}
              onKeyDown={(event) => { onTabKeyDown(event, index) }}
            >
              <span className={css.head}>
                <StateDot state={waiting ? 'warning' : 'ongoing'} size={12} />
                <span className={css.title}>{title}</span>
                <span className={clsx(css.pill, waiting ? css.pillWaiting : css.pillRunning)}>{statusText}</span>
              </span>
              <span className={css.meta}>
                <span className={css.space}>{spaceTitle}</span>
                {pending !== undefined && (
                  <>
                    <span className={css.separator} aria-hidden="true">·</span>
                    <span className={css.pending}>{pending}</span>
                  </>
                )}
              </span>
              <span className={css.foot}>{updated}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
