/**
 * Durable Workspace group layout vocabulary and validation. The layout is an
 * additive part of the workspace domain state: ordered groups with fixed colors
 * plus the ordered list of Workspaces outside every group.
 * @module @deepseek-ai/dsh-workspace/src/groups
 */

import { GROUP_TITLE_MAX_LENGTH, SYNTHETIC_GROUP_COLORS } from '@deepseek-ai/dsh-util-workspace-path'
import type { GroupId, WorkspaceId } from './types.ts'

export { GROUP_TITLE_MAX_LENGTH, SYNTHETIC_GROUP_COLORS }

/** The eight colors the host may assign to a new group. */
export const GROUP_COLORS = [
  '#e08b46', '#4fb3a5', '#6b9ff0', '#b07cf0', '#4ea86b', '#e0729a', '#e6c15a', '#52b8d8',
] as const

/** One host-assigned group color. */
export type GroupColor = (typeof GROUP_COLORS)[number]

/**
 * Reserved localized names of the two synthetic groups across every shipped
 * locale. A real group title equal to one of them is rejected as invalid.
 */
export const RESERVED_GROUP_TITLES: readonly string[] = [
  'Без группы', 'Разгруппированные',
  'No group', 'Ungrouped',
  '无分组', '未分组',
  'グループなし', '未グループ',
  'Sin grupo', 'Desagrupados',
  'Sans groupe', 'Non groupé',
  'Ohne Gruppe', 'Nicht gruppiert',
  'Sem grupo',
]

/** One durable group record. */
export interface WorkspaceGroupRecord {
  readonly groupId: GroupId
  readonly title: string
  readonly color: GroupColor
  workspaceIds: WorkspaceId[]
}

/** Complete durable group layout. */
export interface WorkspaceGroupsLayout {
  readonly groups: readonly WorkspaceGroupRecord[]
  readonly ungroupedWorkspaceIds: readonly WorkspaceId[]
}

/** A group operation named an unknown group. */
export class WorkspaceGroupNotFoundError extends
  /* plain-error: pre-existing workspace domain validation error outside session-tabs scope */ Error {
  /** @param groupId - the unknown group id. */
  constructor(readonly groupId: GroupId) {
    super(`workspace group '${groupId}' does not exist`)
    this.name = 'WorkspaceGroupNotFoundError'
  }
}

/** A group title is empty, too long, or reserved for a synthetic group. */
export class WorkspaceGroupInvalidTitleError extends
  /* plain-error: pre-existing workspace domain validation error outside session-tabs scope */ Error {
  /**
   * @param title - the raw title that was rejected.
   * @param maxLength - the title length limit in code points.
   */
  constructor(readonly title: string, readonly maxLength = GROUP_TITLE_MAX_LENGTH) {
    super(`invalid workspace group title: it must contain 1..${String(maxLength)} Unicode code points and not be reserved`)
    this.name = 'WorkspaceGroupInvalidTitleError'
  }
}

/** Another group already uses the requested title. */
export class WorkspaceGroupNameConflictError extends
  /* plain-error: pre-existing workspace domain validation error outside session-tabs scope */ Error {
  /** @param title - the trimmed conflicting title. */
  constructor(readonly title: string) {
    super(`workspace group title '${title}' is already in use`)
    this.name = 'WorkspaceGroupNameConflictError'
  }
}

/** A moveWorkspace request named an unknown Workspace, group, or anchor. */
export class WorkspaceGroupMoveInvalidError extends
  /* plain-error: pre-existing workspace domain validation error outside session-tabs scope */ Error {
  /**
   * @param workspaceId - the moved Workspace id.
   * @param groupId - target group id, or null for ungrouped.
   * @param beforeWorkspaceId - optional anchor id.
   */
  constructor(
    readonly workspaceId: WorkspaceId,
    readonly groupId: GroupId | null,
    readonly beforeWorkspaceId?: WorkspaceId,
  ) {
    super(`cannot move workspace '${workspaceId}' to group '${groupId ?? 'ungrouped'}'`)
    this.name = 'WorkspaceGroupMoveInvalidError'
  }
}

/** A moveGroup request named an unknown group or anchor. */
export class WorkspaceGroupReorderInvalidError extends
  /* plain-error: pre-existing workspace domain validation error outside session-tabs scope */ Error {
  /**
   * @param groupId - the moved group id.
   * @param beforeGroupId - optional anchor group id.
   */
  constructor(readonly groupId: GroupId, readonly beforeGroupId?: GroupId) {
    super(`cannot move group '${groupId}' before '${beforeGroupId ?? 'end'}'`)
    this.name = 'WorkspaceGroupReorderInvalidError'
  }
}

/**
 * Validate and trim a new group title.
 * @param raw - proposed title.
 * @returns the trimmed title.
 * @throws {WorkspaceGroupInvalidTitleError} when blank, longer than 40 code points, or reserved.
 */
export function normalizeGroupTitle(raw: string): string {
  const title = raw.trim()
  const length = Array.from(title).length
  if (length === 0 || length > GROUP_TITLE_MAX_LENGTH || RESERVED_GROUP_TITLES.includes(title)) {
    throw new WorkspaceGroupInvalidTitleError(raw)
  }
  return title
}

/**
 * Clone one layout value so callers cannot mutate durable state.
 * @param layout - layout to clone.
 * @returns a detached copy.
 */
export function cloneWorkspaceGroupsLayout(layout: WorkspaceGroupsLayout): WorkspaceGroupsLayout {
  return {
    groups: layout.groups.map(group => ({ ...group, workspaceIds: [...group.workspaceIds] })),
    ungroupedWorkspaceIds: [...layout.ungroupedWorkspaceIds],
  }
}

/**
 * Whether two layouts carry identical values.
 * @param left - first layout.
 * @param right - second layout.
 * @returns true when group order, titles, colors, members, and ungrouped order match.
 */
export function sameWorkspaceGroupsLayout(left: WorkspaceGroupsLayout, right: WorkspaceGroupsLayout): boolean {
  if (left.groups.length !== right.groups.length) return false
  if (!sameStrings(left.ungroupedWorkspaceIds, right.ungroupedWorkspaceIds)) return false
  return left.groups.every((group, index) => {
    const other = right.groups[index]
    return other !== undefined && group.groupId === other.groupId && group.title === other.title
      && group.color === other.color && sameStrings(group.workspaceIds, other.workspaceIds)
  })
}

/**
 * Derive the layout of a registry without a stored layout: no groups and every
 * registered Workspace in registry order.
 * @param workspaceIds - registry order.
 * @returns the derived layout.
 */
export function deriveWorkspaceGroupsLayout(workspaceIds: readonly WorkspaceId[]): WorkspaceGroupsLayout {
  return { groups: [], ungroupedWorkspaceIds: [...workspaceIds] }
}

/**
 * Reconcile a stored layout against the current registry order: unknown and
 * duplicate ids disappear, registered Workspaces missing from the layout are
 * appended to ungrouped in registry order, and existing groups keep their order
 * and empty state.
 * @param stored - stored layout.
 * @param workspaceIds - current registry order.
 * @returns the repaired layout and whether anything changed.
 */
export function reconcileWorkspaceGroupsLayout(
  stored: WorkspaceGroupsLayout,
  workspaceIds: readonly WorkspaceId[],
): { layout: WorkspaceGroupsLayout; changed: boolean } {
  const known = new Set(workspaceIds)
  const seen = new Set<WorkspaceId>()
  let changed = false
  const take = (id: WorkspaceId): boolean => {
    if (!known.has(id) || seen.has(id)) {
      changed = true
      return false
    }
    seen.add(id)
    return true
  }
  const groups = stored.groups.map((group) => {
    const workspaceIdsInGroup = group.workspaceIds.filter(take)
    if (workspaceIdsInGroup.length !== group.workspaceIds.length) changed = true
    return { ...group, workspaceIds: workspaceIdsInGroup }
  })
  const ungrouped = stored.ungroupedWorkspaceIds.filter(take)
  if (ungrouped.length !== stored.ungroupedWorkspaceIds.length) changed = true
  for (const id of workspaceIds) {
    if (seen.has(id)) continue
    seen.add(id)
    ungrouped.push(id)
    changed = true
  }
  // A stored layout with duplicate ids also leaves an earlier occurrence in an
  // earlier list; `take` keeps the first occurrence and drops later ones.
  return { layout: { groups, ungroupedWorkspaceIds: ungrouped }, changed }
}

/**
 * Remove one Workspace from whichever layout list contains it.
 * @param layout - source layout.
 * @param workspaceId - Workspace registration being removed.
 * @returns the layout without that Workspace.
 */
export function removeWorkspaceFromGroupsLayout(
  layout: WorkspaceGroupsLayout,
  workspaceId: WorkspaceId,
): WorkspaceGroupsLayout {
  return {
    groups: layout.groups.map(group => ({
      ...group,
      workspaceIds: group.workspaceIds.filter(id => id !== workspaceId),
    })),
    ungroupedWorkspaceIds: layout.ungroupedWorkspaceIds.filter(id => id !== workspaceId),
  }
}

/**
 * Append one new Workspace to the end of the ungrouped list.
 * @param layout - source layout.
 * @param workspaceId - newly registered Workspace.
 * @returns the layout with the Workspace appended.
 */
export function appendUngroupedWorkspace(
  layout: WorkspaceGroupsLayout,
  workspaceId: WorkspaceId,
): WorkspaceGroupsLayout {
  return {
    groups: layout.groups,
    ungroupedWorkspaceIds: [...layout.ungroupedWorkspaceIds, workspaceId],
  }
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}
