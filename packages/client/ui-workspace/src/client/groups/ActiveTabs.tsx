/**
 * Open-session tab strip filling the central column's `main.tabs` slot above
 * the selected main panel. Open tabs stay mounted in insertion order across
 * chat, plugin, and task pages and after activity ends; each card switches its
 * Session without opening the session panel, closes from its button or a middle
 * click, and keeps the active tab in view. The 60px strip stays mounted while
 * empty and labels the empty state once the Session catalog is ready.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import clsx from 'clsx'
import { IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { ActiveTabsProps } from '../contract/slots.ts'
import {
  LOOSE_SPACE_KEY, activeTabColor, openTabEntries, sessionRowTitle, sessionTimeLabel, type SessionPanelSpaceId,
} from '../groups.ts'
import { visiblePendingKind } from '../tree.ts'
import css from './ActiveTabs.module.css'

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
 * Render the open-session tab strip.
 * @param props - framework hooks, navigation callbacks, and locale seat.
 * @returns the always-mounted 60px strip.
 */
export function ActiveTabs({
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceGroups,
  useOpenTabs,
  openSession,
  selectSessionSpace,
  closeTab,
  t,
}: ActiveTabsProps) {
  const list = useSessions(state => state)
  const statuses = useSessionStatus(state => state)
  const workspaceRows = useWorkspaces(state => state.items)
  const layout = useWorkspaceGroups(state => state.layout)
  const openIds = useOpenTabs(state => state)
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
    () => openTabEntries(openIds, workspaces, list, archivedSet),
    [openIds, workspaces, list, archivedSet],
  )
  const workspaceById = useMemo(
    () => new Map(workspaces.map(workspace => [workspace.workspaceId, workspace])),
    [workspaces],
  )
  // Main session identity follows mainView retention directly: a hidden-origin
  // Session in the main view activates no ancestor's tab.
  const currentId = useMemo(
    () => Object.values(list.byId).find(row => (row.retainedBy.mainView ?? 0) > 0)?.id,
    [list],
  )
  const catalogReady = list.phase === 'ready'
  const tabsRef = useRef<HTMLDivElement>(null)
  const entryKey = entries.map(entry => entry.session.id).join('\u0000')
  useEffect(() => {
    const selected = tabsRef.current?.querySelector<HTMLElement>('[data-tab-main][aria-current="page"]')
    if (selected === null || selected === undefined) return
    /* v8 ignore next -- browsers provide scrollIntoView; jsdom omits it. */
    if (typeof selected.scrollIntoView === 'function') selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [currentId, entryKey])

  const activate = (spaceId: SessionPanelSpaceId, sessionId: SessionId): void => {
    selectSessionSpace(spaceId)
    openSession(sessionId)
  }
  const focusTab = (index: number): void => {
    const tabs = tabsRef.current?.querySelectorAll<HTMLButtonElement>('[data-tab-main]')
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
    <div className={css.strip} data-active-strip="" data-window-drag role="region" aria-label={t('tab.aria')}>
      {entries.length > 0 && (
        <div ref={tabsRef} className={css.tabs} data-active-tabs="" role="tablist">
          {entries.map((entry, index) => {
            const { spaceId, session } = entry
            const status = statuses.get(session.id)
            const waiting = status?.pendingInteraction !== undefined
            const running = status?.running ?? session.running
            let dotState: 'running' | 'waiting' | 'idle' = 'idle'
            let statusText = t('status.idle')
            if (waiting) {
              dotState = 'waiting'
              statusText = t('status.waitingInput')
            } else if (running) {
              dotState = 'running'
              statusText = t('status.running')
            }
            const pending = pendingLabel(status?.pendingInteraction?.kind, t)
            const title = sessionRowTitle(session, t)
            const spaceTitle = spaceId === LOOSE_SPACE_KEY
              ? t('group.loose')
              : workspaceById.get(spaceId)?.title ?? ''
            const updated = t('tab.updated', { t: sessionTimeLabel(session.updatedAt, now, t) })
            const tooltip = [title, spaceTitle, statusText, pending, updated].filter(Boolean).join(' · ')
            const closeLabel = t('tab.close', { title })
            const selected = session.id === currentId
            return (
              <div
                key={session.id}
                className={clsx(css.tab, selected && css.tabSelected)}
                data-active-tab=""
                data-session-id={session.id}
                data-space-id={spaceId}
                data-selected={selected || undefined}
                style={{ '--gc': activeTabColor(layout, spaceId) } as CSSProperties}
                onAuxClick={(event) => {
                  if (event.button !== 1) return
                  event.preventDefault()
                  closeTab(session.id)
                }}
              >
                <button
                  type="button"
                  role="tab"
                  data-tab-main=""
                  className={css.tabMain}
                  aria-selected={selected}
                  aria-current={selected ? 'page' : undefined}
                  title={tooltip}
                  onClick={() => { activate(spaceId, session.id) }}
                  onKeyDown={(event) => { onTabKeyDown(event, index) }}
                >
                  <span className={css.head}>
                    <span className={css.statusDot} data-status={dotState} aria-hidden="true" />
                    <span className={css.title}>{title}</span>
                  </span>
                  <span className={css.meta}>
                    <span className={css.space}>{spaceTitle}</span>
                    <span className={css.separator} aria-hidden="true">·</span>
                    <span className={css.updated}>{updated}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className={css.close}
                  data-tab-close=""
                  aria-label={closeLabel}
                  title={closeLabel}
                  onClick={() => { closeTab(session.id) }}
                >
                  <IconCloseOutlineRegular size={12} />
                </button>
              </div>
            )
          })}
        </div>
      )}
      {entries.length === 0 && catalogReady && (
        <span className={css.empty} data-tab-empty="">{t('tab.empty')}</span>
      )}
    </div>
  )
}
