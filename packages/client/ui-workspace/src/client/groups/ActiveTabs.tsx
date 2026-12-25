/**
 * Open-session tab strip filling the central column's `main.tabs` slot above
 * the selected main panel. Open tabs stay mounted in insertion order across
 * chat, plugin, and task pages and after activity ends; each card switches its
 * Session without opening the session panel, closes from its button or a middle
 * click, reveals archive, delete, and session-menu actions while hovered or
 * focused, and keeps the active tab in view. The 60px strip stays mounted while
 * empty, pages its horizontally scrolling cards with edge arrows or the wheel,
 * lists every open tab in a menu, starts a new Session, and labels the empty
 * state once the Session catalog is ready.
 */
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent,
} from 'react'
import clsx from 'clsx'
import {
  IconArchiveOutlineRegular, IconChevronDownOutlineRegular, IconChevronLeftOutlineRegular,
  IconChevronRightOutlineRegular, IconCloseOutlineRegular, IconPlusOutlineRegular, IconTrashOutlineRegular,
  MarqueeText, Menu, useHoverMarquee,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { SessionStatus } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { ActiveTabsProps } from '../contract/slots.ts'
import {
  LOOSE_SPACE_KEY, activeTabColor, activeTabSessionId, openTabEntries, sessionRowTitle, sessionTimeLabel,
  type OpenTabEntry, type SessionPanelSpaceId,
} from '../groups.ts'
import { visiblePendingKind } from '../tree.ts'
import css from './ActiveTabs.module.css'

/** Width of one tab card; the arrow step keeps one whole card in view. */
const TAB_CARD_WIDTH = 220
/** Narrowest arrow step, so a compressed strip still pages a useful distance. */
const MIN_PAGE_STEP = 200
/** Pixels per line for `DOM_DELTA_LINE` wheel deltas. */
const WHEEL_LINE_PX = 16
/** Largest wheel travel per tick, so a fast wheel stays followable. */
const WHEEL_TICK_LIMIT = 60
/** Open-tab rows shown before the overflow menu scrolls its list. */
const MENU_VISIBLE_ROWS = 12

type DotState = 'waiting' | 'running' | 'unread' | 'idle'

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

/** One predicate order for the status dot: pending, running, unread on an inactive tab, idle. */
function tabDotState(status: SessionStatus | undefined, running: boolean, selected: boolean): DotState {
  if (status?.pendingInteraction !== undefined) return 'waiting'
  if (running) return 'running'
  if (status?.completionUnread === true && !selected) return 'unread'
  return 'idle'
}

/** Localized label of one status-dot state. */
function tabStatusLabel(state: DotState, t: ActiveTabsProps['t']): string {
  switch (state) {
    case 'waiting': return t('status.waitingInput')
    case 'running': return t('status.running')
    case 'unread': return t('status.unread')
    case 'idle': return t('status.idle')
  }
}

/** Join keycaps with `+`; a Windows key list already carries separate `+` entries. */
function keycapTitle(keys: readonly string[]): string {
  return keys.filter(key => key !== '+').join('+')
}

/** Smooth paging unless the user asked for reduced motion. */
function pageBehavior(): ScrollBehavior {
  // jsdom (the unit lane) implements no matchMedia despite lib.dom's
  // non-optional typing; the optional call keeps that lane on the default.
  const matchMedia = (window as { matchMedia?: Window['matchMedia'] }).matchMedia
  return matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

interface TabCardProps {
  entry: OpenTabEntry
  index: number
  selected: boolean
  title: string
  spaceTitle: string
  updated: string
  closeLabel: string
  groupColor: string
  status: SessionStatus | undefined
  shortcutTitle: string | undefined
  t: ActiveTabsProps['t']
  onActivate: (spaceId: SessionPanelSpaceId, sessionId: SessionId) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>, index: number) => void
  onClose: (sessionId: SessionId) => void
  onArchive: (sessionId: SessionId) => void
  onDeleteRequest: (sessionId: SessionId, displayTitle: string) => void
  renderFactorySlot: ActiveTabsProps['renderFactorySlot']
  useSessionAccess: ActiveTabsProps['useSessionAccess']
  useContextMenu: ActiveTabsProps['useContextMenu']
}

/** One open-tab card with its own menu trigger, title marquee, and action controls. */
function TabCard({
  entry, index, selected, title, spaceTitle, updated, closeLabel, groupColor, status, shortcutTitle, t,
  onActivate, onKeyDown, onClose, onArchive, onDeleteRequest,
  renderFactorySlot, useSessionAccess, useContextMenu,
}: TabCardProps) {
  const { session } = entry
  const { getTriggerProps } = useContextMenu()
  const titleRef = useRef<HTMLSpanElement>(null)
  const marquee = useHoverMarquee(titleRef)
  const menuOpener = useId()
  const canArchive = useSessionAccess(session.id, 'workspace/archiveSession')
  const canDelete = useSessionAccess(session.id, 'session/delete')
  const menuTarget = session.blank
    ? undefined
    : { kind: 'session' as const, value: { sessionId: session.id, displayTitle: title } }
  const menuButton = session.blank
    ? null
    : renderFactorySlot('contextMenu.button', {
      target: { kind: 'session', value: { sessionId: session.id, displayTitle: title } },
      label: t('actions.session.aria', { name: title }),
      size: 'row',
      opener: menuOpener,
    })
  const hasMenuButton = menuButton !== null && menuButton !== undefined && menuButton !== false
  const showActions = !session.blank && (canArchive || canDelete || hasMenuButton)
  const mainTrigger = getTriggerProps(menuTarget, {
    onKeyDown: (event) => { onKeyDown(event, index) },
  }, menuOpener)
  const cardTrigger = getTriggerProps(menuTarget, { tabIndex: -1 }, menuOpener)
  const running = status?.running ?? session.running
  const dotState = tabDotState(status, running, selected)
  const pending = pendingLabel(status?.pendingInteraction?.kind, t)
  const statusText = tabStatusLabel(dotState, t)
  const tooltip = [title, shortcutTitle, spaceTitle, statusText, pending, updated].filter(Boolean).join(' · ')
  const stopAction = (event: { stopPropagation: () => void }): void => { event.stopPropagation() }

  return (
    <div
      className={clsx(css.tab, selected && css.tabSelected)}
      data-active-tab=""
      data-session-id={session.id}
      data-space-id={entry.spaceId}
      data-selected={selected || undefined}
      style={{ '--gc': groupColor } as CSSProperties}
      {...cardTrigger}
      onAuxClick={(event) => {
        if (event.button !== 1) return
        event.preventDefault()
        onClose(session.id)
      }}
      onPointerEnter={marquee.onPointerEnter}
      onPointerLeave={marquee.onPointerLeave}
    >
      <button
        type="button"
        role="tab"
        data-tab-main=""
        className={css.tabMain}
        aria-selected={selected}
        aria-current={selected ? 'page' : undefined}
        title={tooltip}
        {...mainTrigger}
        onClick={() => { onActivate(entry.spaceId, session.id) }}
      >
        <span className={css.head}>
          <span className={css.statusDot} data-status={dotState} aria-hidden="true" />
          <MarqueeText ref={titleRef} className={css.title}>{title}</MarqueeText>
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
        onClick={() => { onClose(session.id) }}
      >
        <IconCloseOutlineRegular size={12} />
      </button>
      {showActions && (
        <div data-tab-actions="">
          {canArchive && (
            <button
              type="button"
              className={css.actionButton}
              aria-label={t('actions.archive')}
              title={t('actions.archive')}
              onPointerDown={stopAction}
              onClick={(event) => { stopAction(event); onArchive(session.id) }}
            >
              <IconArchiveOutlineRegular size={14} />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className={css.actionButton}
              data-delete-action=""
              aria-label={t('actions.delete')}
              title={t('actions.delete')}
              onPointerDown={stopAction}
              onClick={(event) => { stopAction(event); onDeleteRequest(session.id, title) }}
            >
              <IconTrashOutlineRegular size={14} />
            </button>
          )}
          {menuButton}
        </div>
      )}
    </div>
  )
}

/**
 * Render the open-session tab strip.
 * @param props - framework hooks, navigation callbacks, factories, and locale seat.
 * @returns the always-mounted 60px strip.
 */
export function ActiveTabs({
  useSessions,
  useSessionStatus,
  useWorkspaces,
  useWorkspaceGroups,
  useOpenTabs,
  useShortcuts,
  useSessionAccess,
  useContextMenu,
  renderFactorySlot,
  openSession,
  selectSessionSpace,
  closeTab,
  archiveSession,
  requestDeleteSession,
  startSession,
  t,
}: ActiveTabsProps) {
  const list = useSessions(state => state)
  const statuses = useSessionStatus(state => state)
  const workspaceRows = useWorkspaces(state => state.items)
  const layout = useWorkspaceGroups(state => state.layout)
  const openIds = useOpenTabs(state => state)
  const shortcuts = useShortcuts(rows => rows)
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
  // A hidden-origin Session in the main view activates no ancestor's tab.
  const currentId = useMemo(
    () => activeTabSessionId(list, openIds),
    [list, openIds],
  )
  const catalogReady = list.phase === 'ready'
  const tabsRef = useRef<HTMLDivElement>(null)
  const entryKey = entries.map(entry => entry.session.id).join('\u0000')
  const [edges, setEdges] = useState({ left: false, right: false })
  const [menuOpen, setMenuOpen] = useState(false)
  const updateEdges = useCallback(() => {
    const el = tabsRef.current
    if (el === null) {
      setEdges(previous => previous.left || previous.right ? { left: false, right: false } : previous)
      return
    }
    // 1px slack: engines report fractional scroll positions at the edges.
    const left = el.scrollLeft > 1
    const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 1
    setEdges(previous => previous.left === left && previous.right === right ? previous : { left, right })
  }, [])
  // Arrow visibility is a React render branch keyed to measured overflow, so
  // CSS cannot express it. This pixel read follows AttachmentRail.tsx and the
  // overflow requirement to recompute on a tab list change.
  useLayoutEffect(() => { updateEdges() }, [entryKey, updateEdges])
  useEffect(() => {
    const el = tabsRef.current
    /* v8 ignore next -- the scroll container renders only with at least one entry. */
    if (el === null) return
    const observer = new ResizeObserver(updateEdges)
    observer.observe(el)
    // The strip scrolls horizontally only: a vertical wheel tick must not
    // scroll the conversation behind it, so the exclusion needs a manually
    // attached non-passive listener. A diagonal trackpad pan keeps its
    // horizontal intent; a pure vertical tick converts to a horizontal step.
    const onWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return
      const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? WHEEL_LINE_PX
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? el.clientWidth : 1
      event.preventDefault()
      el.scrollBy({
        left: event.deltaX !== 0
          ? event.deltaX * scale
          : Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY) * scale, WHEEL_TICK_LIMIT),
        behavior: 'auto',
      })
    }
    const wheelOptions: AddEventListenerOptions = { passive: false }
    el.addEventListener('wheel', onWheel, wheelOptions)
    return () => {
      observer.disconnect()
      el.removeEventListener('wheel', onWheel, wheelOptions)
    }
  }, [entryKey, updateEdges])
  useEffect(() => {
    const selected = tabsRef.current?.querySelector<HTMLElement>('[data-active-tab][data-selected]')
    if (selected === null || selected === undefined) return
    /* v8 ignore next -- browsers provide scrollIntoView; jsdom omits it. */
    if (typeof selected.scrollIntoView === 'function') selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [currentId, entryKey])

  const activate = useCallback((spaceId: SessionPanelSpaceId, sessionId: SessionId): void => {
    selectSessionSpace(spaceId)
    openSession(sessionId)
  }, [selectSessionSpace, openSession])
  const focusTab = useCallback((index: number): void => {
    const tabs = tabsRef.current?.querySelectorAll<HTMLButtonElement>('[data-tab-main]')
    if (tabs === undefined || tabs.length === 0) return
    tabs[(index + tabs.length) % tabs.length]?.focus()
  }, [])
  const onTabKeyDown = useCallback((event: KeyboardEvent<HTMLElement>, index: number): void => {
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
  }, [activate, entries, focusTab])
  const page = useCallback((direction: -1 | 1): void => {
    const el = tabsRef.current
    /* v8 ignore next -- the arrows render only while the scroll container is mounted. */
    if (el === null) return
    el.scrollBy({
      left: direction * Math.max(el.clientWidth - TAB_CARD_WIDTH, MIN_PAGE_STEP),
      behavior: pageBehavior(),
    })
  }, [])
  const closeMenu = useCallback((): void => { setMenuOpen(false) }, [])
  const selectMenuTab = useCallback((id: string): void => {
    const entry = entries.find(candidate => candidate.session.id === id)
    if (entry === undefined) return
    setMenuOpen(false)
    activate(entry.spaceId, entry.session.id)
  }, [activate, entries])
  const tabShortcuts = useMemo(
    () => Array.from({ length: 9 }, (_, index) => {
      const entry = shortcuts.find(row => row.id === (`session.tab${index + 1}` as ShortcutCommandId))
      return entry !== undefined && entry.keys.length > 0 ? entry : undefined
    }),
    [shortcuts],
  )
  const now = Date.now()
  const menuItems = entries.map((entry, index) => {
    const status = statuses.get(entry.session.id)
    const state = tabDotState(status, status?.running ?? entry.session.running, entry.session.id === currentId)
    const shortcut = tabShortcuts[index]
    return {
      id: entry.session.id,
      label: sessionRowTitle(entry.session, t),
      icon: <span className={css.menuDot} data-status={state} aria-hidden="true" />,
      ...(shortcut === undefined ? {} : { shortcut: { keys: shortcut.keys, aria: shortcut.aria } }),
    }
  })

  return (
    <div className={css.strip} data-active-strip="" data-window-drag role="region" aria-label={t('tab.aria')}>
      {entries.length > 0 && (
        <div ref={tabsRef} className={css.tabs} data-active-tabs="" role="tablist" onScroll={updateEdges}>
          {entries.map((entry, index) => {
            const { spaceId, session } = entry
            const status = statuses.get(session.id)
            const title = sessionRowTitle(session, t)
            const spaceTitle = spaceId === LOOSE_SPACE_KEY
              ? t('group.loose')
              : workspaceById.get(spaceId)?.title ?? ''
            const updated = t('tab.updated', { t: sessionTimeLabel(session.updatedAt, now, t) })
            const closeLabel = t('tab.close', { title })
            const selected = session.id === currentId
            const shortcut = tabShortcuts[index]
            return (
              <TabCard
                key={session.id}
                entry={entry}
                index={index}
                selected={selected}
                title={title}
                spaceTitle={spaceTitle}
                updated={updated}
                closeLabel={closeLabel}
                groupColor={activeTabColor(layout, spaceId)}
                status={status}
                shortcutTitle={shortcut === undefined ? undefined : keycapTitle(shortcut.keys)}
                t={t}
                onActivate={activate}
                onKeyDown={onTabKeyDown}
                onClose={closeTab}
                onArchive={archiveSession}
                onDeleteRequest={requestDeleteSession}
                renderFactorySlot={renderFactorySlot}
                useSessionAccess={useSessionAccess}
                useContextMenu={useContextMenu}
              />
            )
          })}
        </div>
      )}
      <div className={css.controls} data-tab-controls="">
        {edges.left && (
          <button
            type="button"
            className={css.control}
            aria-label={t('tab.scrollLeft')}
            title={t('tab.scrollLeft')}
            onClick={() => { page(-1) }}
          >
            <IconChevronLeftOutlineRegular size={14} />
          </button>
        )}
        {edges.right && (
          <button
            type="button"
            className={css.control}
            aria-label={t('tab.scrollRight')}
            title={t('tab.scrollRight')}
            onClick={() => { page(1) }}
          >
            <IconChevronRightOutlineRegular size={14} />
          </button>
        )}
        <Menu
          open={menuOpen}
          onClose={closeMenu}
          anchor={(
            <button
              type="button"
              className={css.control}
              aria-label={t('tab.menu')}
              title={t('tab.menu')}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => { setMenuOpen(open => !open) }}
            >
              <IconChevronDownOutlineRegular size={14} />
            </button>
          )}
          items={menuItems}
          selectedId={currentId}
          onSelect={selectMenuTab}
          portal
          align="end"
          maxVisibleRows={MENU_VISIBLE_ROWS}
        />
        <button
          type="button"
          className={css.control}
          aria-label={t('tab.new')}
          title={t('tab.new')}
          onClick={() => { startSession() }}
        >
          <IconPlusOutlineRegular size={14} />
        </button>
      </div>
      {entries.length === 0 && catalogReady && (
        <span className={css.empty} data-tab-empty="">{t('tab.empty')}</span>
      )}
    </div>
  )
}
