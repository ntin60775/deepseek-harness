/** Client-side Workspace group layout model shared by Remote transport and UI projection. */

import { notifySubscribers } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/remote'
import { isRemoteFailure } from '@deepseek-ai/dsh-api-gateway/client'
import type { RemoteFailure, RemoteResult, TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol'
import type {
  GroupId,
  WorkspaceGroupsCreateRequest,
  WorkspaceGroupsCreateValue,
  WorkspaceGroupsDeleteRequest,
  WorkspaceGroupsDeleteValue,
  WorkspaceGroupsLayout,
  WorkspaceGroupsMoveGroupRequest,
  WorkspaceGroupsMoveGroupValue,
  WorkspaceGroupsMoveWorkspaceRequest,
  WorkspaceGroupsMoveWorkspaceValue,
  WorkspaceGroupsRenameRequest,
  WorkspaceGroupsRenameValue,
  WorkspaceId,
} from '../types.ts'

/** Complete generated `ctx.remote.workspaceGroups` namespace. */
export type WorkspaceGroupsRemote = TypertClientRemote['workspaceGroups']

/** Monotone group-layout arrival lifecycle. */
export type WorkspaceGroupsListPhase = 'pending' | 'ready'

/** Immutable Client group layout state. */
export interface WorkspaceGroupsSnapshot {
  readonly layout: WorkspaceGroupsLayout
  readonly state: 'idle' | 'loading' | 'error'
  readonly phase: WorkspaceGroupsListPhase
  readonly error: RemoteFailure | null
}

/** State operations emitted by a decoded group layout follow generation. */
export interface WorkspaceGroupsFollowSink {
  /** Replace all state from the generation baseline. */
  replaceBaseline(layout: WorkspaceGroupsLayout): void
  /** Replace the complete layout from one state-change frame. */
  replaceLayout(layout: WorkspaceGroupsLayout): void
}

const EMPTY_LAYOUT: WorkspaceGroupsLayout = { groups: [], ungroupedWorkspaceIds: [] }

function cloneLayout(layout: WorkspaceGroupsLayout): WorkspaceGroupsLayout {
  return {
    groups: layout.groups.map(group => ({ ...group, workspaceIds: [...group.workspaceIds] })),
    ungroupedWorkspaceIds: [...layout.ungroupedWorkspaceIds],
  }
}

function sameLayout(left: WorkspaceGroupsLayout, right: WorkspaceGroupsLayout): boolean {
  if (left.groups.length !== right.groups.length) return false
  if (left.ungroupedWorkspaceIds.length !== right.ungroupedWorkspaceIds.length
    || left.ungroupedWorkspaceIds.some((id, index) => id !== right.ungroupedWorkspaceIds[index])) return false
  return left.groups.every((group, index) => {
    const other = right.groups[index]
    return other !== undefined && group.groupId === other.groupId && group.title === other.title
      && group.color === other.color
      && group.workspaceIds.length === other.workspaceIds.length
      && group.workspaceIds.every((id, position) => id === other.workspaceIds[position])
  })
}

/**
 * Owns the Client Workspace group layout projection, mutation echoes, and
 * stream/unary race resolution.
 */
export class ClientWorkspaceGroupsModel implements WorkspaceGroupsFollowSink {
  private layout: WorkspaceGroupsLayout = EMPTY_LAYOUT
  private state: WorkspaceGroupsSnapshot['state'] = 'loading'
  private phase: WorkspaceGroupsListPhase = 'pending'
  private error: RemoteFailure | null = null
  /** Increments on every stream layout so an older unary echo cannot overwrite it. */
  private frameGeneration = 0
  /** Latest mutation request; only its unary echo may install a layout. */
  private requestGeneration = 0
  private readonly listeners = new Set<() => void>()
  private snapshotCache: WorkspaceGroupsSnapshot
  private snapshotDirty = false
  private notificationPending = false
  private notificationScheduled = false
  private notificationGeneration = 0

  /** @param remote - generated Workspace groups Remote namespace. */
  constructor(private readonly remote: WorkspaceGroupsRemote) {
    this.snapshotCache = this.buildSnapshot()
  }

  /**
   * Create a group and merge the unary result when no newer state superseded it.
   * @param title - proposed group title.
   * @returns generated Remote result.
   */
  create(title: WorkspaceGroupsCreateRequest['title']): Promise<RemoteResult<WorkspaceGroupsCreateValue>> {
    return this.mutate(remote => remote.create({ title }))
  }

  /**
   * Rename a group and merge the unary result when no newer state superseded it.
   * @param groupId - target group.
   * @param title - proposed group title.
   * @returns generated Remote result.
   */
  rename(
    groupId: GroupId,
    title: WorkspaceGroupsRenameRequest['title'],
  ): Promise<RemoteResult<WorkspaceGroupsRenameValue>> {
    return this.mutate(remote => remote.rename({ groupId, title }))
  }

  /**
   * Delete a group and merge the unary result when no newer state superseded it.
   * @param groupId - target group.
   * @returns generated Remote result.
   */
  delete(groupId: WorkspaceGroupsDeleteRequest['groupId']): Promise<RemoteResult<WorkspaceGroupsDeleteValue>> {
    return this.mutate(remote => remote.delete({ groupId }))
  }

  /**
   * Move a Workspace between groups or within a group.
   * @param workspaceId - moved Workspace.
   * @param groupId - target group, or null for ungrouped.
   * @param beforeWorkspaceId - optional anchor in the target list.
   * @returns generated Remote result.
   */
  moveWorkspace(
    workspaceId: WorkspaceGroupsMoveWorkspaceRequest['workspaceId'],
    groupId: WorkspaceGroupsMoveWorkspaceRequest['groupId'],
    beforeWorkspaceId?: WorkspaceId,
  ): Promise<RemoteResult<WorkspaceGroupsMoveWorkspaceValue>> {
    return this.mutate(remote => remote.moveWorkspace({
      workspaceId,
      groupId,
      ...(beforeWorkspaceId === undefined ? {} : { beforeWorkspaceId }),
    }))
  }

  /**
   * Reorder a group before an anchor or to the end.
   * @param groupId - moved group.
   * @param beforeGroupId - optional anchor group.
   * @returns generated Remote result.
   */
  moveGroup(
    groupId: WorkspaceGroupsMoveGroupRequest['groupId'],
    beforeGroupId?: GroupId,
  ): Promise<RemoteResult<WorkspaceGroupsMoveGroupValue>> {
    return this.mutate(remote => remote.moveGroup({
      groupId,
      ...(beforeGroupId === undefined ? {} : { beforeGroupId }),
    }))
  }

  /**
   * Replace the layout from one complete stream-generation baseline.
   * @param layout - complete Host layout.
   */
  replaceBaseline(layout: WorkspaceGroupsLayout): void {
    this.replaceLayout(layout)
  }

  /**
   * Replace the complete layout from one state-change frame.
   * @param layout - complete Host layout.
   */
  replaceLayout(layout: WorkspaceGroupsLayout): void {
    this.frameGeneration++
    this.installLayout(layout)
    this.state = 'idle'
    this.phase = 'ready'
    this.error = null
    this.invalidate()
  }

  /** Keep the last complete layout visible while a lost carrier reconnects. */
  handleCarrierFailure(): void {
    this.state = 'loading'
    this.error = null
    this.invalidate()
  }

  /**
   * Publish a non-retryable stream or protocol failure without falling back to
   * a derived flat layout.
   * @param error - terminal stream failure.
   */
  handleStreamFailure(error: unknown): void {
    if (!isRemoteFailure(error)) throw error
    this.state = 'error'
    this.error = error
    this.invalidate()
  }

  /**
   * Subscribe to layout state invalidation.
   * @param listener - invalidation callback.
   * @returns unsubscribe function.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Read the cached state, rebuilding it first when necessary.
   * @returns the current stable group layout snapshot.
   */
  getSnapshot(): WorkspaceGroupsSnapshot {
    this.refreshSnapshot()
    return this.snapshotCache
  }

  private async mutate<T extends { readonly layout: WorkspaceGroupsLayout }>(
    request: (remote: WorkspaceGroupsRemote) => Promise<RemoteResult<T>>,
  ): Promise<RemoteResult<T>> {
    const requestGeneration = ++this.requestGeneration
    const frameGeneration = this.frameGeneration
    const result = await request(this.remote)
    if (result.ok && requestGeneration === this.requestGeneration && frameGeneration === this.frameGeneration) {
      this.installLayout(result.value.layout)
    }
    return result
  }

  private installLayout(layout: WorkspaceGroupsLayout): void {
    if (sameLayout(layout, this.layout)) return
    this.layout = cloneLayout(layout)
    this.invalidate()
  }

  private buildSnapshot(): WorkspaceGroupsSnapshot {
    return { layout: this.layout, state: this.state, phase: this.phase, error: this.error }
  }

  private invalidate(): void {
    this.snapshotDirty = true
    this.notificationPending = true
    if (this.notificationScheduled) return
    this.notificationScheduled = true
    const generation = ++this.notificationGeneration
    queueMicrotask(() => {
      if (generation !== this.notificationGeneration) return
      this.notificationScheduled = false
      this.flush()
    })
  }

  private flush(): void {
    if (!this.notificationPending || this.listeners.size === 0) return
    this.notificationPending = false
    this.refreshSnapshot()
    notifySubscribers(this.listeners, '[workspace-controller]')
  }

  private refreshSnapshot(): void {
    if (!this.snapshotDirty) return
    this.snapshotDirty = false
    this.snapshotCache = this.buildSnapshot()
  }
}
