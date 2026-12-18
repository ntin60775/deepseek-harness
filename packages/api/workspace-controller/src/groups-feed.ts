/** Reconnect-safe Workspace group layout baseline and full-layout producer. */

import type { Context } from '@deepseek-ai/cordis'
import { Deque } from '@deepseek-ai/dsh-deque'
import type { DomainChanged } from '@deepseek-ai/dsh-storage-domain'
import {
  cloneWorkspaceGroupsLayout,
  sameWorkspaceGroupsLayout,
  workspaceDomainState,
  type WorkspaceDomainState,
  type WorkspaceGroupsLayout,
} from '@deepseek-ai/dsh-workspace'
import type { WorkspaceGroupsFollowFrame } from './types.ts'

/** The layouts the feed produces: baseline is only emitted at generation start. */
type WorkspaceGroupsFeedFrame = WorkspaceGroupsFollowFrame

/** Read the durable layout carried by one workspace domain state. */
function layoutOfState(state: WorkspaceDomainState): WorkspaceGroupsLayout {
  const stored = state.groups !== undefined || state.ungroupedWorkspaceIds !== undefined
    ? {
      groups: state.groups ?? [],
      ungroupedWorkspaceIds: state.ungroupedWorkspaceIds ?? [],
    }
    : { groups: [], ungroupedWorkspaceIds: state.workspaceIds }
  return {
    groups: stored.groups.map(group => ({ ...group, workspaceIds: [...group.workspaceIds] })),
    ungroupedWorkspaceIds: [...stored.ungroupedWorkspaceIds],
  }
}

/** Owns Workspace group layout observation and all active follow generations. */
export class WorkspaceGroupsFeed {
  private readonly followers = new Set<WorkspaceGroupsFollower>()
  private current: WorkspaceGroupsLayout

  /** @param ctx - Host context containing the authoritative Workspace registry. */
  constructor(private readonly ctx: Context) {
    this.current = cloneWorkspaceGroupsLayout(ctx.workspaceRegistry.layout())
    ctx.on('domain/changed', (change: DomainChanged) => { this.changed(change) })
    ctx.effect(() => () => {
      for (const follower of this.followers) follower.close()
      this.followers.clear()
    }, 'workspace-controller.groups-feed')
  }

  /**
   * Read the complete current layout synchronously.
   * @returns a detached layout snapshot.
   */
  baseline(): WorkspaceGroupsLayout {
    return cloneWorkspaceGroupsLayout(this.current)
  }

  /**
   * Open one generation beginning with a complete baseline.
   * @param signal - generation cancellation.
   * @returns baseline followed by one full layout per state change.
   */
  async *follow(signal: AbortSignal): AsyncIterable<WorkspaceGroupsFeedFrame> {
    signal.throwIfAborted()
    const follower = new WorkspaceGroupsFollower()
    this.followers.add(follower)
    try {
      yield { type: 'baseline', value: this.baseline() }
      yield* follower.read(signal)
    } finally {
      this.followers.delete(follower)
      follower.close()
    }
  }

  private changed(change: DomainChanged): void {
    if (change.domain !== 'workspace' || change.table !== '' || change.operation !== 'put') return
    const next = layoutOfState(workspaceDomainState.parse(change.value))
    if (sameWorkspaceGroupsLayout(this.current, next)) return
    this.current = cloneWorkspaceGroupsLayout(next)
    this.publish({ type: 'layout', value: cloneWorkspaceGroupsLayout(next) })
  }

  private publish(frame: Extract<WorkspaceGroupsFeedFrame, { readonly type: 'layout' }>): void {
    for (const follower of this.followers) follower.push(frame)
  }
}

class WorkspaceGroupsFollower {
  private readonly frames = new Deque<WorkspaceGroupsFeedFrame>()
  private waiting: (() => void) | undefined
  private closed = false

  push(frame: WorkspaceGroupsFollowFrame): void {
    /* v8 ignore next -- closed followers are removed before later publication can reach them. */
    if (this.closed) return
    this.frames.pushBack(frame)
    this.waiting?.()
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.waiting?.()
  }

  async *read(signal: AbortSignal): AsyncIterable<WorkspaceGroupsFollowFrame> {
    while (!this.closed && !signal.aborted) {
      const frame = this.frames.popFront()
      if (frame !== undefined) {
        yield frame
        continue
      }
      await this.wait(signal)
    }
  }

  private wait(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const finish = (): void => {
        signal.removeEventListener('abort', finish)
        /* v8 ignore next -- one read owns the sole installed wait callback. */
        if (this.waiting === finish) this.waiting = undefined
        resolve()
      }
      this.waiting = finish
      signal.addEventListener('abort', finish, { once: true })
      /* v8 ignore next -- native signals and the private queue cannot change during this synchronous setup. */
      if (signal.aborted || this.closed || this.frames.size > 0) finish()
    })
  }
}
