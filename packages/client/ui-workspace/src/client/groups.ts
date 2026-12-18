/** Client derivation for Workspace groups, synthetic groups, and panel rows. */
import type {
  SessionListState, SessionSummary,
} from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  WorkspaceGroupsLayout, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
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
  return list.ids.flatMap((id) => {
    if (accounted.has(id)) return []
    const summary = list.byId[id]
    return summary !== undefined && isVisibleSession(summary, archived) ? [summary] : []
  })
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
  return list.ids.flatMap((id) => {
    if (accounted.has(id)) return []
    const summary = list.byId[id]
    return summary !== undefined && archived.has(id) && !isHiddenOrigin(summary.origin) ? [summary] : []
  })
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
