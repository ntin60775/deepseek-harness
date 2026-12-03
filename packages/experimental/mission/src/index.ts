/**
 * Mission mode host half: the durable Mission domain behind the Missions page,
 * the architect Session a created Mission starts with, the preflight verdict
 * that decides whether the Mission proceeds or closes, and the executor
 * Sessions the lead starts on the sliced applications.
 *
 * The service owns record persistence, application-registry snapshots, role
 * Session creation, executor worktree allocation and rights, executor limits,
 * and the Typert Remote namespace `mission`. Slicing and merges belong to
 * other slices.
 * @module @deepseek-ai/dsh-mission
 */

import { randomUUID } from 'node:crypto'
import { Context, Service } from '@deepseek-ai/cordis'
import type { SessionController, SessionHistoryRecord, SessionRequestId } from '@deepseek-ai/dsh-api-session-controller'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type { SessionCheckout, SessionCheckoutPolicy } from '@deepseek-ai/dsh-experimental-worktree'
import type {} from '@deepseek-ai/dsh-experimental-worktree'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-session-stats'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import { Config, resolveMissionConfig, type ResolvedMissionConfig } from './config.ts'
import { EXECUTE_CLOSED, EXECUTE_FOREIGN_SESSION, EXECUTE_WRONG_PHASE, MissionExecuteError } from './execute.ts'
import {
  HANDOVER_CLOSED, HANDOVER_FOREIGN_SESSION, HANDOVER_INVALID, HANDOVER_WRONG_PHASE, MissionHandoverError,
  validateOperatorDecision,
} from './handover.ts'
import { MissionPreflightError, PREFLIGHT_CLOSED, validatePreflight } from './preflight.ts'
import {
  MissionSliceError, SLICE_CLOSED, SLICE_FOREIGN_SESSION, SLICE_WRONG_PHASE, validateSlice,
  type SliceTicketInput,
} from './slice.ts'
import { architectPrompt, executorPrompt, leadPrompt } from './prompt.ts'
import { missionDomain, type MissionRecord } from './spec.ts'
import { PREFLIGHT_FOREIGN_SESSION } from './preflight.ts'
import { missionExecuteTool, missionHandoverTool, missionPreflightTool, missionSliceTool } from './tool.ts'
import type {
  MissionApplication, MissionCreateRequest, MissionDetail, MissionExecutor, MissionExecutorLine,
  MissionHandoverResult, MissionId, MissionPreflight, MissionRoleRoute, MissionRouteChangeRequest, MissionSummary,
  MissionTicketAcceptRequest, MissionTicketIndex,
} from './types.ts'

export { Config, MissionConfigError, resolveMissionConfig } from './config.ts'
export type {
  Config as MissionConfig, MissionApplicationConfig, MissionConfigErrorCode, MissionExecutorConfig,
  MissionRoles, MissionRoute, ResolvedMissionApplication, ResolvedMissionConfig,
} from './config.ts'
export { missionDomain, missionRecordSchema } from './spec.ts'
export type { MissionRecord } from './spec.ts'
export { MISSION_EXECUTOR_STATUSES, MISSION_PHASES, MISSION_TICKET_STATUSES } from './phases.ts'
export {
  MissionPreflightError, PREFLIGHT_CLOSED, PREFLIGHT_FOREIGN_SESSION, PREFLIGHT_INVALID, validatePreflight,
} from './preflight.ts'
export type { MissionPreflightErrorCode } from './preflight.ts'
export {
  EXECUTE_TOOL_NAME, HANDOVER_TOOL_NAME, PREFLIGHT_TOOL_NAME, SLICE_TOOL_NAME, architectPrompt, executorPrompt,
  leadPrompt,
} from './prompt.ts'
export { missionExecuteTool, missionHandoverTool, missionPreflightTool, missionSliceTool, preflightFromArgs } from './tool.ts'
export { EXECUTE_CLOSED, EXECUTE_FOREIGN_SESSION, EXECUTE_WRONG_PHASE, MissionExecuteError } from './execute.ts'
export type { MissionExecuteErrorCode } from './execute.ts'
export {
  HANDOVER_CLOSED, HANDOVER_FOREIGN_SESSION, HANDOVER_INVALID, HANDOVER_WRONG_PHASE, MissionHandoverError,
  validateOperatorDecision,
} from './handover.ts'
export type { MissionHandoverErrorCode } from './handover.ts'
export {
  MissionSliceError, SLICE_CLOSED, SLICE_FOREIGN_SESSION, SLICE_INVALID, SLICE_WRONG_PHASE, validateSlice,
} from './slice.ts'
export type { MissionSliceErrorCode, SliceTicketInput } from './slice.ts'
export type { ExecuteRecorder, PreflightRecorder } from './tool.ts'
export type {
  MissionApplication, MissionCreateRequest, MissionDetail, MissionEntryPoint, MissionExecutor, MissionExecutorLine,
  MissionExecutorStatus, MissionId, MissionPhase, MissionHandoverResult, MissionPreflight, MissionReturnMark,
  MissionRoleRoute, MissionRouteChangeRequest, MissionSessionIds, MissionSummary, MissionTicketIndex,
  MissionTicketStatus,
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
    executors: (record.executors ?? []).map(executor => ({
      ...executor,
      session: brandString<SessionId>(executor.session),
    })),
    tickets: record.tickets.map(ticket => ({ ...ticket, blockers: [...ticket.blockers] })),
    updatedAt: record.updatedAt,
  }
}

/** Longest assistant line the executor card shows, in Unicode code points. */
const EXECUTOR_LINE_MAX_CODE_POINTS = 240

/** Read budget of one executor line: the state controller returns the last sampled output at its deadline. */
const EXECUTOR_LINE_TIMEOUT_MS = 1_000

/**
 * Flatten one history record into the single line the executor card shows.
 * @param record - bounded assistant output record from the Session state controller.
 * @returns the collapsed, bounded text, or undefined for any other event or an empty message.
 */
function assistantLineOf(record: SessionHistoryRecord): string | undefined {
  if (record.event.type !== 'assistant/message') return undefined
  const data = record.event.data
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined
  const message = data.message
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return undefined
  const content = message.content
  if (!Array.isArray(content)) return undefined
  const text = content
    .flatMap((part) => {
      if (typeof part !== 'object' || part === null || Array.isArray(part)) return []
      const block = part
      return block.type === 'text' && typeof block.text === 'string' ? [block.text] : []
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (text === '') return undefined
  const codePoints = Array.from(text)
  return codePoints.length <= EXECUTOR_LINE_MAX_CODE_POINTS
    ? text
    : `${codePoints.slice(0, EXECUTOR_LINE_MAX_CODE_POINTS).join('')}…`
}

/** Mission mode host service: owns the domain, the role Sessions, and the executor Sessions. */
export class MissionService extends TypertRemoteService {
  static inject = [
    'storageDomain', 'sessionController', 'sessions', 'agentDefaultModel', 'sessionProjections',
    'worktrees', 'sandboxPolicy',
  ]

  static Config: typeof Config = Config

  private readonly resolved: ResolvedMissionConfig
  private readonly ready: Promise<Domain<typeof missionDomain>>
  /** Mission each live executor Session belongs to; the limit checks read it. */
  private readonly executorMissions = new Map<SessionId, MissionId>()
  /** Runtime writable-root grants of each executor Session, released with the Session. */
  private readonly executorGrants = new Map<SessionId, readonly (() => void)[]>()
  /** Duration limits armed for the current lifetime, cleared with their Session. */
  private readonly executorTimers = new Map<SessionId, () => void>()
  /** Executor Session a limit settled or is settling, so overlapping checks cancel and mark it once. */
  private readonly settling = new Set<SessionId>()
  /** Mission whose executor spawn is in flight, so a second call cannot start them twice. */
  private readonly spawning = new Set<MissionId>()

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
      toolsCtx.effect(() => toolsCtx.tools.register(missionExecuteTool(this)), 'mission: execute tool')
    })
    // A closed step is the only event that raises the step count.
    ctx.on('session/event', (session, event) => { if (event.type === 'step/end') this.checkStepLimit(session) })
    ctx.effect(() => () => {
      for (const release of this.executorTimers.values()) release()
      this.executorTimers.clear()
      for (const grants of this.executorGrants.values()) for (const dispose of grants) dispose()
      this.executorGrants.clear()
      this.executorMissions.clear()
    }, 'mission.executorLifetime')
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
      sessions: { architect: sessionId },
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
  private roleRoute(role: 'architect' | 'lead' | 'executor'): MissionRoleRoute {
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
   * Start one executor Session per application of the accepted slice, each in
   * its own checkout of that application's branch of the Mission branch.
   *
   * The Mission branch `mission/<id>` is created at HEAD when it does not
   * exist; an application branch `mission/<id>-<application>` starts from the
   * Mission branch (a slash there would collide with the Mission branch's ref). Each executor works in its own checkout, carries the
   * configured sandbox mode and writable roots, and runs the executor prompt.
   * The executors start once per slice; a failure removes the Sessions and
   * checkouts this call created and leaves the branches.
   * @param sessionId - identity of the calling lead Session.
   * @returns the detail card with the recorded executors and the execution phase.
   * @throws MissionExecuteError when the caller owns no Mission, the slice is not ready, or
   *   the executors already started.
   * @throws RemoteError `mission/session-failed` when a checkout or Session cannot be created.
   */
  async execute(sessionId: SessionId): Promise<MissionDetail> {
    const domain = await this.ready
    const table = domain.table('missions')
    for (const [key, record] of table.entries()) {
      if (record.sessions.lead !== sessionId) continue
      if ((record.executors ?? []).length > 0 || this.spawning.has(brandString<MissionId>(key))) {
        throw new MissionExecuteError(`mission ${key} already started its executors; they start once per slice`, EXECUTE_CLOSED)
      }
      if (record.phase !== 'slicing') {
        throw new MissionExecuteError(
          `mission ${key} is in phase "${record.phase}", not "slicing"; the lead starts executors after the slice`,
          EXECUTE_WRONG_PHASE,
        )
      }
      const pending = record.tickets.filter(ticket => !ticket.accepted)
      if (record.tickets.length === 0 || pending.length > 0) {
        throw new MissionExecuteError(
          pending.length === 0
            ? `mission ${key} has no accepted ticket to execute`
            : `mission ${key} waits for the operator to accept ${pending.map(ticket => ticket.id).join(', ')}`,
          EXECUTE_WRONG_PHASE,
        )
      }
      const id = brandString<MissionId>(key)
      const applications = record.applications
        .filter(application => record.tickets.some(ticket => ticket.application === application.name))
      const branch = `mission/${id}`
      this.spawning.add(id)
      try {
        await this.ctx.worktrees.createBranch({ repositoryRoot: this.resolved.repository, branch, from: 'HEAD', policy: this.executorPolicy() })
        const executors: MissionExecutor[] = []
        const checkouts: SessionCheckout[] = []
        try {
          for (const application of applications) {
            const startedAt = Date.now()
            const checkout = await this.ctx.worktrees.createSessionCheckout({
              repositoryRoot: this.resolved.repository,
              branch: `${branch}-${application.name}`,
              from: branch,
              policy: this.executorPolicy(),
              bootstrap: {
                ...this.resolved.executor.bootstrap === undefined ? {} : { commands: this.resolved.executor.bootstrap },
                linkSkills: true,
              },
            })
            checkouts.push(checkout)
            executors.push(await this.startExecutor(id, record.task, application, record.tickets, checkout, startedAt))
          }
        } catch (error) {
          await this.abandonExecutors(id, executors, checkouts)
          throw error
        }
        const next = await table.update(id, current => ({
          ...current,
          phase: 'execution',
          branch,
          applicationBranches: Object.fromEntries(executors.map(executor => [executor.application, executor.branch])),
          executors,
          updatedAt: Date.now(),
        }))
        return toDetail(id, next)
      } finally {
        this.spawning.delete(id)
      }
    }
    throw new MissionExecuteError('mission_execute may only be called by the lead Session of a Mission', EXECUTE_FOREIGN_SESSION)
  }

  /**
   * Read the bounded last assistant line of every executor Session.
   * @param id - stored Mission identity.
   * @param signal - cancellation of the reads.
   * @returns one entry per executor, in execution order.
   */
  @Remote('executorLines')
  async remoteExecutorLines(id: MissionId, signal: AbortSignal): Promise<MissionExecutorLine[]> {
    const record = await this.requireRecord(id)
    const lines = await Promise.all((record.executors ?? []).map(async (executor) => {
      const session = brandString<SessionId>(executor.session)
      try {
        const value = await this.ctx.sessionController.wait({
          sessionId: session,
          maxMessages: 1,
          timeoutMs: EXECUTOR_LINE_TIMEOUT_MS,
        }, signal)
        const [entry] = value.output.records
        const line = entry === undefined ? undefined : assistantLineOf(entry)
        return { session, ...line === undefined ? {} : { line } }
      } catch (error: unknown) {
        // A Session whose state cannot be read keeps its card: the line is
        // unknown, the recorded status stands, and the failure is named in the log.
        this.ctx.logger.warn(`mission: executor Session ${session} last line was not read: ${messageOf(error)}`)
        return { session }
      }
    }))
    return lines
  }

  /**
   * Start the executor Session of one application and apply its policy.
   * @param id - Mission the executor belongs to.
   * @param task - task text the operator supplied.
   * @param application - registry application the Session works on.
   * @param tickets - accepted ticket index, in slice order.
   * @param checkout - allocated checkout the Session starts in.
   * @param startedAt - start of the executor's clock, before the checkout existed.
   * @returns the recorded executor row.
   */
  private async startExecutor(
    id: MissionId,
    task: string,
    application: MissionApplication,
    tickets: readonly MissionTicketIndex[],
    checkout: SessionCheckout,
    startedAt: number,
  ): Promise<MissionExecutor> {
    const controller: SessionController = this.ctx.sessionController
    let sessionId: SessionId
    try {
      sessionId = (await controller.create({
        cwd: checkout.path,
        ...application.preset === undefined ? {} : { agentPreset: application.preset },
        origin: 'mission',
      })).sessionId
    } catch (error: unknown) {
      const reason = messageOf(error)
      throw new RemoteError('mission/session-failed', `mission executor Session could not be created: ${reason}`, { reason })
    }
    try {
      await this.pinRoleRoute(sessionId, this.roleRoute('executor'))
    } catch (error: unknown) {
      const reason = messageOf(error)
      // A Session whose route could not be pinned must not linger as an
      // unreachable executor, so it is removed before the failure surfaces.
      const cleanup = await controller.delete({ sessionId }).then(
        () => undefined,
        (failure: unknown) => messageOf(failure),
      )
      throw new RemoteError('mission/session-failed', cleanup === undefined
        ? `mission executor Session failed: ${reason}`
        : `mission executor Session failed: ${reason}; Session ${sessionId} could not be removed: ${cleanup}`, { reason })
    }
    const session = this.ctx.sessions.get(sessionId)
    if (session === undefined) {
      throw new RemoteError('mission/session-failed', `mission executor Session ${sessionId} is not registered`, {
        reason: 'session-not-registered',
      })
    }
    // The mode's rights are recorded on the Session the moment it exists, so a
    // failure below still leaves the Session under the declared policy until
    // the failure path removes it.
    setSandboxMode(session, this.resolved.executor.sandboxMode)
    this.executorGrants.set(sessionId, (this.resolved.executor.writableRoots ?? [])
      .map(root => this.ctx.sandboxPolicy.registerWritableRoot(session, root)))
    const ownTickets = tickets.filter(ticket => ticket.application === application.name)
    try {
      await this.deliverPrompt(
        sessionId,
        executorPrompt(task, application, checkout, ownTickets),
        'executor',
      )
    } catch (error: unknown) {
      // A Session that never received its prompt has no owner and no way into
      // the Mission, so it is removed with its grants instead of lingering.
      this.releaseExecutorLifetime(sessionId)
      const cleanup = await controller.delete({ sessionId }).then(
        () => undefined,
        (failure: unknown) => messageOf(failure),
      )
      if (cleanup !== undefined) {
        this.ctx.logger.warn(`mission: executor Session ${sessionId} could not be removed: ${cleanup}`)
      }
      throw error
    }
    this.executorMissions.set(sessionId, id)
    this.armDurationLimit(sessionId, startedAt)
    return {
      application: application.name,
      session: sessionId,
      branch: checkout.branch,
      worktree: checkout.path,
      baseCommit: checkout.baseCommit,
      startedAt,
      status: 'running',
    }
  }

  /** The policy executor actions run under: the configured mode and writable roots. */
  private executorPolicy(): SessionCheckoutPolicy {
    return {
      mode: this.resolved.executor.sandboxMode,
      ...this.resolved.executor.writableRoots === undefined
        ? {}
        : { writableRoots: this.resolved.executor.writableRoots },
    }
  }

  /**
   * Remove what a failed spawn created: its Sessions, grants, and checkouts.
   * The branches and the Mission branch stay.
   * @param id - Mission whose record was never written.
   * @param executors - rows of the executors this call started.
   * @param checkouts - checkouts this call allocated.
   */
  private async abandonExecutors(
    id: MissionId,
    executors: readonly MissionExecutor[],
    checkouts: readonly SessionCheckout[],
  ): Promise<void> {
    for (const executor of [...executors].reverse()) {
      const sessionId = executor.session
      this.releaseExecutorLifetime(sessionId)
      const cleanup = await this.ctx.sessionController.delete({ sessionId }).then(
        () => undefined,
        (failure: unknown) => messageOf(failure),
      )
      if (cleanup !== undefined) {
        this.ctx.logger.warn(`mission: executor Session ${sessionId} of ${id} could not be removed: ${cleanup}`)
      }
    }
    for (const checkout of [...checkouts].reverse()) {
      const failure = await this.ctx.worktrees.releaseSessionCheckout({
        path: checkout.path,
        branch: checkout.branch,
        baseCommit: checkout.baseCommit,
        repositoryRoot: checkout.repositoryRoot,
        policy: this.executorPolicy(),
      }).then(
        () => undefined,
        (error: unknown) => messageOf(error),
      )
      if (failure !== undefined) {
        this.ctx.logger.warn(`mission: executor checkout ${checkout.path} of ${id} could not be released: ${failure}`)
      }
    }
  }

  /** Drop every runtime grant, timer, and limit registration of one executor Session. */
  private releaseExecutorLifetime(sessionId: SessionId): void {
    this.executorTimers.get(sessionId)?.()
    this.executorTimers.delete(sessionId)
    for (const dispose of this.executorGrants.get(sessionId) ?? []) dispose()
    this.executorGrants.delete(sessionId)
    this.executorMissions.delete(sessionId)
  }

  /**
   * Arm the configured duration limit of one executor Session.
   * @param sessionId - executor Session the limit covers.
   * @param startedAt - start of the executor's clock.
   */
  private armDurationLimit(sessionId: SessionId, startedAt: number): void {
    const maxMinutes = this.resolved.executor.maxMinutes
    if (maxMinutes === undefined) return
    const deadline = startedAt + maxMinutes * 60_000
    const arm = (): void => {
      const delay = Math.min(Math.max(deadline - Date.now(), 0), MAX_TIMER_DELAY_MS)
      const timer = setTimeout(() => {
        if (Date.now() < deadline) {
          arm()
          return
        }
        this.executorTimers.delete(sessionId)
        void this.stall(sessionId, `duration limit of ${maxMinutes} minute(s)`).catch((error: unknown) => {
          this.ctx.logger.warn(`mission: executor Session ${sessionId} duration limit failed: ${messageOf(error)}`)
        })
      }, delay)
      timer.unref()
      this.executorTimers.set(sessionId, () => { clearTimeout(timer) })
    }
    arm()
  }

  /**
   * Check the configured step limit of one executor Session on each committed event.
   * @param session - Session the event belongs to.
   */
  private checkStepLimit(session: Session): void {
    const maxSteps = this.resolved.executor.maxSteps
    if (maxSteps === undefined || !this.executorMissions.has(session.id)) return
    const stats = this.ctx.sessionProjections.snapshot(session, ['sessionStats']).values.sessionStats
    if (stats === undefined || stats.steps < maxSteps) return
    void this.stall(session.id, `step limit of ${maxSteps}`).catch((error: unknown) => {
      this.ctx.logger.warn(`mission: executor Session ${session.id} step limit failed: ${messageOf(error)}`)
    })
  }

  /**
   * Cancel one executor Session that spent its limit and mark it stalled.
   * @param sessionId - executor Session whose limit fired.
   * @param limit - the spent limit, for the log line.
   */
  private async stall(sessionId: SessionId, limit: string): Promise<void> {
    if (this.settling.has(sessionId)) return
    this.settling.add(sessionId)
    try {
      const domain = await this.ready
      const table = domain.table('missions')
      const owner = [...table.entries()].find(([, record]) =>
        (record.executors ?? []).some(row => row.session === sessionId && row.status === 'running'))
      // A settled or already stalled Session has nothing left to cancel.
      if (owner === undefined) return
      this.executorTimers.get(sessionId)?.()
      this.executorTimers.delete(sessionId)
      try {
        this.ctx.sessionController.cancel({ sessionId })
      } catch (error: unknown) {
        // A Session whose agent is already gone is still stalled: the limit
        // fired, and only the recorded mark can tell the operator why.
        this.ctx.logger.warn(`mission: executor Session ${sessionId} could not be cancelled: ${messageOf(error)}`)
      }
      this.ctx.logger.warn(`mission: executor Session ${sessionId} spent the ${limit} and is stalled`)
      await table.update(brandString<MissionId>(owner[0]), current => ({
        ...current,
        executors: (current.executors ?? []).map(row => row.session === sessionId && row.status === 'running'
          ? { ...row, status: 'stalled' as const }
          : row),
        updatedAt: Date.now(),
      }))
    } finally {
      this.settling.delete(sessionId)
    }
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
