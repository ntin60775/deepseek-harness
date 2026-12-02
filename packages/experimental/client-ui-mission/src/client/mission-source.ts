/** Observable list, detail card, and design-gate state behind the Missions page. */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  MissionCreateRequest, MissionDetail, MissionId, MissionSummary,
} from '@deepseek-ai/dsh-mission/types'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A create call carried no title or no task text. */
    'mission/input-invalid': { readonly field: 'title' | 'task' }
    /** The design gate refused the requested transition. */
    'mission/gate-invalid': { readonly reason: 'no-verdict' | 'not-applicable' | 'wrong-phase' }
  }
}

/** Detail card state of the Mission the operator selected. */
export type MissionDetailState =
  | {
    /** No row has been selected yet. */
    readonly status: 'idle'
  }
  | {
    /** The selected Mission's detail is being read. */
    readonly status: 'loading'
    /** Mission whose detail is being read. */
    readonly selected: MissionId
  }
  | {
    /** The selected Mission's detail card is ready. */
    readonly status: 'ready'
    /** Mission the card describes. */
    readonly selected: MissionId
    /** Detail the latest read or confirmed design gate returned. */
    readonly value: MissionDetail
  }
  | {
    /** The latest detail read failed. */
    readonly status: 'failed'
    /** Mission whose detail could not be read. */
    readonly selected: MissionId
  }

/** Query, submission, detail, and failure state exposed to the Missions page. */
export interface MissionSnapshot {
  /** `idle` before the first read; `failed` when the latest read failed. */
  readonly status: 'idle' | 'loading' | 'ready' | 'failed'
  /** Rows of the latest successful read, plus created rows no later read has replaced. */
  readonly missions: MissionSummary[]
  /** Whether a create call is in flight. */
  readonly submitting: boolean
  /** Which list operation last failed, or absent after the latest success. */
  readonly failure?: 'load' | 'create'
  /** Detail card state of the selected Mission. */
  readonly detail: MissionDetailState
  /** Whether a design-gate call is in flight. */
  readonly confirming: boolean
  /** Whether the latest design-gate call failed; a later selection or success clears it. */
  readonly gateFailed: boolean
}

/** How one create call settled for the page. */
export type MissionCreateOutcome = { readonly ok: true } | { readonly ok: false; readonly reason: 'invalid' | 'host' }

/** Remote operations scoped by the registering entry. */
export interface MissionSourceDependencies {
  /** Read every stored Mission, newest first. */
  readonly list: () => Promise<RemoteResult<MissionSummary[]>>
  /** Store one Mission in the design phase. */
  readonly create: (request: MissionCreateRequest) => Promise<RemoteResult<MissionSummary>>
  /** Read one stored Mission with its verdict for the detail card. */
  readonly detail: (id: MissionId) => Promise<RemoteResult<MissionDetail>>
  /** Confirm the design gate, returning the detail card after the transition. */
  readonly confirmDesign: (id: MissionId) => Promise<RemoteResult<MissionDetail>>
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
   * Show one Mission's detail card and read it, superseding any detail read or
   * gate the operator started earlier.
   * @param id - stored identity of the Mission to show.
   * @returns Resolution after the read settled; failures remain in the snapshot.
   */
  readonly select: (id: MissionId) => Promise<void>
  /**
   * Confirm the design gate of one Mission.
   * @param id - stored identity of the Mission whose design the operator approves.
   * @returns Resolution after the gate settled; failures remain in the snapshot.
   */
  readonly confirmDesign: (id: MissionId) => Promise<void>
  /**
   * Drop the last failure so a reopened form starts without stale error copy.
   * @returns Nothing; later failures publish again.
   */
  readonly clearFailure: () => void
}

/** What one list read reports; `undefined` when the Remote call rejected. */
type ReadResult = RemoteResult<MissionSummary[]> | undefined

/** What one detail read or gate reports; `undefined` when the Remote call rejected. */
type DetailResult = RemoteResult<MissionDetail> | undefined

/**
 * Create the Missions source. The first subscriber starts the initial read;
 * reads and gates settle in the order the operator starts them.
 * @param deps - Remote operations the source addresses.
 * @returns observable state and the callbacks the page invokes.
 */
export function createMissionSource(deps: MissionSourceDependencies): MissionSource {
  let snapshot: MissionSnapshot = {
    status: 'idle',
    missions: [],
    submitting: false,
    detail: { status: 'idle' },
    confirming: false,
    gateFailed: false,
  }
  const listeners = new Set<() => void>()
  let epoch = 0
  let detailEpoch = 0
  const publish = (next: MissionSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  /** Publish one list change; the detail card and gate state are untouched. */
  const publishList = (
    status: MissionSnapshot['status'],
    missions: MissionSummary[],
    submitting: boolean,
    failure?: 'load' | 'create',
  ): void => {
    publish(failure === undefined
      ? { status, missions, submitting, detail: snapshot.detail, confirming: snapshot.confirming, gateFailed: snapshot.gateFailed }
      : {
        status, missions, submitting, failure, detail: snapshot.detail, confirming: snapshot.confirming, gateFailed: snapshot.gateFailed,
      })
  }
  const read = async (current: number): Promise<void> => {
    let result: ReadResult
    try {
      result = await deps.list()
    } catch (_error: unknown) {
      // A rejected read leaves the outcome unknown, so the page offers the same retry as a Remote failure.
      if (current === epoch) publishList('failed', snapshot.missions, snapshot.submitting, 'load')
      return
    }
    if (current !== epoch) return
    if (result.ok) publishList('ready', result.value, snapshot.submitting)
    else publishList('failed', snapshot.missions, snapshot.submitting, 'load')
  }
  const refresh = (): Promise<void> => {
    const current = ++epoch
    publishList('loading', snapshot.missions, snapshot.submitting)
    return read(current)
  }
  const create = async (request: MissionCreateRequest): Promise<MissionCreateOutcome> => {
    publishList(snapshot.status, snapshot.missions, true)
    let result: RemoteResult<MissionSummary> | undefined
    try {
      result = await deps.create(request)
    } catch (_error: unknown) {
      // A rejected call does not establish whether the Mission was stored.
      result = undefined
    }
    if (result === undefined) {
      publishList(snapshot.status, snapshot.missions, false, 'create')
      return { ok: false, reason: 'host' }
    }
    if (!result.ok) {
      publishList(snapshot.status, snapshot.missions, false, 'create')
      return { ok: false, reason: result.error.code === 'mission/input-invalid' ? 'invalid' : 'host' }
    }
    // A read requested before this creation cannot report a list without it.
    epoch++
    publishList('ready', [...snapshot.missions, result.value], false)
    return { ok: true }
  }
  const readDetail = async (id: MissionId, current: number): Promise<void> => {
    let result: DetailResult
    try {
      result = await deps.detail(id)
    } catch (_error: unknown) {
      // A rejected read leaves the outcome unknown; the card reports the same load failure.
      result = undefined
    }
    if (current !== detailEpoch) return
    publish({
      ...snapshot,
      detail: result === undefined || !result.ok
        ? { status: 'failed', selected: id }
        : { status: 'ready', selected: id, value: result.value },
    })
  }
  const select = (id: MissionId): Promise<void> => {
    const current = ++detailEpoch
    publish({ ...snapshot, detail: { status: 'loading', selected: id }, confirming: false, gateFailed: false })
    return readDetail(id, current)
  }
  const confirmDesign = async (id: MissionId): Promise<void> => {
    const current = ++detailEpoch
    publish({ ...snapshot, confirming: true, gateFailed: false })
    let result: DetailResult
    try {
      result = await deps.confirmDesign(id)
    } catch (_error: unknown) {
      // A rejected gate leaves the phase unestablished; the card reports the refusal.
      result = undefined
    }
    if (result === undefined || !result.ok) {
      // A gate the operator superseded by another selection reports nothing against that card.
      publish({ ...snapshot, confirming: false, gateFailed: current === detailEpoch })
      return
    }
    const confirmed = result.value
    publish({
      ...snapshot,
      // The phase change is a fact about the Mission, so its row updates even when the card moved on.
      missions: snapshot.missions.map(row => (row.id === confirmed.id ? { ...row, phase: confirmed.phase } : row)),
      confirming: false,
      gateFailed: false,
      detail: current === detailEpoch
        ? { status: 'ready', selected: confirmed.id, value: confirmed }
        : snapshot.detail,
    })
  }
  const clearFailure = (): void => {
    if (snapshot.failure === undefined) return
    publishList(snapshot.status, snapshot.missions, snapshot.submitting)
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
    select,
    confirmDesign,
    clearFailure,
  }
}
