/** Observable list and creation state behind the Missions page. */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { MissionCreateRequest, MissionSummary } from '@deepseek-ai/dsh-mission/types'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A create call carried no title or no task text. */
    'mission/input-invalid': { readonly field: 'title' | 'task' }
  }
}

/** Query, submission, and failure state exposed to the Missions page. */
export interface MissionSnapshot {
  /** `idle` before the first read; `failed` when the latest read failed. */
  readonly status: 'idle' | 'loading' | 'ready' | 'failed'
  /** Rows of the latest successful read, plus created rows no later read has replaced. */
  readonly missions: MissionSummary[]
  /** Whether a create call is in flight. */
  readonly submitting: boolean
  /** Which operation last failed, or absent after the latest success. */
  readonly failure?: 'load' | 'create'
}

/** How one create call settled for the page. */
export type MissionCreateOutcome = { readonly ok: true } | { readonly ok: false; readonly reason: 'invalid' | 'host' }

/** Remote operations scoped by the registering entry. */
export interface MissionSourceDependencies {
  /** Read every stored Mission, newest first. */
  readonly list: () => Promise<RemoteResult<MissionSummary[]>>
  /** Store one Mission in the design phase. */
  readonly create: (request: MissionCreateRequest) => Promise<RemoteResult<MissionSummary>>
}

/** Observable source plus the callbacks the page invokes. */
export interface MissionSource {
  /** Hook compartment the slot renderer binds as `useMissions`. */
  readonly hooks: { readonly missions: HostObservable<MissionSnapshot> }
  /**
   * Read the list again, superseding any read already in flight.
   * @returns Resolution after the read settled; failures remain in the snapshot.
   */
  readonly refresh: () => Promise<void>
  /**
   * Create one Mission and retain it without a list read.
   * @param request - title and task text the operator supplied.
   * @returns Whether the Host stored the Mission, or why it did not.
   */
  readonly create: (request: MissionCreateRequest) => Promise<MissionCreateOutcome>
  /**
   * Drop the last failure so a reopened form starts without stale error copy.
   * @returns Nothing; later failures publish again.
   */
  readonly clearFailure: () => void
}

/** What one read reports; `undefined` when the Remote call rejected. */
type ReadResult = RemoteResult<MissionSummary[]> | undefined

/**
 * Create the Missions source. The first subscriber starts the initial read;
 * reads sent before a newer read or a successful creation never publish.
 * @param deps - Remote operations the source addresses.
 * @returns observable state and the callbacks the page invokes.
 */
export function createMissionSource(deps: MissionSourceDependencies): MissionSource {
  let snapshot: MissionSnapshot = { status: 'idle', missions: [], submitting: false }
  const listeners = new Set<() => void>()
  let epoch = 0
  const publish = (next: MissionSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  const read = async (current: number): Promise<void> => {
    let result: ReadResult
    try {
      result = await deps.list()
    } catch (_error: unknown) {
      // A rejected read leaves the outcome unknown, so the page offers the same retry as a Remote failure.
      if (current === epoch) publish({ status: 'failed', missions: snapshot.missions, submitting: snapshot.submitting, failure: 'load' })
      return
    }
    if (current !== epoch) return
    publish(result.ok
      ? { status: 'ready', missions: result.value, submitting: snapshot.submitting }
      : { status: 'failed', missions: snapshot.missions, submitting: snapshot.submitting, failure: 'load' })
  }
  const refresh = (): Promise<void> => {
    const current = ++epoch
    publish({ status: 'loading', missions: snapshot.missions, submitting: snapshot.submitting })
    return read(current)
  }
  const create = async (request: MissionCreateRequest): Promise<MissionCreateOutcome> => {
    publish({ status: snapshot.status, missions: snapshot.missions, submitting: true })
    let result: RemoteResult<MissionSummary> | undefined
    try {
      result = await deps.create(request)
    } catch (_error: unknown) {
      // A rejected call does not establish whether the Mission was stored.
      result = undefined
    }
    if (result === undefined) {
      publish({ status: snapshot.status, missions: snapshot.missions, submitting: false, failure: 'create' })
      return { ok: false, reason: 'host' }
    }
    if (!result.ok) {
      publish({ status: snapshot.status, missions: snapshot.missions, submitting: false, failure: 'create' })
      return { ok: false, reason: result.error.code === 'mission/input-invalid' ? 'invalid' : 'host' }
    }
    // A read requested before this creation cannot report a list without it.
    epoch++
    publish({ status: 'ready', missions: [...snapshot.missions, result.value], submitting: false })
    return { ok: true }
  }
  const clearFailure = (): void => {
    if (snapshot.failure === undefined) return
    publish({ status: snapshot.status, missions: snapshot.missions, submitting: snapshot.submitting })
  }
  return {
    hooks: {
      missions: {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          if (listeners.size === 1) void refresh()
          return () => { listeners.delete(listener) }
        },
      },
    },
    refresh,
    create,
    clearFailure,
  }
}
