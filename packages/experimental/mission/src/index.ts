/**
 * Mission mode host half: the durable Mission domain behind the Missions page,
 * the architect Session a created Mission starts with, and the preflight
 * verdict that decides whether the Mission proceeds or closes.
 *
 * The service owns record persistence, application-registry snapshots, role
 * Session creation, and the Typert Remote namespace `mission`. Worktrees,
 * slicing, executors, and merges belong to later slices.
 * @module @deepseek-ai/dsh-mission
 */

import { randomUUID } from 'node:crypto'
import { Context, Service } from '@deepseek-ai/cordis'
import type { SessionController } from '@deepseek-ai/dsh-api-session-controller'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { Config, resolveMissionConfig, type ResolvedMissionConfig } from './config.ts'
import {
  HANDOVER_CLOSED, HANDOVER_FOREIGN_SESSION, HANDOVER_INVALID, HANDOVER_WRONG_PHASE, MissionHandoverError,
  validateOperatorDecision,
} from './handover.ts'
import { MissionPreflightError, PREFLIGHT_CLOSED, validatePreflight } from './preflight.ts'
import {
  MissionSliceError, SLICE_CLOSED, SLICE_FOREIGN_SESSION, SLICE_WRONG_PHASE, validateSlice,
  type SliceTicketInput,
} from './slice.ts'
import { architectPrompt, leadPrompt } from './prompt.ts'
import { missionDomain, type MissionRecord } from './spec.ts'
import { PREFLIGHT_FOREIGN_SESSION } from './preflight.ts'
import { missionHandoverTool, missionPreflightTool, missionSliceTool } from './tool.ts'
import type {
  MissionApplication, MissionCreateRequest, MissionDetail, MissionHandoverResult, MissionId, MissionPreflight,
  MissionRoleRoute, MissionRouteChangeRequest, MissionSummary, MissionTicketAcceptRequest,
} from './types.ts'

export { Config, MissionConfigError, resolveMissionConfig } from './config.ts'
export type {
  Config as MissionConfig, MissionApplicationConfig, MissionConfigErrorCode, MissionExecutorConfig,
  MissionRoles, MissionRoute, ResolvedMissionApplication, ResolvedMissionConfig,
} from './config.ts'
export { missionDomain, missionRecordSchema } from './spec.ts'
export type { MissionRecord } from './spec.ts'
export { MISSION_PHASES, MISSION_TICKET_STATUSES } from './phases.ts'
export {
  MissionPreflightError, PREFLIGHT_CLOSED, PREFLIGHT_FOREIGN_SESSION, PREFLIGHT_INVALID, validatePreflight,
} from './preflight.ts'
export type { MissionPreflightErrorCode } from './preflight.ts'
export { HANDOVER_TOOL_NAME, PREFLIGHT_TOOL_NAME, SLICE_TOOL_NAME, architectPrompt, leadPrompt } from './prompt.ts'
export { missionHandoverTool, missionPreflightTool, missionSliceTool, preflightFromArgs } from './tool.ts'
export {
  HANDOVER_CLOSED, HANDOVER_FOREIGN_SESSION, HANDOVER_INVALID, HANDOVER_WRONG_PHASE, MissionHandoverError,
  validateOperatorDecision,
} from './handover.ts'
export type { MissionHandoverErrorCode } from './handover.ts'
export {
  MissionSliceError, SLICE_CLOSED, SLICE_FOREIGN_SESSION, SLICE_INVALID, SLICE_WRONG_PHASE, validateSlice,
} from './slice.ts'
export type { MissionSliceErrorCode, SliceTicketInput } from './slice.ts'
export type { PreflightRecorder } from './tool.ts'
export type {
  MissionApplication, MissionCreateRequest, MissionDetail, MissionEntryPoint, MissionId, MissionPhase,
  MissionHandoverResult, MissionPreflight, MissionReturnMark, MissionRoleRoute, MissionRouteChangeRequest,
  MissionSessionIds, MissionSummary, MissionTicketIndex, MissionTicketStatus,
} from './types.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A create call carried no title or no task text. */
    'mission/input-invalid': { readonly field: 'title' | 'task' }
    /** No stored Mission carries the requested identity. */
    'mission/not-found': { readonly missionId: string }
    /** The design gate refused the requested transition. */
    'mission/gate-invalid': { readonly reason: 'no-verdict' | 'wrong-phase' }
    /** The architect Session could not be started for a created Mission. */
    'mission/session-failed': { readonly reason: string }
    /** The Mission's architect Session cannot be resolved or has none. */
    'mission/architect-unavailable': { readonly missionId: string }
    /** The Mission has no lead Session yet. */
    'mission/lead-unavailable': { readonly missionId: string }
    /** The Mission slice has no such ticket row. */
    'mission/ticket-not-found': { readonly missionId: string; readonly ticket: string }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Opt-in Mission mode: durable Mission records and the list/create/detail Remote namespace. */
    mission: MissionService
  }
}

/** Message of an arbitrary rejection, for named failure reports. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** One stored record projected to the list row the page renders. */
function toSummary(id: MissionId, record: MissionRecord): MissionSummary {
  return {
    id,
    title: record.title,
    phase: record.phase,
    applications: record.applications.map(application => application.name),
    updatedAt: record.updatedAt,
  }
}

/** One stored record projected to the detail card. */
function toDetail(id: MissionId, record: MissionRecord): MissionDetail {
  return {
    id,
    title: record.title,
    task: record.task,
    phase: record.phase,
    applications: record.applications.map(application => ({
      name: application.name,
      path: application.path,
      ...application.preset === undefined ? {} : { preset: application.preset },
    })),
    ...record.preflight === undefined ? {} : { preflight: record.preflight },
    ...record.sessions.architect === undefined
      ? {}
      : { architectSession: brandString<SessionId>(record.sessions.architect) },
    ...record.sessions.lead === undefined ? {} : { leadSession: brandString<SessionId>(record.sessions.lead) },
    architectRoute: record.architectRoute ?? null,
    leadRoute: record.leadRoute ?? null,
    tickets: record.tickets.map(ticket => ({ ...ticket, blockers: [...ticket.blockers] })),
    updatedAt: record.updatedAt,
  }
}

/** Mission mode host service: owns the domain, the architect Session, and the preflight gate. */
export class MissionService extends TypertRemoteService {
  static inject = ['storageDomain', 'sessionController', 'sessions', 'agentDefaultModel']

  static Config: typeof Config = Config

  private readonly resolved: ResolvedMissionConfig
  private readonly ready: Promise<Domain<typeof missionDomain>>

  /**
   * @param ctx - Host services owning the domain, durable Sessions, and Session creation.
   * @param config - Mission mode configuration, validated here before the domain opens.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'mission')
    this.resolved = resolveMissionConfig(config)
    this.ready = this.openDomain()
    ctx.inject(['tools'], (toolsCtx) => {
      toolsCtx.effect(() => toolsCtx.tools.register(missionPreflightTool(this)), 'mission: preflight tool')
      toolsCtx.effect(() => toolsCtx.tools.register(missionHandoverTool(this)), 'mission: handover tool')
      toolsCtx.effect(() => toolsCtx.tools.register(missionSliceTool(this)), 'mission: slice tool')
    })
  }

  async [Service.init](): Promise<void> {
    await this.ready
  }

  /**
   * List every stored Mission from one table pass.
   * @returns summaries ordered by last write, newest first.
   */
  @Remote('list')
  async remoteList(): Promise<MissionSummary[]> {
    const domain = await this.ready
    const rows: MissionSummary[] = []
    for (const [id, record] of domain.table('missions').entries()) {
      rows.push(toSummary(brandString<MissionId>(id), record))
    }
    return rows.sort((left, right) => right.updatedAt - left.updatedAt)
  }

  /**
   * Read one Mission with its verdict for the detail card.
   * @param id - stored Mission identity.
   * @returns the detail card value.
   */
  @Remote('detail')
  async remoteDetail(id: MissionId): Promise<MissionDetail> {
    return toDetail(id, await this.requireRecord(id))
  }

  /**
   * Move the Mission's architect Session to another route.
   * @param request - Mission identity plus the route to pin.
   * @returns the detail card with the newly recorded route.
   */
  @Remote('setArchitectRoute')
  async remoteSetArchitectRoute(request: MissionRouteChangeRequest): Promise<MissionDetail> {
    const record = await this.requireRecord(request.id)
    const sessionId = record.sessions.architect
    if (sessionId === undefined) {
      throw new RemoteError('mission/architect-unavailable', `mission ${request.id} has no architect Session`, {
        missionId: request.id,
      })
    }
    // The controller owns availability validation and writes the durable
    // `model/selection`; this service owns only the Mission's view of it.
    await this.pinRoleRoute(brandString<SessionId>(sessionId), request)
    const route: MissionRoleRoute = {
      provider: request.provider,
      model: request.model,
      ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
    }
    // The updater reads the current record so a concurrent verdict or gate
    // transition is not overwritten by this route write.
    const next = await (await this.ready).table('missions').update(request.id, current => ({
      ...current,
      architectRoute: route,
      updatedAt: Date.now(),
    }))
    return toDetail(request.id, next)
  }

  /**
   * Store one Mission in the design phase and start its architect Session.
   * @param request - title and task text the operator supplied.
   * @returns the stored row, as the list reports it.
   */
  @Remote('create')
  async remoteCreate(request: MissionCreateRequest): Promise<MissionSummary> {
    const title = request.title.trim()
    const task = request.task.trim()
    if (title === '' || task === '') {
      const field = title === '' ? 'title' : 'task'
      throw new RemoteError('mission/input-invalid', `mission ${field} must not be empty`, { field })
    }
    const id = brandString<MissionId>(`mission-${randomUUID()}`)
    const applications: MissionApplication[] = this.resolved.applications.map(application =>
      application.preset === undefined
        ? { name: application.name, path: application.path }
        : { name: application.name, path: application.path, preset: application.preset })
    const sessionId = await this.startArchitectSession()
    const now = Date.now()
    const record: MissionRecord = {
      title,
      task,
      phase: 'design',
      applications,
      tickets: [],
      sessions: { architect: sessionId, executors: [] },
      architectRoute: this.roleRoute('architect'),
      applicationBranches: {},
      marks: {},
      createdAt: now,
      updatedAt: now,
    }
    await (await this.ready).table('missions').put(id, record)
    // The record must exist before the architect can call the tool, so the
    // prompt is delivered only after the durable write.
    await this.deliverArchitectPrompt(sessionId, task, applications)
    return toSummary(id, record)
  }

  /**
   * Confirm the approved design at the operator's plan gate.
   * @param id - stored Mission identity.
   * @returns the detail card after the transition.
   */
  @Remote('confirmDesign')
  async remoteConfirmDesign(id: MissionId): Promise<MissionDetail> {
    const record = await this.requireRecord(id)
    if (record.preflight === undefined) {
      throw new RemoteError('mission/gate-invalid', `mission ${id} has no preflight verdict to confirm`, {
        reason: 'no-verdict',
      })
    }
    if (record.phase !== 'design') {
      throw new RemoteError('mission/gate-invalid', `mission ${id} is in phase "${record.phase}", not "design"`, {
        reason: 'wrong-phase',
      })
    }
    // The operator's one plan gate confirms the verdict: an applicable design
    // moves on to the gates phase, and a not-applicable verdict closes the
    // Mission with its stored reason.
    const next: MissionRecord = {
      ...record,
      phase: record.preflight.verdict === 'applicable' ? 'gates' : 'closed',
      updatedAt: Date.now(),
    }
    await (await this.ready).table('missions').update(id, () => next)
    // The gate answer carries the same card fields the page already shows.
    return toDetail(id, next)
  }

  /**
   * Store the architect's verdict for the Mission whose architect Session submitted it.
   * @param sessionId - identity of the calling architect Session.
   * @param preflight - verdict to validate and store.
   * @returns the Mission row after the write.
   * @throws MissionPreflightError when the caller owns no design-phase Mission or the verdict is invalid.
   */
  async recordPreflight(sessionId: SessionId, preflight: MissionPreflight): Promise<MissionSummary> {
    const domain = await this.ready
    const table = domain.table('missions')
    for (const [key, record] of table.entries()) {
      if (record.sessions.architect !== sessionId) continue
      if (record.preflight !== undefined) {
        throw new MissionPreflightError(
          `mission ${key} already has a recorded verdict; the verdict is recorded once, in "design"`,
          PREFLIGHT_CLOSED,
        )
      }
      if (record.phase !== 'design') {
        throw new MissionPreflightError(
          `mission ${key} is in phase "${record.phase}", not "design"`,
          PREFLIGHT_CLOSED,
        )
      }
      const verdict = validatePreflight(record.applications, preflight)
      const id = brandString<MissionId>(key)
      const next: MissionRecord = { ...record, preflight: verdict, updatedAt: Date.now() }
      await table.update(id, () => next)
      return toSummary(id, next)
    }
    throw new MissionPreflightError(
      'mission_preflight may only be called by the architect Session of a Mission',
      PREFLIGHT_FOREIGN_SESSION,
    )
  }

  /**
   * Start the lead Session for the Mission whose architect handed it over.
   * @param sessionId - identity of the calling architect Session.
   * @param operatorDecision - recorded operator decision authorizing a second critic run.
   * @returns the started lead Session and the Mission row.
   * @throws MissionHandoverError when the caller owns no Mission, the design gate has not run,
   * or a critic run already happened without an operator decision.
   */
  async handover(sessionId: SessionId, operatorDecision?: string): Promise<MissionHandoverResult> {
    const decision = validateOperatorDecision(operatorDecision)
    const domain = await this.ready
    const table = domain.table('missions')
    for (const [key, record] of table.entries()) {
      if (record.sessions.architect !== sessionId) continue
      if (record.phase !== 'gates') {
        throw new MissionHandoverError(
          `mission ${key} is in phase "${record.phase}", not "gates"; the plan gate confirms the design first`,
          HANDOVER_WRONG_PHASE,
        )
      }
      if (record.sessions.lead === undefined && decision !== undefined) {
        throw new MissionHandoverError(
          `mission ${key} has not started its lead yet; the first handover takes no operator decision`,
          HANDOVER_INVALID,
        )
      }
      if (record.sessions.lead !== undefined && decision === undefined) {
        throw new MissionHandoverError(
          `mission ${key} already started its lead; a second critic run needs the operator decision recorded in the gate report`,
          HANDOVER_CLOSED,
        )
      }
      const leadSession = await this.startRoleSession('lead')
      try {
        await this.deliverPrompt(
          leadSession,
          leadPrompt(record.task, record.applications, this.resolved.validationPool, decision),
        )
      } catch (error: unknown) {
        // A lead who never received its prompt has no owner and no way into the
        // Mission, so it is removed rather than left as a stray Session.
        const cleanup = await this.ctx.sessionController.delete({ sessionId: leadSession }).then(
          () => undefined,
          (failure: unknown) => messageOf(failure),
        )
        if (cleanup !== undefined) {
          this.ctx.logger.warn(`mission: lead Session ${leadSession} could not be removed: ${cleanup}`)
        }
        throw error
      }
      const id = brandString<MissionId>(key)
      let next: MissionRecord
      try {
        next = await table.update(id, current => ({
          ...current,
          sessions: { ...current.sessions, lead: leadSession },
          leadRoute: this.roleRoute('lead'),
          ...decision === undefined ? {} : { criticDecision: decision },
          updatedAt: Date.now(),
        }))
      } catch (error: unknown) {
        // The lead was started for a record this write failed to claim, so the
        // Session is removed rather than left without an owning Mission.
        const cleanup = await this.ctx.sessionController.delete({ sessionId: leadSession }).then(
          () => undefined,
          (failure: unknown) => messageOf(failure),
        )
        if (cleanup !== undefined) {
          this.ctx.logger.warn(`mission: lead Session ${leadSession} could not be removed: ${cleanup}`)
        }
        throw error
      }
      return { id, leadSession, phase: next.phase }
    }
    throw new MissionHandoverError(
      'mission_handover may only be called by the architect Session of a Mission',
      HANDOVER_FOREIGN_SESSION,
    )
  }

  /**
   * Move the Mission's lead Session to another route.
   * @param request - Mission identity plus the route to pin.
   * @returns the detail card with the newly recorded route.
   */
  @Remote('setLeadRoute')
  async remoteSetLeadRoute(request: MissionRouteChangeRequest): Promise<MissionDetail> {
    const record = await this.requireRecord(request.id)
    const sessionId = record.sessions.lead
    if (sessionId === undefined) {
      throw new RemoteError('mission/lead-unavailable', `mission ${request.id} has no lead Session`, {
        missionId: request.id,
      })
    }
    await this.pinRoleRoute(brandString<SessionId>(sessionId), request)
    const next = await (await this.ready).table('missions').update(request.id, current => ({
      ...current,
      leadRoute: {
        provider: request.provider,
        model: request.model,
        ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
      },
      updatedAt: Date.now(),
    }))
    return toDetail(request.id, next)
  }

  /** Configured route of one role, ready to store on the record. */
  private roleRoute(role: 'architect' | 'lead'): MissionRoleRoute {
    const route = this.resolved.roles[role]
    return {
      provider: route.provider,
      model: route.model,
      ...route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort },
    }
  }

  /**
   * Pin one role Session's route without changing the deployment default.
   * @param sessionId - Session whose durable selection is written.
   * @param request - provider, model, and optional effort to select.
   */
  private async pinRoleRoute(sessionId: SessionId, request: MissionRoleRoute): Promise<void> {
    // That call also makes the route the deployment default, which a Mission
    // role pin must not do, so the previous default is restored afterwards.
    const previousDefault = this.ctx.agentDefaultModel.currentSelection()
    await this.ctx.sessionController.selectModel({
      sessionId,
      provider: request.provider,
      model: request.model,
      ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
    })
    try {
      await this.ctx.agentDefaultModel.saveSelection(previousDefault)
    } catch (error: unknown) {
      this.ctx.logger.warn(`mission: restored default model selection failed: ${messageOf(error)}`)
    }
  }

  /**
   * Record the lead's slice for the Mission whose lead Session submitted it.
   * @param sessionId - identity of the calling lead Session.
   * @param tickets - ticket slices the lead submitted.
   * @returns the detail card with the recorded slice.
   * @throws MissionSliceError when the caller owns no Mission, the gate has not run, a slice exists, or the slice is invalid.
   */
  async slice(sessionId: SessionId, tickets: readonly SliceTicketInput[]): Promise<MissionDetail> {
    const domain = await this.ready
    const table = domain.table('missions')
    for (const [key, record] of table.entries()) {
      if (record.sessions.lead !== sessionId) continue
      if (record.phase !== 'gates') {
        throw new MissionSliceError(
          `mission ${key} is in phase "${record.phase}", not "gates"; the lead slices only after the critic gate`,
          SLICE_WRONG_PHASE,
        )
      }
      if (record.tickets.length > 0) {
        throw new MissionSliceError(`mission ${key} already has a recorded slice`, SLICE_CLOSED)
      }
      const rows = validateSlice(record.applications, tickets)
      const id = brandString<MissionId>(key)
      const next = await table.update(id, current => ({
        ...current,
        tickets: rows,
        phase: 'slicing',
        updatedAt: Date.now(),
      }))
      return toDetail(id, next)
    }
    throw new MissionSliceError(
      'mission_slice may only be called by the lead Session of a Mission',
      SLICE_FOREIGN_SESSION,
    )
  }

  /**
   * Mark one sliced ticket accepted by the operator.
   * @param request - Mission identity and the accepted ticket id.
   * @returns the detail card after the acceptance.
   */
  @Remote('acceptTicket')
  async remoteAcceptTicket(request: MissionTicketAcceptRequest): Promise<MissionDetail> {
    const record = await this.requireRecord(request.id)
    if (!record.tickets.some(ticket => ticket.id === request.ticket)) {
      throw new RemoteError(
        'mission/ticket-not-found',
        `mission ${request.id} has no ticket "${request.ticket}"`,
        { missionId: request.id, ticket: request.ticket },
      )
    }
    if (record.tickets.every(ticket => ticket.id !== request.ticket || ticket.accepted)) {
      return toDetail(request.id, record)
    }
    const next = await (await this.ready).table('missions').update(request.id, current => ({
      ...current,
      tickets: current.tickets.map(ticket =>
        ticket.id === request.ticket ? { ...ticket, accepted: true } : ticket),
      updatedAt: Date.now(),
    }))
    return toDetail(request.id, next)
  }

  private async requireRecord(id: MissionId): Promise<MissionRecord> {
    const record = (await this.ready).table('missions').get(id)
    if (record === undefined) {
      throw new RemoteError('mission/not-found', `mission "${id}" was not found`, { missionId: id })
    }
    return record
  }

  /** Create the architect Session and pin the configured route on it. */
  private startArchitectSession(): Promise<SessionId> {
    return this.startRoleSession('architect')
  }

  /**
   * Create one role Session and pin the role's configured route on it.
   * @param role - configured role whose route the Session carries.
   * @returns the created and pinned Session identity.
   */
  private async startRoleSession(role: 'architect' | 'lead'): Promise<SessionId> {
    const controller: SessionController = this.ctx.sessionController
    let sessionId: SessionId
    try {
      sessionId = (await controller.create({ cwd: this.resolved.repository })).sessionId
    } catch (error: unknown) {
      const reason = messageOf(error)
      throw new RemoteError('mission/session-failed', `mission ${role} Session could not be created: ${reason}`, { reason })
    }
    const route = this.resolved.roles[role]
    try {
      await controller.selectModel({
        sessionId,
        provider: route.provider,
        model: route.model,
        ...route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort },
      })
    } catch (error: unknown) {
      const reason = messageOf(error)
      // A Session whose route could not be pinned must not linger as an
      // unreachable Mission role, so it is removed before the failure surfaces.
      const cleanup = await controller.delete({ sessionId }).then(
        () => undefined,
        (failure: unknown) => messageOf(failure),
      )
      throw new RemoteError('mission/session-failed', cleanup === undefined
        ? `mission ${role} Session failed: ${reason}`
        : `mission ${role} Session failed: ${reason}; Session ${sessionId} could not be removed: ${cleanup}`, { reason })
    }
    return sessionId
  }

  /** Deliver the architect prompt and require the durable acknowledgement. */
  private deliverArchitectPrompt(
    sessionId: SessionId,
    task: string,
    applications: readonly MissionApplication[],
  ): Promise<void> {
    return this.deliverPrompt(sessionId, architectPrompt(task, applications), 'architect')
  }

  /**
   * Deliver one role prompt and require the durable acknowledgement.
   * @param sessionId - Session that receives the message.
   * @param text - prompt text.
   * @param role - role name used in the failure message.
   */
  private async deliverPrompt(sessionId: SessionId, text: string, role = 'lead'): Promise<void> {
    const controller: SessionController = this.ctx.sessionController
    try {
      await controller.prompt({
        requestId: brandString<SessionRequestId>(`mission-prompt-${randomUUID()}`),
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text }],
      }, new AbortController().signal)
      const session = this.ctx.sessions.get(sessionId)
      if (session === undefined) throw new Error(`Session ${sessionId} is not registered in the Session store`)
      if (!await this.ctx.sessions.flush(session)) {
        throw new Error(`Session ${sessionId} did not acknowledge the durable flush`)
      }
    } catch (error: unknown) {
      const reason = messageOf(error)
      throw new RemoteError('mission/session-failed', `mission ${role} prompt was not delivered: ${reason}`, { reason })
    }
  }

  private openDomain(): Promise<Domain<typeof missionDomain>> {
    return this.ctx.storageDomain.open(missionDomain).then((domain) => {
      this.ctx.effect(() => () => domain.close(), 'mission.domainClose')
      return domain
    })
  }
}

export default MissionService
