/** Host Workspace group Remote owner: full-layout follow and owner-only mutations. */

import type { Context } from '@deepseek-ai/cordis'
import { principalOf, Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import {
  GROUP_TITLE_MAX_LENGTH,
  WorkspaceGroupInvalidTitleError,
  WorkspaceGroupMoveInvalidError,
  WorkspaceGroupNameConflictError,
  WorkspaceGroupNotFoundError,
  WorkspaceGroupReorderInvalidError,
  type WorkspaceGroupRecord,
  type WorkspaceGroupsLayout,
} from '@deepseek-ai/dsh-workspace'
import { errorMessage } from '@deepseek-ai/dsh-error'
import { WorkspaceGroupsFeed } from './groups-feed.ts'
import type {
  WorkspaceGroupView,
  WorkspaceGroupsCreateRequest,
  WorkspaceGroupsCreateValue,
  WorkspaceGroupsDeleteRequest,
  WorkspaceGroupsDeleteValue,
  WorkspaceGroupsFollowFrame,
  WorkspaceGroupsLayout as Layout,
  WorkspaceGroupsMoveGroupRequest,
  WorkspaceGroupsMoveGroupValue,
  WorkspaceGroupsMoveWorkspaceRequest,
  WorkspaceGroupsMoveWorkspaceValue,
  WorkspaceGroupsRenameRequest,
  WorkspaceGroupsRenameValue,
} from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host Workspace group layout Remote namespace owner. */
    workspaceGroupsController: WorkspaceGroupsController
  }
}

/**
 * Project one durable group record into its Remote value.
 * @param group - authoritative registry group record.
 * @returns detached group projection for Remote consumers.
 */
export function workspaceGroupView(group: WorkspaceGroupRecord): WorkspaceGroupView {
  return {
    groupId: group.groupId,
    title: group.title,
    color: group.color,
    workspaceIds: [...group.workspaceIds],
  }
}

function layoutView(layout: WorkspaceGroupsLayout): Layout {
  return {
    groups: layout.groups.map(workspaceGroupView),
    ungroupedWorkspaceIds: [...layout.ungroupedWorkspaceIds],
  }
}

/**
 * Classify a registry group failure onto the `workspace-group/*` wire codes.
 * Unexpected failures stay as they are and cross the gateway as internal.
 * @param error - failure raised by the registry.
 * @returns the failure to throw across the Remote boundary.
 */
function groupFailure(error: unknown): unknown {
  if (error instanceof WorkspaceGroupNotFoundError) {
    return new RemoteError(
      'workspace-group/not-found',
      error.message,
      { groupId: error.groupId },
      { cause: error },
    )
  }
  if (error instanceof WorkspaceGroupInvalidTitleError) {
    return new RemoteError(
      'workspace-group/invalid-title',
      error.message,
      { title: error.title, maxLength: GROUP_TITLE_MAX_LENGTH },
      { cause: error },
    )
  }
  if (error instanceof WorkspaceGroupNameConflictError) {
    return new RemoteError(
      'workspace-group/name-conflict',
      error.message,
      { title: error.title },
      { cause: error },
    )
  }
  if (error instanceof WorkspaceGroupMoveInvalidError) {
    return new RemoteError(
      'workspace-group/move-invalid',
      error.message,
      {
        workspaceId: error.workspaceId,
        groupId: error.groupId,
        ...(error.beforeWorkspaceId === undefined ? {} : { beforeWorkspaceId: error.beforeWorkspaceId }),
      },
      { cause: error },
    )
  }
  if (error instanceof WorkspaceGroupReorderInvalidError) {
    return new RemoteError(
      'workspace-group/group-move-invalid',
      error.message,
      {
        groupId: error.groupId,
        ...(error.beforeGroupId === undefined ? {} : { beforeGroupId: error.beforeGroupId }),
      },
      { cause: error },
    )
  }
  return error instanceof Error ? error : new RemoteError('gateway/internal', errorMessage(error), {})
}

/** Host service backing the generated `ctx.remote.workspaceGroups` namespace. */
export class WorkspaceGroupsController extends TypertRemoteService {
  static inject = ['remoteAccess', 'workspaceRegistry']

  private readonly feed: WorkspaceGroupsFeed

  /** @param ctx - Host context containing the Workspace registry and Remote access. */
  constructor(ctx: Context) {
    super(ctx, 'workspaceGroupsController', { namespace: 'workspaceGroups' })
    this.feed = new WorkspaceGroupsFeed(ctx)
  }

  /**
   * Stream a complete layout baseline followed by one full layout on every
   * state change. A non-owner receives only groups and Workspaces its
   * `workspace` resource access admits; groups with no visible Workspace are
   * omitted. Reconnection starts a new generation with a fresh baseline.
   * @param signal - generation cancellation.
   * @returns baseline followed by full layouts.
   */
  @Remote({ mode: 'stream' })
  async *follow(signal: AbortSignal): AsyncIterable<WorkspaceGroupsFollowFrame> {
    const access = this.ctx.remoteAccess
    const invocation = this.ctx.invocation
    const principal = principalOf(invocation)
    const owner = invocation === undefined || principal === undefined || principal.kind === 'owner'
    const visible = (workspaceId: WorkspaceId): boolean => access.allows({ kind: 'workspace', id: workspaceId })
    const copyLayout = (layout: Layout): Layout => ({
      groups: layout.groups.map(group => ({ ...group, workspaceIds: [...group.workspaceIds] })),
      ungroupedWorkspaceIds: [...layout.ungroupedWorkspaceIds],
    })
    const filtered = (layout: Layout): Layout => owner
      ? copyLayout(layout)
      : {
        groups: layout.groups
          .map(group => ({ ...group, workspaceIds: group.workspaceIds.filter(visible) }))
          .filter(group => group.workspaceIds.length > 0),
        ungroupedWorkspaceIds: layout.ungroupedWorkspaceIds.filter(visible),
      }
    for await (const frame of this.feed.follow(signal)) {
      if (frame.type === 'baseline') yield { type: 'baseline', value: filtered(frame.value) }
      else yield { type: 'layout', value: filtered(frame.value) }
    }
  }

  /** Refuse a non-owner caller before any group mutation reaches the registry. */
  private assertOwner(method: string): void {
    if (principalOf(this.ctx.invocation) === undefined) return
    const action = `workspaceGroups/${method}`
    throw new RemoteError(
      'remote-access/denied',
      `remote access: ${action}: access denied (owner-only)`,
      { action, reason: 'owner-only' },
    )
  }

  /**
   * Create an empty group at the end of the group order.
   * @param request - proposed title.
   * @returns the created group and complete resulting layout.
   */
  @Remote('create')
  async create(request: WorkspaceGroupsCreateRequest): Promise<WorkspaceGroupsCreateValue> {
    this.assertOwner('create')
    try {
      const result = await this.ctx.workspaceRegistry.createGroup(request.title)
      return { group: workspaceGroupView(result.group), layout: layoutView(result.layout) }
    } catch (error) {
      throw groupFailure(error)
    }
  }

  /**
   * Rename one group without changing its order, color, or membership.
   * @param request - target group and proposed title.
   * @returns the renamed group and complete resulting layout.
   */
  @Remote('rename')
  async rename(request: WorkspaceGroupsRenameRequest): Promise<WorkspaceGroupsRenameValue> {
    this.assertOwner('rename')
    try {
      const result = await this.ctx.workspaceRegistry.renameGroup(request.groupId, request.title)
      return { group: workspaceGroupView(result.group), layout: layoutView(result.layout) }
    } catch (error) {
      throw groupFailure(error)
    }
  }

  /**
   * Delete one group, appending its Workspaces to the end of ungrouped.
   * @param request - target group.
   * @returns complete resulting layout.
   */
  @Remote('delete')
  async delete(request: WorkspaceGroupsDeleteRequest): Promise<WorkspaceGroupsDeleteValue> {
    this.assertOwner('delete')
    try {
      return { layout: layoutView(await this.ctx.workspaceRegistry.deleteGroup(request.groupId)) }
    } catch (error) {
      throw groupFailure(error)
    }
  }

  /**
   * Move one Workspace between groups or within a group.
   * @param request - moved Workspace, target group or null, optional anchor.
   * @returns complete resulting layout.
   */
  @Remote('moveWorkspace')
  async moveWorkspace(request: WorkspaceGroupsMoveWorkspaceRequest): Promise<WorkspaceGroupsMoveWorkspaceValue> {
    this.assertOwner('moveWorkspace')
    try {
      const layout = await this.ctx.workspaceRegistry.moveWorkspace(
        request.workspaceId,
        request.groupId,
        request.beforeWorkspaceId,
      )
      return { layout: layoutView(layout) }
    } catch (error) {
      throw groupFailure(error)
    }
  }

  /**
   * Reorder one group before an anchor or to the end.
   * @param request - moved group and optional anchor group.
   * @returns complete resulting layout.
   */
  @Remote('moveGroup')
  async moveGroup(request: WorkspaceGroupsMoveGroupRequest): Promise<WorkspaceGroupsMoveGroupValue> {
    this.assertOwner('moveGroup')
    try {
      const layout = await this.ctx.workspaceRegistry.moveGroup(request.groupId, request.beforeGroupId)
      return { layout: layoutView(layout) }
    } catch (error) {
      throw groupFailure(error)
    }
  }
}
