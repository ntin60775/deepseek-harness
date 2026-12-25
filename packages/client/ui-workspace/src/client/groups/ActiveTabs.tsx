/**
 * Open-session tab strip filling the central column's `main.tabs` slot above
 * the selected main panel. Open tabs stay mounted in their saved order, which
 * is the opening order by default and changes only through manual reordering,
 * across chat, plugin, and task pages and after activity ends; activity, update
 * time, pin, and reading never reorder them. Each card switches its Session
 * without opening the session panel, closes from its button or a middle click,
 * reveals archive, delete, and session-menu actions while hovered or focused,
 * and keeps the active tab in view. The 60px strip stays mounted while empty,
 * pages its horizontally scrolling cards with edge arrows or the wheel, lists
 * every open tab in a menu, reorders cards by pointer drag without remounting
 * them, starts a new Session, and labels the empty state once the Session
 * catalog is ready.
 */
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent,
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
/** Pointer travel from the press before a tab press becomes a drag. */
const TAB_DRAG_THRESHOLD_PX = 8
/** Gap between tab cards; matches `.tabs` in ActiveTabs.module.css. */
const TAB_CARD_GAP_PX = 5
/** Neighbor travel for one crossed card during a drag. */
const TAB_DRAG_STEP_PX = TAB_CARD_WIDTH + TAB_CARD_GAP_PX

type DotState = 'waiting' | 'running' | 'unread' | 'idle'

/** Visible transform state of one active tab drag. */
interface TabDragView {
  readonly sourceId: SessionId
  readonly fromIndex: number
  readonly targetIndex: number
  readonly offset: number
}

/** One pointer press that may become a tab drag. */
interface TabGesture {
  readonly pointerId: number
  readonly card: HTMLElement
  readonly sourceId: SessionId
  readonly fromIndex: number
  readonly startX: number
  readonly startY: number
  readonly openIds: readonly SessionId[]
  readonly entryIds: readonly SessionId[]
  active: boolean
  captured: boolean
  targetIndex: number
}

/** One-shot click suppressor after a drag passed the activation threshold. */
interface ClickSuppressor {
  readonly sessionId: SessionId
  readonly timer: ReturnType<typeof setTimeout>
}

/** Clamp a drag's target index to the current card range. */
function clampDragIndex(index: number, count: number): number {
  return Math.min(Math.max(index, 0), count - 1)
}

/** Release a captured pointer when the browser exposes pointer capture. */
function releaseTabPointerCapture(gesture: TabGesture): void {
  const card = gesture.card
  if (typeof card.hasPointerCapture !== 'function' || typeof card.releasePointerCapture !== 'function') return
  /* v8 ignore next -- jsdom omits pointer capture unless the test stubs it. */
  if (card.hasPointerCapture(gesture.pointerId)) card.releasePointerCapture(gesture.pointerId)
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
  transform: string | undefined
  dragSource: boolean
  consumeSuppressedClick: (sessionId: SessionId) => boolean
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
  transform, dragSource, consumeSuppressedClick,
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
      data-drag-source={dragSource ? '' : undefined}
      style={{ '--gc': groupColor, ...(transform === undefined ? {} : { transform }) } as CSSProperties}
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
        onClick={(event) => {
          if (consumeSuppressedClick(session.id)) {
            event.preventDefault()
            event.stopPropagation()
            return
          }
          onActivate(entry.spaceId, session.id)
        }}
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
  reorderTabs,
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
  const [dragView, setDragView] = useState<TabDragView | null>(null)
  const [gestureEpoch, setGestureEpoch] = useState(0)
  const reorderTabsRef = useRef(reorderTabs)
  reorderTabsRef.current = reorderTabs
  const gestureRef = useRef<TabGesture | null>(null)
  const cancelGestureRef = useRef<(() => void) | null>(null)
  const clickSuppressorRef = useRef<ClickSuppressor | null>(null)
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
  }, [currentId])

  const clearClickSuppressor = useCallback((): void => {
    const suppressor = clickSuppressorRef.current
    if (suppressor === null) return
    clearTimeout(suppressor.timer)
    clickSuppressorRef.current = null
  }, [])
  const suppressNextClick = useCallback((sessionId: SessionId): void => {
    clearClickSuppressor()
    const timer = setTimeout(() => {
      if (clickSuppressorRef.current?.timer === timer) clickSuppressorRef.current = null
    }, 0)
    clickSuppressorRef.current = { sessionId, timer }
  }, [clearClickSuppressor])
  const consumeSuppressedClick = useCallback((sessionId: SessionId): boolean => {
    const suppressor = clickSuppressorRef.current
    if (suppressor === null || suppressor.sessionId !== sessionId) return false
    clearClickSuppressor()
    return true
  }, [clearClickSuppressor])
  useEffect(() => () => { clearClickSuppressor() }, [clearClickSuppressor])

  useEffect(() => {
    const gesture = gestureRef.current
    if (gesture === null) return
    const finish = (commit: boolean): void => {
      const current = gestureRef.current
      if (current !== gesture) return
      gestureRef.current = null
      cancelGestureRef.current = null
      setDragView(null)
      setGestureEpoch(epoch => epoch + 1)
      if (current.captured) releaseTabPointerCapture(current)
      if (!current.active) return
      suppressNextClick(current.sourceId)
      if (!commit || current.targetIndex === current.fromIndex) return
      const targetId = current.entryIds[current.targetIndex]
      if (targetId === undefined) return
      const insertAt = current.openIds.indexOf(targetId)
      if (insertAt === -1) return
      const next = current.openIds.filter(id => id !== current.sourceId)
      next.splice(insertAt, 0, current.sourceId)
      reorderTabsRef.current(next)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      finish(false)
    }
    const onBlur = (): void => { finish(false) }
    const onPointerMove = (event: PointerEvent): void => {
      const current = gestureRef.current
      if (current !== gesture || event.pointerId !== current.pointerId) return
      const dx = event.clientX - current.startX
      const dy = event.clientY - current.startY
      if (!current.active) {
        if (Math.hypot(dx, dy) < TAB_DRAG_THRESHOLD_PX) return
        current.active = true
        if (typeof current.card.setPointerCapture === 'function') {
          /* v8 ignore next -- jsdom omits pointer capture unless the test stubs it. */
          current.card.setPointerCapture(current.pointerId)
          current.captured = true
        }
        window.addEventListener('keydown', onKeyDown)
      }
      current.targetIndex = clampDragIndex(
        current.fromIndex + Math.round(dx / TAB_DRAG_STEP_PX),
        current.entryIds.length,
      )
      setDragView({
        sourceId: current.sourceId,
        fromIndex: current.fromIndex,
        targetIndex: current.targetIndex,
        offset: dx,
      })
    }
    const onPointerUp = (event: PointerEvent): void => {
      if (gestureRef.current !== gesture || event.pointerId !== gesture.pointerId) return
      finish(true)
    }
    const onPointerCancel = (event: PointerEvent): void => {
      if (gestureRef.current !== gesture || event.pointerId !== gesture.pointerId) return
      finish(false)
    }
    const onLostPointerCapture = (event: PointerEvent): void => {
      if (gestureRef.current !== gesture || event.pointerId !== gesture.pointerId) return
      finish(false)
    }
    const cancel = (): void => { finish(false) }
    cancelGestureRef.current = cancel
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('blur', onBlur)
    gesture.card.addEventListener('lostpointercapture', onLostPointerCapture)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', onBlur)
      gesture.card.removeEventListener('lostpointercapture', onLostPointerCapture)
      if (cancelGestureRef.current === cancel) cancelGestureRef.current = null
      if (gestureRef.current === gesture) {
        gestureRef.current = null
        if (gesture.captured) releaseTabPointerCapture(gesture)
      }
    }
  }, [gestureEpoch, suppressNextClick])

  useEffect(() => {
    const gesture = gestureRef.current
    if (gesture === null) return
    const sameOrder = gesture.openIds.length === openIds.length
      && gesture.openIds.every((id, index) => id === openIds[index])
    if (!sameOrder) cancelGestureRef.current?.()
  }, [openIds])

  const startTabGesture = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || gestureRef.current !== null) return
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('[data-tab-main]') === null) return
    if (target.closest('[data-tab-close], [data-tab-actions]') !== null) return
    const card = target.closest<HTMLElement>('[data-active-tab]')
    if (card === null) return
    const fromIndex = entries.findIndex(entry => entry.session.id === card.getAttribute('data-session-id'))
    const sourceId = entries[fromIndex]?.session.id
    if (sourceId === undefined) return
    clearClickSuppressor()
    gestureRef.current = {
      pointerId: event.pointerId,
      card,
      sourceId,
      fromIndex,
      startX: event.clientX,
      startY: event.clientY,
      openIds: [...openIds],
      entryIds: entries.map(entry => entry.session.id),
      active: false,
      captured: false,
      targetIndex: fromIndex,
    }
    setGestureEpoch(epoch => epoch + 1)
  }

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
  const dragTransform = (index: number): string | undefined => {
    if (dragView === null) return undefined
    if (index === dragView.fromIndex) return `translateX(${dragView.offset}px)`
    if (dragView.fromIndex < dragView.targetIndex && index > dragView.fromIndex && index <= dragView.targetIndex) {
      return `translateX(-${TAB_DRAG_STEP_PX}px)`
    }
    if (dragView.targetIndex < dragView.fromIndex && index >= dragView.targetIndex && index < dragView.fromIndex) {
      return `translateX(${TAB_DRAG_STEP_PX}px)`
    }
    return undefined
  }

  return (
    <div className={css.strip} data-active-strip="" data-window-drag role="region" aria-label={t('tab.aria')}>
      {entries.length > 0 && (
        <div
          ref={tabsRef}
          className={css.tabs}
          data-active-tabs=""
          data-dragging={dragView === null ? undefined : ''}
          role="tablist"
          onScroll={updateEdges}
          onPointerDown={startTabGesture}
        >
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
                transform={dragTransform(index)}
                dragSource={dragView?.sourceId === session.id}
                consumeSuppressedClick={consumeSuppressedClick}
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
