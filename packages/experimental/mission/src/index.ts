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
import { MissionPreflightError, PREFLIGHT_CLOSED, validatePreflight } from './preflight.ts'
import { architectPrompt } from './prompt.ts'
import { missionDomain, type MissionRecord } from './spec.ts'
import { PREFLIGHT_FOREIGN_SESSION } from './preflight.ts'
import { missionPreflightTool } from './tool.ts'
import type {
  MissionApplication, MissionCreateRequest, MissionDetail, MissionId, MissionPreflight, MissionRoleRoute,
  MissionRouteChangeRequest, MissionSummary,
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
export { PREFLIGHT_TOOL_NAME, architectPrompt } from './prompt.ts'
export { missionPreflightTool, preflightFromArgs } from './tool.ts'
export type { PreflightRecorder } from './tool.ts'
export type {
  MissionApplication, MissionCreateRequest, MissionDetail, MissionEntryPoint, MissionId, MissionPhase,
  MissionPreflight, MissionReturnMark, MissionRoleRoute, MissionRouteChangeRequest,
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
    architectRoute: record.architectRoute ?? null,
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
    // That call also makes the route the deployment default, which a Mission
    // role pin must not do, so the previous default is restored afterwards.
    const previousDefault = this.ctx.agentDefaultModel.currentSelection()
    await this.ctx.sessionController.selectModel({
      sessionId: brandString<SessionId>(sessionId),
      provider: request.provider,
      model: request.model,
      ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
    })
    const route: MissionRoleRoute = {
      provider: request.provider,
      model: request.model,
      ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
    }
    try {
      await this.ctx.agentDefaultModel.saveSelection(previousDefault)
    } catch (error: unknown) {
      this.ctx.logger.warn(`mission: restored default model selection failed: ${messageOf(error)}`)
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
      architectRoute: {
        provider: this.resolved.roles.architect.provider,
        model: this.resolved.roles.architect.model,
        ...this.resolved.roles.architect.reasoningEffort === undefined
          ? {}
          : { reasoningEffort: this.resolved.roles.architect.reasoningEffort },
      },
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

  private async requireRecord(id: MissionId): Promise<MissionRecord> {
    const record = (await this.ready).table('missions').get(id)
    if (record === undefined) {
      throw new RemoteError('mission/not-found', `mission "${id}" was not found`, { missionId: id })
    }
    return record
  }

  /** Create the architect Session and pin the configured route on it. */
  private async startArchitectSession(): Promise<SessionId> {
    const controller: SessionController = this.ctx.sessionController
    let sessionId: SessionId
    try {
      sessionId = (await controller.create({ cwd: this.resolved.repository })).sessionId
    } catch (error: unknown) {
      const reason = messageOf(error)
      throw new RemoteError('mission/session-failed', `mission architect Session could not be created: ${reason}`, { reason })
    }
    const route = this.resolved.roles.architect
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
        ? `mission architect Session failed: ${reason}`
        : `mission architect Session failed: ${reason}; Session ${sessionId} could not be removed: ${cleanup}`, { reason })
    }
    return sessionId
  }

  /** Deliver the architect prompt and require the durable acknowledgement. */
  private async deliverArchitectPrompt(
    sessionId: SessionId,
    task: string,
    applications: readonly MissionApplication[],
  ): Promise<void> {
    const controller: SessionController = this.ctx.sessionController
    try {
      await controller.prompt({
        requestId: brandString<SessionRequestId>(`mission-prompt-${randomUUID()}`),
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: architectPrompt(task, applications) }],
      }, new AbortController().signal)
      const session = this.ctx.sessions.get(sessionId)
      if (session === undefined) throw new Error(`Session ${sessionId} is not registered in the Session store`)
      if (!await this.ctx.sessions.flush(session)) {
        throw new Error(`Session ${sessionId} did not acknowledge the durable flush`)
      }
    } catch (error: unknown) {
      const reason = messageOf(error)
      throw new RemoteError('mission/session-failed', `mission architect prompt was not delivered: ${reason}`, { reason })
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
