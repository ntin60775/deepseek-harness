/** Observable list, detail card, design-gate, role-route, slicing, executor, and merge state behind the Missions page. */

import type { ModelCatalog, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  MissionCreateRequest, MissionDetail, MissionExecutorLine, MissionId, MissionPassReviewRequest,
  MissionRouteChangeRequest, MissionSummary, MissionTicketAcceptRequest,
} from '@deepseek-ai/dsh-mission/types'
import type { RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A create call carried no title or no task text. */
    'mission/input-invalid': { readonly field: 'title' | 'task' }
    /** The design gate refused the requested transition. */
    'mission/gate-invalid': { readonly reason: 'no-verdict' | 'wrong-phase' }
    /** No stored Mission carries the requested identity. */
    'mission/not-found': { readonly missionId: string }
    /** The Mission's architect Session cannot be resolved or has none. */
    'mission/architect-unavailable': { readonly missionId: string }
    /** The Mission has no lead Session to take the route. */
    'mission/lead-unavailable': { readonly missionId: string }
    /** The Mission holds no ticket with the requested identity. */
    'mission/ticket-not-found': { readonly missionId: string; readonly ticket: string }
    /** The Mission holds no recorded pass for the named application. */
    'mission/pass-not-found': { readonly missionId: string; readonly application: string }
    /** The pass review cannot be recorded as asked. */
    'mission/review-invalid': { readonly reason: 'remark-required' | 'wrong-phase' }
  }
}

/** Model catalog state the route picker reads. */
export type MissionCatalogState =
  | {
    /** The picker has not asked for the catalog yet. */
    readonly status: 'idle'
  }
  | {
    /** The catalog read is in flight. */
    readonly status: 'loading'
  }
  | {
    /** The catalog the Host returned. */
    readonly status: 'ready'
    /** Routable provider groups and the deployment default. */
    readonly value: ModelCatalog
  }
  | {
    /** The latest catalog read failed. */
    readonly status: 'failed'
  }

/** Why the latest role-route change failed. */
export type MissionRouteFailure =
  | 'architect-unavailable'
  | 'lead-unavailable'
  | 'not-found'
  | 'model-unavailable'
  | 'host'

/** One Mission role whose route the page shows and changes. */
export type MissionRouteRole = 'architect' | 'lead'

/** Why the latest ticket acceptance failed. */
export type MissionTicketFailure = 'ticket-not-found' | 'not-found' | 'host'

/** Why the latest pass review failed. */
export type MissionReviewFailure = 'pass-not-found' | 'invalid' | 'not-found' | 'host'

/** Why the latest Mission deletion failed. */
export type MissionDeleteFailure = 'not-found' | 'host'

/** Save state of one role-route change. */
export interface MissionRouteSave {
  /** Whether a route change for this role is in flight. */
  readonly saving: boolean
  /** Why the latest change for this role failed, or `null` after a later success or selection. */
  readonly failure: MissionRouteFailure | null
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

/** Last-line state of the selected Mission's executors. */
export type MissionExecutorState =
  | {
    /** No executor read ran for the selected Mission. */
    readonly status: 'idle'
  }
  | {
    /** The executors' lines are being read. */
    readonly status: 'loading'
    /** Mission whose executors are being read. */
    readonly mission: MissionId
  }
  | {
    /** The lines the Host returned. */
    readonly status: 'ready'
    /** Mission the lines belong to. */
    readonly mission: MissionId
    /** One entry per executor, in execution order. */
    readonly lines: readonly MissionExecutorLine[]
  }
  | {
    /** The latest read failed; the cards keep their recorded status. */
    readonly status: 'failed'
    /** Mission whose lines could not be read. */
    readonly mission: MissionId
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
  /** Model catalog state of the architect-route picker. */
  readonly catalog: MissionCatalogState
  /** Save state of each role's route change. */
  readonly routes: Record<MissionRouteRole, MissionRouteSave>
  /** Ticket whose acceptance is in flight, or `null` when none is. */
  readonly acceptingTicket: string | null
  /** Why the latest ticket acceptance failed, or `null` after a later success or selection. */
  readonly acceptFailure: MissionTicketFailure | null
  /** Application whose pass review is in flight, or `null` when none is. */
  readonly reviewing: string | null
  /** Why the latest pass review failed, or `null` after a later success or selection. */
  readonly reviewFailure: MissionReviewFailure | null
  /** Last-line state of the selected Mission's executors. */
  readonly executors: MissionExecutorState
  /** Mission whose deletion is in flight, or `null` when none is. */
  readonly deleting: MissionId | null
  /** Why the latest Mission deletion failed, or `null` after a later success or selection. */
  readonly deleteFailure: MissionDeleteFailure | null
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
  /** Read the model catalog the architect-route picker offers. */
  readonly modelCatalog: () => Promise<RemoteResult<ModelCatalog>>
  /** Move the architect Session of one Mission to another route. */
  readonly setArchitectRoute: (request: MissionRouteChangeRequest) => Promise<RemoteResult<MissionDetail>>
  /** Move the lead Session of one Mission to another route. */
  readonly setLeadRoute: (request: MissionRouteChangeRequest) => Promise<RemoteResult<MissionDetail>>
  /** Accept one sliced ticket of a Mission. */
  readonly acceptTicket: (request: MissionTicketAcceptRequest) => Promise<RemoteResult<MissionDetail>>
  /** Record the operator's verdict on one executor pass. */
  readonly reviewPass: (request: MissionPassReviewRequest) => Promise<RemoteResult<MissionDetail>>
  /** Read the bounded last assistant line of every executor Session. */
  readonly executorLines: (id: MissionId) => Promise<RemoteResult<MissionExecutorLine[]>>
  /** Delete one Mission with its executor Sessions and checkouts. */
  readonly deleteMission: (id: MissionId) => Promise<RemoteResult<void>>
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
   * Read the model catalog once for the route pickers.
   * @returns Resolution after the read settled; failures remain in the snapshot.
   */
  readonly loadCatalog: () => Promise<void>
  /**
   * Move the architect Session of one Mission to another route.
   * @param request - Mission identity plus the route the operator picked.
   * @returns Whether the Host stored the route; failures remain in the snapshot.
   */
  readonly setArchitectRoute: (request: MissionRouteChangeRequest) => Promise<boolean>
  /**
   * Move the lead Session of one Mission to another route.
   * @param request - Mission identity plus the route the operator picked.
   * @returns Whether the Host stored the route; failures remain in the snapshot.
   */
  readonly setLeadRoute: (request: MissionRouteChangeRequest) => Promise<boolean>
  /**
   * Accept one sliced ticket of a Mission.
   * @param request - Mission identity plus the ticket the operator accepted.
   * @returns Whether the Host recorded the acceptance; failures remain in the snapshot.
   */
  readonly acceptTicket: (request: MissionTicketAcceptRequest) => Promise<boolean>
  /**
   * Record the operator's verdict on one executor pass.
   * @param request - Mission, application, decision, and the return remark.
   * @returns Whether the Host recorded the review; failures remain in the snapshot.
   */
  readonly reviewPass: (request: MissionPassReviewRequest) => Promise<boolean>
  /**
   * Delete one Mission and drop its row from the list.
   * @param id - stored identity of the Mission to delete.
   * @returns Whether the Host deleted the Mission; failures remain in the snapshot.
   */
  readonly deleteMission: (id: MissionId) => Promise<boolean>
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
 * Map one route-change failure code to the failure the page localizes.
 * @param code - stable code of the failed Remote call.
 * @returns the failure the card reports.
 */
function routeFailureOf(code: RemoteErrorCode): MissionRouteFailure {
  if (code === 'mission/architect-unavailable') return 'architect-unavailable'
  if (code === 'mission/lead-unavailable') return 'lead-unavailable'
  if (code === 'mission/not-found') return 'not-found'
  if (code === 'session/model-unavailable') return 'model-unavailable'
  return 'host'
}

/**
 * Map one ticket-acceptance failure code to the failure the page localizes.
 * @param code - stable code of the failed Remote call.
 * @returns the failure the slicing card reports.
 */
function ticketFailureOf(code: RemoteErrorCode): MissionTicketFailure {
  if (code === 'mission/ticket-not-found') return 'ticket-not-found'
  if (code === 'mission/not-found') return 'not-found'
  return 'host'
}

/**
 * Map one pass-review failure code to the failure the page localizes.
 * @param code - stable code of the failed Remote call.
 * @returns the failure the merge card reports.
 */
function reviewFailureOf(code: RemoteErrorCode): MissionReviewFailure {
  if (code === 'mission/pass-not-found') return 'pass-not-found'
  if (code === 'mission/review-invalid') return 'invalid'
  if (code === 'mission/not-found') return 'not-found'
  return 'host'
}

/**
 * Map one delete failure code to the failure the page localizes.
 * @param code - stable code of the failed Remote call.
 * @returns the failure the delete action reports.
 */
function deleteFailureOf(code: RemoteErrorCode): MissionDeleteFailure {
  return code === 'mission/not-found' ? 'not-found' : 'host'
}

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
    catalog: { status: 'idle' },
    routes: { architect: { saving: false, failure: null }, lead: { saving: false, failure: null } },
    acceptingTicket: null,
    acceptFailure: null,
    reviewing: null,
    reviewFailure: null,
    executors: { status: 'idle' },
    deleting: null,
    deleteFailure: null,
  }
  const listeners = new Set<() => void>()
  let epoch = 0
  let detailEpoch = 0
  // Each role keeps its own epoch: an overlapping save on the other role must
  // not publish a card whose two routes disagree with the Host.
  const routeEpoch: Record<MissionRouteRole, number> = { architect: 0, lead: 0 }
  const publish = (next: MissionSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  /** Channels a list publish leaves untouched. */
  const kept = () => ({
    detail: snapshot.detail,
    confirming: snapshot.confirming,
    gateFailed: snapshot.gateFailed,
    catalog: snapshot.catalog,
    routes: snapshot.routes,
    acceptingTicket: snapshot.acceptingTicket,
    acceptFailure: snapshot.acceptFailure,
    reviewing: snapshot.reviewing,
    reviewFailure: snapshot.reviewFailure,
    executors: snapshot.executors,
    deleting: snapshot.deleting,
    deleteFailure: snapshot.deleteFailure,
  })
  /** Publish one list change; every other channel keeps its current value. */
  const publishList = (
    status: MissionSnapshot['status'],
    missions: MissionSummary[],
    submitting: boolean,
    failure?: 'load' | 'create',
  ): void => {
    publish(failure === undefined
      ? { ...kept(), status, missions, submitting }
      : { ...kept(), status, missions, submitting, failure })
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
  const readLines = async (id: MissionId, current: number): Promise<void> => {
    publish({ ...snapshot, executors: { status: 'loading', mission: id } })
    let result: RemoteResult<MissionExecutorLine[]> | undefined
    try {
      result = await deps.executorLines(id)
    } catch (_error: unknown) {
      // A rejected read leaves the lines unknown; the cards keep their recorded status.
      result = undefined
    }
    if (current !== detailEpoch) return
    publish({
      ...snapshot,
      executors: result === undefined || !result.ok
        ? { status: 'failed', mission: id }
        : { status: 'ready', mission: id, lines: result.value },
    })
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
    // A Mission without executors has no line to read, and the channel stays idle.
    if (result !== undefined && result.ok && result.value.executors.length > 0) await readLines(id, current)
  }
  const select = (id: MissionId): Promise<void> => {
    const current = ++detailEpoch
    publish({
      ...snapshot,
      detail: { status: 'loading', selected: id },
      confirming: false,
      gateFailed: false,
      executors: { status: 'idle' },
      routes: {
        architect: { ...snapshot.routes.architect, failure: null },
        lead: { ...snapshot.routes.lead, failure: null },
      },
      acceptFailure: null,
      reviewFailure: null,
      deleteFailure: null,
    })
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
  const loadCatalog = async (): Promise<void> => {
    publish({ ...snapshot, catalog: { status: 'loading' } })
    let result: RemoteResult<ModelCatalog> | undefined
    try {
      result = await deps.modelCatalog()
    } catch (_error: unknown) {
      // A rejected read leaves the catalog unavailable; the picker offers the same retry.
      result = undefined
    }
    publish({
      ...snapshot,
      catalog: result === undefined || !result.ok ? { status: 'failed' } : { status: 'ready', value: result.value },
    })
  }
  const saveRoute = async (
    role: MissionRouteRole,
    request: MissionRouteChangeRequest,
    call: (request: MissionRouteChangeRequest) => Promise<RemoteResult<MissionDetail>>,
  ): Promise<boolean> => {
    const current = ++routeEpoch[role]
    publish({ ...snapshot, routes: { ...snapshot.routes, [role]: { saving: true, failure: null } } })
    let result: RemoteResult<MissionDetail> | undefined
    try {
      result = await call(request)
    } catch (_error: unknown) {
      // A rejected call does not establish whether the Host stored the route.
      result = undefined
    }
    if (result === undefined || !result.ok) {
      // A route change the operator superseded by another selection reports nothing on the new card.
      const stillSelected = snapshot.detail.status === 'ready' && snapshot.detail.selected === request.id
      const failure = current === routeEpoch[role] && stillSelected
        ? (result === undefined ? 'host' : routeFailureOf(result.error.code))
        : null
      publish({ ...snapshot, routes: { ...snapshot.routes, [role]: { saving: false, failure } } })
      return false
    }
    if (current !== routeEpoch[role]) return true
    const detail = result.value
    // Only the saved role's route comes from the answer: the other route in it
    // may already be older than the card the page shows.
    const currentCard = snapshot.detail
    const merged: MissionDetail = role === 'architect'
      ? { ...detail, leadRoute: currentCard.status === 'ready' ? currentCard.value.leadRoute : detail.leadRoute }
      : { ...detail, architectRoute: currentCard.status === 'ready' ? currentCard.value.architectRoute : detail.architectRoute }
    publish({
      ...snapshot,
      routes: { ...snapshot.routes, [role]: { saving: false, failure: null } },
      // The phase a gate changed is a fact about the Mission, so its row updates even when the card moved on.
      missions: snapshot.missions.map(row => (row.id === detail.id ? { ...row, phase: detail.phase } : row)),
      detail: currentCard.status === 'ready' && currentCard.selected === detail.id
        ? { status: 'ready', selected: detail.id, value: merged }
        : currentCard,
    })
    return true
  }
  const setArchitectRoute = (request: MissionRouteChangeRequest): Promise<boolean> =>
    saveRoute('architect', request, deps.setArchitectRoute)
  const setLeadRoute = (request: MissionRouteChangeRequest): Promise<boolean> =>
    saveRoute('lead', request, deps.setLeadRoute)
  /**
   * Run one Remote detail call whose failure the caller maps to its channel.
   * @param call - Remote call to run.
   * @returns the call result, or `undefined` when the call rejected.
   */
  const requestDetail = async (call: () => Promise<DetailResult>): Promise<DetailResult> => {
    try {
      return await call()
    } catch (_error: unknown) {
      // A rejected call does not establish whether the Host stored the change.
      return undefined
    }
  }
  /**
   * Publish a returned detail card and the row phase it carries.
   * @param detail - detail the Host returned.
   * @param current - detail ordinal the call started under.
   * @param resting - the operation's fields at their resting values.
   */
  const publishDetail = (
    detail: MissionDetail,
    current: number,
    resting: Partial<MissionSnapshot>,
  ): void => {
    publish({
      ...snapshot,
      ...resting,
      missions: snapshot.missions.map(row => (row.id === detail.id ? { ...row, phase: detail.phase } : row)),
      detail: current === detailEpoch
        ? { status: 'ready', selected: detail.id, value: detail }
        : snapshot.detail,
    })
  }
  const acceptTicket = async (request: MissionTicketAcceptRequest): Promise<boolean> => {
    const current = ++detailEpoch
    publish({ ...snapshot, acceptingTicket: request.ticket, acceptFailure: null })
    const result = await requestDetail(() => deps.acceptTicket(request))
    if (result === undefined || !result.ok) {
      // An acceptance the operator superseded by another selection reports nothing on the new card.
      const failure = current === detailEpoch
        ? (result === undefined ? 'host' : ticketFailureOf(result.error.code))
        : null
      publish({ ...snapshot, acceptingTicket: null, acceptFailure: failure })
      return false
    }
    publishDetail(result.value, current, { acceptingTicket: null, acceptFailure: null })
    return true
  }
  const reviewPass = async (request: MissionPassReviewRequest): Promise<boolean> => {
    const current = ++detailEpoch
    publish({ ...snapshot, reviewing: request.application, reviewFailure: null })
    const result = await requestDetail(() => deps.reviewPass(request))
    if (result === undefined || !result.ok) {
      // A review the operator superseded by another selection reports nothing on the new card.
      const failure = current === detailEpoch
        ? (result === undefined ? 'host' : reviewFailureOf(result.error.code))
        : null
      publish({ ...snapshot, reviewing: null, reviewFailure: failure })
      return false
    }
    publishDetail(result.value, current, { reviewing: null, reviewFailure: null })
    return true
  }
  const deleteMission = async (id: MissionId): Promise<boolean> => {
    // A detail read already in flight for this Mission must not publish its card
    // after the delete; the delete outcome itself is list-wide and always lands.
    ++detailEpoch
    publish({ ...snapshot, deleting: id, deleteFailure: null })
    let result: RemoteResult<void> | undefined
    try {
      result = await deps.deleteMission(id)
    } catch (_error: unknown) {
      // A rejected call does not establish whether the Host deleted the Mission.
      result = undefined
    }
    if (result === undefined || !result.ok) {
      publish({
        ...snapshot,
        deleting: null,
        deleteFailure: result === undefined ? 'host' : deleteFailureOf(result.error.code),
      })
      return false
    }
    const selected = snapshot.detail.status !== 'idle' && snapshot.detail.selected === id
    publish({
      ...snapshot,
      missions: snapshot.missions.filter(row => row.id !== id),
      deleting: null,
      deleteFailure: null,
      // A deleted Mission has no card and no executors to read.
      detail: selected ? { status: 'idle' } : snapshot.detail,
      executors: snapshot.executors.status === 'loading' || snapshot.executors.status === 'ready'
        ? snapshot.executors.mission === id ? { status: 'idle' } : snapshot.executors
        : snapshot.executors,
    })
    return true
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
    loadCatalog,
    setArchitectRoute,
    setLeadRoute,
    acceptTicket,
    reviewPass,
    deleteMission,
    clearFailure,
  }
}
