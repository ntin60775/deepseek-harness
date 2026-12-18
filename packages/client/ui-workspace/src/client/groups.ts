/** Client derivation for Workspace groups, synthetic groups, and panel rows. */
import type {
  SessionListState, SessionSearchResultItem, SessionSummary,
} from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  WorkspaceGroupsLayout, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { relativeTime } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SYNTHETIC_GROUP_COLORS } from '@deepseek-ai/dsh-util-workspace-path'
import type { WorkspaceBrowserProps } from './contract/slots.ts'

/** UI-only key of the synthetic "Ungrouped" sessions group and panel space. */
export const LOOSE_SPACE_KEY = '__loose' as const
/** Reserved color of the synthetic "No group" Workspace group. */
export const UNGROUPED_GROUP_COLOR = SYNTHETIC_GROUP_COLORS.ungrouped
/** Reserved color of the synthetic "Ungrouped" sessions group. */
export const LOOSE_GROUP_COLOR = SYNTHETIC_GROUP_COLORS.loose
/** UI-only key of the synthetic "No group" Workspace group. */
export const UNGROUPED_GROUP_KEY = '__ungrouped' as const
/** Pause between the latest search keystroke and the Host content-search request. */
export const SEARCH_DEBOUNCE_MS = 250
/** `session/search` query bound, measured in JavaScript UTF-16 code units. */
export const SEARCH_QUERY_MAX_CODE_UNITS = 500

/** A panel space: a real Workspace or the synthetic ungrouped-sessions group. */
export type SessionPanelSpaceId = WorkspaceId | typeof LOOSE_SPACE_KEY

/**
 * Whether one Session origin is hidden from every sidebar and panel surface.
 * @param origin - durable Session origin.
 * @returns true for `subagent`, `side`, and `mission`; `rewind` stays visible.
 */
export function isHiddenOrigin(origin: SessionSummary['origin']): boolean {
  return origin === 'subagent' || origin === 'side' || origin === 'mission'
}

/**
 * Whether a Session is visible in normal lists: not archived and not origin-hidden.
 * @param summary - Session catalog row.
 * @param archived - registry-global archive set.
 * @returns true when the row may appear in ordinary lists and counts.
 */
export function isVisibleSession(summary: SessionSummary, archived: ReadonlySet<SessionId>): boolean {
  return !archived.has(summary.id) && !isHiddenOrigin(summary.origin)
}

/**
 * Whether a Session is active for ordering: awaiting input or running.
 * @param summary - Session catalog row.
 * @param status - current UI status, when known.
 * @returns true when pending interaction is set or the Session runs.
 */
export function isActiveSession(summary: SessionSummary, status: SessionStatus | undefined): boolean {
  return status?.pendingInteraction !== undefined || (status?.running ?? summary.running)
}

/** One merged search row: the Session and the panel space that owns it. */
export interface SessionSearchHit {
  readonly spaceId: SessionPanelSpaceId
  readonly session: SessionSummary
  /** Host content-search snippet, present for content hits and duplicated title hits. */
  readonly snippet?: string
}

/** Merged sidebar search results, bounded by the Host result limit. */
export interface SessionSearchResults {
  readonly items: readonly SessionSearchHit[]
  readonly hasMore: boolean
}

/** One active-tab entry: an active visible Session and its owning panel space. */
export interface ActiveTabEntry {
  readonly spaceId: SessionPanelSpaceId
  readonly session: SessionSummary
}

/**
 * Keep a sidebar search query inside the `session/search` wire contract.
 * @param value - raw input value.
 * @returns the value without NUL characters, cut at the wire bound without splitting a surrogate pair.
 */
export function sanitizeSearchQuery(value: string): string {
  const withoutNul = value.replaceAll('\0', '')
  if (withoutNul.length <= SEARCH_QUERY_MAX_CODE_UNITS) return withoutNul
  let end = SEARCH_QUERY_MAX_CODE_UNITS
  const last = withoutNul.charCodeAt(end - 1)
  const next = withoutNul.charCodeAt(end)
  if (last >= 0xD800 && last <= 0xDBFF && next >= 0xDC00 && next <= 0xDFFF) end--
  return withoutNul.slice(0, end)
}

/**
 * Display title of one session row: blank new-session label, stored title, or untitled label.
 * @param summary - Session catalog row.
 * @param t - workspace namespace translator.
 * @returns the localized row title.
 */
export function sessionRowTitle(summary: SessionSummary, t: WorkspaceBrowserProps['t']): string {
  if (summary.blank) return t('session.new')
  const title = summary.title?.trim()
  return title === undefined || title === '' ? t('session.untitled') : title
}

/**
 * Localized compact relative time for a Session row or active tab.
 * @param updatedAt - Session update timestamp in milliseconds.
 * @param now - current timestamp in milliseconds.
 * @param t - workspace namespace translator.
 * @returns localized relative time.
 */
export function sessionTimeLabel(updatedAt: number, now: number, t: WorkspaceBrowserProps['t']): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n })
}

/**
 * Hover-card variant: distances wrap in the ago template; the now bucket stays bare.
 * @param updatedAt - Session update timestamp in milliseconds.
 * @param now - current timestamp in milliseconds.
 * @param t - workspace namespace translator.
 * @returns localized hover-card relative time.
 */
export function sessionHoverTimeLabel(updatedAt: number, now: number, t: WorkspaceBrowserProps['t']): string {
  const { unit, n } = relativeTime(updatedAt, now)
  return unit === 'now' ? t('time.now') : t('time.ago', { t: t(`time.${unit}`, { n }) })
}

/**
 * Sort panel sessions: active first; within active and idle, pinned first;
 * then descending `updatedAt`, with session id as the deterministic tie-break.
 * @param summaries - candidate sessions.
 * @param statuses - current Session UI status by id.
 * @param pinned - registry-global pin set.
 * @returns a new sorted array.
 */
export function sortPanelSessions(
  summaries: readonly SessionSummary[],
  statuses: SessionStatusSnapshot,
  pinned: ReadonlySet<SessionId>,
): SessionSummary[] {
  return [...summaries].sort((left, right) => {
    const leftStatus = statuses.get(left.id)
    const rightStatus = statuses.get(right.id)
    const active = Number(isActiveSession(right, rightStatus)) - Number(isActiveSession(left, leftStatus))
    if (active !== 0) return active
    const pin = Number(pinned.has(right.id)) - Number(pinned.has(left.id))
    if (pin !== 0) return pin
    if (right.updatedAt !== left.updatedAt) return right.updatedAt - left.updatedAt
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  })
}

function visibleSummaries(
  ids: readonly SessionId[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): SessionSummary[] {
  return ids.flatMap((id) => {
    const summary = list.byId[id]
    return summary !== undefined && isVisibleSession(summary, archived) ? [summary] : []
  })
}

function archivedSummaries(
  ids: readonly SessionId[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): SessionSummary[] {
  return ids.flatMap((id) => {
    const summary = list.byId[id]
    return summary !== undefined && archived.has(id) && !isHiddenOrigin(summary.origin) ? [summary] : []
  })
}

/**
 * Visible non-archived sessions of one Workspace in membership order.
 * @param workspace - owning Workspace.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @returns the member sessions present in the catalog.
 */
export function workspaceSessionSummaries(
  workspace: WorkspaceView,
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): SessionSummary[] {
  return visibleSummaries(workspace.sessionIds, list, archived)
}

/**
 * Archived visible sessions of one Workspace in membership order.
 * @param workspace - owning Workspace.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @returns the archived member sessions present in the catalog.
 */
export function workspaceArchivedSessionSummaries(
  workspace: WorkspaceView,
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): SessionSummary[] {
  return archivedSummaries(workspace.sessionIds, list, archived)
}

/**
 * Visible non-archived sessions outside every Workspace, computed from the
 * visible catalog in host list order.
 * @param workspaces - registered Workspaces.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @returns the orphan sessions.
 */
export function orphanSessionSummaries(
  workspaces: readonly WorkspaceView[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): SessionSummary[] {
  const accounted = new Set<SessionId>(workspaces.flatMap(workspace => workspace.sessionIds))
  return visibleSummaries(list.ids.filter(id => !accounted.has(id)), list, archived)
}

/**
 * Archived visible sessions outside every Workspace, computed from the visible
 * catalog in host list order.
 * @param workspaces - registered Workspaces.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @returns the archived orphan sessions.
 */
export function orphanArchivedSessionSummaries(
  workspaces: readonly WorkspaceView[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): SessionSummary[] {
  const accounted = new Set<SessionId>(workspaces.flatMap(workspace => workspace.sessionIds))
  return archivedSummaries(list.ids.filter(id => !accounted.has(id)), list, archived)
}

/**
 * The ordered spaces of the layout: real groups, then ungrouped.
 * @param layout - durable group layout.
 * @param workspaces - registered Workspaces.
 * @returns Workspaces in group order and group id per Workspace.
 */
export function orderedWorkspaceSpaces(
  layout: WorkspaceGroupsLayout,
  workspaces: readonly WorkspaceView[],
): {
  readonly groups: readonly { readonly groupId: string; readonly workspaceIds: readonly WorkspaceId[] }[]
  readonly ungroupedWorkspaceIds: readonly WorkspaceId[]
} {
  const known = new Set(workspaces.map(workspace => workspace.workspaceId))
  return {
    groups: layout.groups.map(group => ({
      groupId: String(group.groupId),
      workspaceIds: group.workspaceIds.filter(id => known.has(id)),
    })),
    ungroupedWorkspaceIds: layout.ungroupedWorkspaceIds.filter(id => known.has(id)),
  }
}

/**
 * Client-generated temporary name for a new group, avoiding current titles.
 * @param groups - current groups whose titles are taken.
 * @param t - workspace namespace translator.
 * @returns the first unused temporary group name.
 */
export function nextGroupTitle(groups: readonly { readonly title: string }[], t: WorkspaceBrowserProps['t']): string {
  const used = new Set(groups.map(group => group.title))
  const base = t('group.new')
  if (!used.has(base)) return base
  let n = 2
  while (used.has(t('group.newNumbered', { n }))) n += 1
  return t('group.newNumbered', { n })
}

/**
 * Filter names for the sidebar name search in layout order: group members,
 * ungrouped, then orphan sessions. Blank, archived, and origin-hidden sessions
 * are excluded.
 * @param query - trimmed lower-case query.
 * @param layout - durable group layout.
 * @param workspaces - registered Workspaces.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @returns matching sessions with their panel space.
 */
export function localTitleMatches(
  query: string,
  layout: WorkspaceGroupsLayout,
  workspaces: readonly WorkspaceView[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
): { readonly spaceId: SessionPanelSpaceId; readonly session: SessionSummary }[] {
  if (query === '') return []
  const results: { readonly spaceId: SessionPanelSpaceId; readonly session: SessionSummary }[] = []
  const addSpace = (spaceId: SessionPanelSpaceId, sessions: readonly SessionId[]): void => {
    for (const summary of visibleSummaries(sessions, list, archived)) {
      if (summary.blank) continue
      if ((summary.title ?? '').toLowerCase().includes(query)) results.push({ spaceId, session: summary })
    }
  }
  const ordered = orderedWorkspaceSpaces(layout, workspaces)
  for (const group of ordered.groups) {
    for (const workspaceId of group.workspaceIds) addSpace(workspaceId, workspaceSessionIds(workspaces, workspaceId))
  }
  for (const workspaceId of ordered.ungroupedWorkspaceIds) {
    addSpace(workspaceId, workspaceSessionIds(workspaces, workspaceId))
  }
  for (const summary of orphanSessionSummaries(workspaces, list, archived)) {
    if (summary.blank) continue
    if ((summary.title ?? '').toLowerCase().includes(query)) results.push({ spaceId: LOOSE_SPACE_KEY, session: summary })
  }
  return results
}

function workspaceSessionIds(workspaces: readonly WorkspaceView[], workspaceId: WorkspaceId): readonly SessionId[] {
  return workspaces.find(workspace => workspace.workspaceId === workspaceId)?.sessionIds ?? []
}

/**
 * Merge local title matches in layout order with the Host content-search page.
 * Local rows lead, content-only rows keep Host order, a duplicated row takes
 * the Host snippet, and blank, archived, and origin-hidden rows never appear.
 * @param query - trimmed lower-case query for local title matching.
 * @param layout - durable group layout.
 * @param workspaces - registered Workspaces.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @param content - current Host content result page.
 * @param limit - maximum merged row count.
 * @returns bounded deduplicated rows and whether more matches exist.
 */
export function mergeSearchResults(
  query: string,
  layout: WorkspaceGroupsLayout,
  workspaces: readonly WorkspaceView[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
  content: { readonly items: readonly SessionSearchResultItem[]; readonly hasMore: boolean },
  limit: number,
): SessionSearchResults {
  if (query === '') return { items: [], hasMore: false }
  const spaceBySession = new Map<SessionId, SessionPanelSpaceId>()
  const ordered = orderedWorkspaceSpaces(layout, workspaces)
  const register = (workspaceId: WorkspaceId): void => {
    const workspace = workspaces.find(candidate => candidate.workspaceId === workspaceId)
    if (workspace === undefined) return
    for (const sessionId of workspace.sessionIds) {
      if (!spaceBySession.has(sessionId)) spaceBySession.set(sessionId, workspaceId)
    }
  }
  for (const group of ordered.groups) for (const workspaceId of group.workspaceIds) register(workspaceId)
  for (const workspaceId of ordered.ungroupedWorkspaceIds) register(workspaceId)
  for (const workspace of workspaces) register(workspace.workspaceId)

  const seen = new Set<SessionId>()
  const bySession = new Map<SessionId, { spaceId: SessionPanelSpaceId; session: SessionSummary; snippet?: string }>()
  const items: SessionSearchHit[] = []
  let total = 0
  const include = (spaceId: SessionPanelSpaceId, session: SessionSummary, snippet: string | undefined): void => {
    if (seen.has(session.id)) return
    seen.add(session.id)
    total += 1
    if (items.length >= limit) return
    const hit: { spaceId: SessionPanelSpaceId; session: SessionSummary; snippet?: string } = {
      spaceId, session, ...snippet === undefined ? {} : { snippet },
    }
    bySession.set(session.id, hit)
    items.push(hit)
  }
  for (const match of localTitleMatches(query, layout, workspaces, list, archived)) {
    include(match.spaceId, match.session, undefined)
  }
  const snippetBySession = new Map<SessionId, string>()
  for (const item of content.items) {
    if (!snippetBySession.has(item.sessionId)) snippetBySession.set(item.sessionId, item.snippet)
    if (seen.has(item.sessionId)) {
      const hit = bySession.get(item.sessionId)
      if (hit !== undefined && hit.snippet === undefined) hit.snippet = item.snippet
      continue
    }
    const summary = list.byId[item.sessionId]
    if (summary === undefined || !isVisibleSession(summary, archived) || summary.blank) continue
    include(spaceBySession.get(item.sessionId) ?? LOOSE_SPACE_KEY, summary, snippetBySession.get(item.sessionId))
  }
  return { items, hasMore: content.hasMore || total > items.length }
}

/**
 * Color reserved for a panel space: the real group's color, or the synthetic
 * "No group" color for ungrouped Workspaces.
 * @param layout - durable group layout.
 * @param workspaceId - real Workspace id.
 * @returns the color of the group that owns the Workspace.
 */
export function workspaceGroupColor(layout: WorkspaceGroupsLayout, workspaceId: WorkspaceId): string {
  return layout.groups.find(group => group.workspaceIds.includes(workspaceId))?.color ?? UNGROUPED_GROUP_COLOR
}

/**
 * Color of one active tab: its group color, or the reserved synthetic color
 * for the "Ungrouped" sessions group.
 * @param layout - durable group layout.
 * @param spaceId - panel space owning the Session.
 * @returns the tab border color.
 */
export function activeTabColor(layout: WorkspaceGroupsLayout, spaceId: SessionPanelSpaceId): string {
  return spaceId === LOOSE_SPACE_KEY ? LOOSE_GROUP_COLOR : workspaceGroupColor(layout, spaceId)
}

/**
 * Active visible tabs in display order: pending interaction or running, with
 * archived and origin-hidden rows excluded. Descending `updatedAt` leads; the
 * layout order (groups, ungrouped, then ungrouped sessions, with membership
 * order last) resolves equal timestamps.
 * @param layout - durable group layout.
 * @param workspaces - registered Workspaces.
 * @param list - Session catalog snapshot.
 * @param archived - registry-global archive set.
 * @param statuses - current Session UI status by id.
 * @returns active entries sorted for the tab strip.
 */
export function activeTabEntries(
  layout: WorkspaceGroupsLayout,
  workspaces: readonly WorkspaceView[],
  list: SessionListState,
  archived: ReadonlySet<SessionId>,
  statuses: SessionStatusSnapshot,
): ActiveTabEntry[] {
  const workspaceById = new Map(workspaces.map(workspace => [workspace.workspaceId, workspace]))
  const ordered = orderedWorkspaceSpaces(layout, workspaces)
  const workspaceIds: WorkspaceId[] = []
  const listed = new Set<WorkspaceId>()
  for (const group of ordered.groups) {
    for (const workspaceId of group.workspaceIds) {
      if (listed.has(workspaceId)) continue
      listed.add(workspaceId)
      workspaceIds.push(workspaceId)
    }
  }
  for (const workspaceId of ordered.ungroupedWorkspaceIds) {
    if (listed.has(workspaceId)) continue
    listed.add(workspaceId)
    workspaceIds.push(workspaceId)
  }
  for (const workspace of workspaces) {
    if (listed.has(workspace.workspaceId)) continue
    listed.add(workspace.workspaceId)
    workspaceIds.push(workspace.workspaceId)
  }
  const entries: (ActiveTabEntry & { readonly order: number })[] = []
  const seen = new Set<SessionId>()
  const include = (spaceId: SessionPanelSpaceId, summary: SessionSummary): void => {
    if (seen.has(summary.id)) return
    seen.add(summary.id)
    if (!isVisibleSession(summary, archived)) return
    if (!isActiveSession(summary, statuses.get(summary.id))) return
    entries.push({ spaceId, session: summary, order: entries.length })
  }
  for (const workspaceId of workspaceIds) {
    const workspace = workspaceById.get(workspaceId)
    if (workspace === undefined) continue
    for (const sessionId of workspace.sessionIds) {
      const summary = list.byId[sessionId]
      if (summary !== undefined) include(workspaceId, summary)
    }
  }
  const accounted = new Set<SessionId>(workspaces.flatMap(workspace => workspace.sessionIds))
  for (const summary of orphanSessionSummaries(workspaces, list, archived)) {
    if (accounted.has(summary.id) || seen.has(summary.id)) continue
    include(LOOSE_SPACE_KEY, summary)
  }
  entries.sort((left, right) => right.session.updatedAt - left.session.updatedAt || left.order - right.order)
  return entries.map(({ spaceId, session }) => ({ spaceId, session }))
}
