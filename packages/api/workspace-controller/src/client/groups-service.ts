/** React-free Client Workspace group service and command facade. */

import { Service, type Context } from '@deepseek-ai/cordis'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { GroupColor, GroupId, WorkspaceId } from '../types.ts'
import type { ClientWorkspaceGroupsModel, WorkspaceGroupsSnapshot } from './groups-model.ts'

/** Structured group command failure carrying the Host or folded carrier failure. */
export class WorkspaceGroupsCommandError extends
  /* plain-error: pre-existing workspace domain validation error outside session-tabs scope */ Error {
  override readonly name = 'WorkspaceGroupsCommandError'

  /**
   * @param operation - Client verb that failed.
   * @param rpcError - Host business or folded carrier failure.
   */
  constructor(readonly operation: string, readonly rpcError: RemoteFailure) {
    super(`workspace groups ${operation} failed: ${rpcError.code}: ${rpcError.message}`)
  }
}

/** Bare observable source for the Workspace groups snapshot. */
export interface WorkspaceGroupsSource {
  /** Read the identity-stable current snapshot. */
  getSnapshot(): WorkspaceGroupsSnapshot
  /**
   * Subscribe to snapshot changes.
   * @param listener - invalidation callback.
   * @returns unsubscribe function.
   */
  subscribe(listener: () => void): () => void
}

/** One group row as consumers of client commands see it. */
export interface WorkspaceGroupValue {
  readonly groupId: GroupId
  readonly title: string
  readonly color: GroupColor
  readonly workspaceIds: readonly WorkspaceId[]
}

/** Workspace groups Client service face. */
export interface IWorkspaceGroups {
  /** Host-authoritative group layout and follow lifecycle. */
  readonly list: WorkspaceGroupsSource
  /**
   * Create an empty group.
   * @param title - proposed group title.
   * @returns the created group.
   */
  create(title: string): Promise<WorkspaceGroupValue>
  /**
   * Rename one group.
   * @param groupId - target group.
   * @param title - new title.
   * @returns the renamed group.
   */
  rename(groupId: GroupId, title: string): Promise<WorkspaceGroupValue>
  /**
   * Delete one group, moving its Workspaces to the end of ungrouped.
   * @param groupId - target group.
   */
  delete(groupId: GroupId): Promise<void>
  /**
   * Move a Workspace between groups or within a group.
   * @param workspaceId - moved Workspace.
   * @param groupId - target group, or null for ungrouped.
   * @param beforeWorkspaceId - optional anchor in the target list.
   */
  moveWorkspace(workspaceId: WorkspaceId, groupId: GroupId | null, beforeWorkspaceId?: WorkspaceId): Promise<void>
  /**
   * Reorder a group before an anchor or to the end.
   * @param groupId - moved group.
   * @param beforeGroupId - optional anchor group.
   */
  moveGroup(groupId: GroupId, beforeGroupId?: GroupId): Promise<void>
}

/** Owns the bare Workspace groups snapshot and group commands. */
export class WorkspaceGroupsController extends Service implements IWorkspaceGroups {
  readonly list: WorkspaceGroupsSource

  /**
   * @param ctx - Client root Context.
   * @param model - Remote-backed group layout state model.
   */
  constructor(ctx: Context, private readonly model: ClientWorkspaceGroupsModel) {
    super(ctx, 'workspaceGroups')
    this.list = model
  }

  /**
   * Create an empty group.
   * @param title - proposed group title.
   * @returns the created group.
   */
  async create(title: string): Promise<WorkspaceGroupValue> {
    const result = await this.model.create(title)
    if (!result.ok) throw new WorkspaceGroupsCommandError('create', result.error)
    return result.value.group
  }

  /**
   * Rename one group.
   * @param groupId - target group.
   * @param title - new title.
   * @returns the renamed group.
   */
  async rename(groupId: GroupId, title: string): Promise<WorkspaceGroupValue> {
    const result = await this.model.rename(groupId, title)
    if (!result.ok) throw new WorkspaceGroupsCommandError('rename', result.error)
    return result.value.group
  }

  /**
   * Delete one group.
   * @param groupId - target group.
   */
  async delete(groupId: GroupId): Promise<void> {
    const result = await this.model.delete(groupId)
    if (!result.ok) throw new WorkspaceGroupsCommandError('delete', result.error)
  }

  /**
   * Move a Workspace between groups or within a group.
   * @param workspaceId - moved Workspace.
   * @param groupId - target group, or null for ungrouped.
   * @param beforeWorkspaceId - optional anchor in the target list.
   */
  async moveWorkspace(workspaceId: WorkspaceId, groupId: GroupId | null, beforeWorkspaceId?: WorkspaceId): Promise<void> {
    const result = await this.model.moveWorkspace(workspaceId, groupId, beforeWorkspaceId)
    if (!result.ok) throw new WorkspaceGroupsCommandError('moveWorkspace', result.error)
  }

  /**
   * Reorder a group before an anchor or to the end.
   * @param groupId - moved group.
   * @param beforeGroupId - optional anchor group.
   */
  async moveGroup(groupId: GroupId, beforeGroupId?: GroupId): Promise<void> {
    const result = await this.model.moveGroup(groupId, beforeGroupId)
    if (!result.ok) throw new WorkspaceGroupsCommandError('moveGroup', result.error)
  }
}
