/**
 * Mission mode host half: the durable Mission domain behind the Missions page,
 * opened once per process and read with a single table pass.
 *
 * The service owns record persistence, application-registry snapshots, and the
 * Typert Remote namespace `mission`. Role Sessions, worktrees, merges, and
 * ticket files belong to later slices; this one stores what the page lists.
 * @module @deepseek-ai/dsh-mission
 */

import { randomUUID } from 'node:crypto'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type { MissionId } from './types.ts'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { brandString } from '@deepseek-ai/dsh-brand'
import { Config, resolveMissionConfig, type ResolvedMissionConfig } from './config.ts'
import { missionDomain, type MissionRecord } from './spec.ts'
import type { MissionCreateRequest, MissionSummary } from './types.ts'

export { Config, MissionConfigError, resolveMissionConfig } from './config.ts'
export type {
  Config as MissionConfig, MissionApplicationConfig, MissionConfigErrorCode, MissionExecutorConfig,
  MissionRoles, MissionRoute, ResolvedMissionApplication, ResolvedMissionConfig,
} from './config.ts'
export { missionDomain, missionRecordSchema } from './spec.ts'
export type { MissionRecord } from './spec.ts'
export { MISSION_PHASES, MISSION_TICKET_STATUSES } from './phases.ts'
export type {
  MissionApplication, MissionCreateRequest, MissionId, MissionPhase, MissionReturnMark, MissionSessionIds,
  MissionSummary, MissionTicketIndex, MissionTicketStatus,
} from './types.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A create call carried no title or no task text. */
    'mission/input-invalid': { readonly field: 'title' | 'task' }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Opt-in Mission mode: durable Mission records and the list/create Remote namespace. */
    mission: MissionService
  }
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

/** Mission mode host service: opens the domain once and serves the page's list and create calls. */
export class MissionService extends TypertRemoteService {
  static inject = ['storageDomain']

  static Config: typeof Config = Config

  private readonly resolved: ResolvedMissionConfig
  private readonly ready: Promise<Domain<typeof missionDomain>>

  /**
   * @param ctx - Host services owning the storage domain facility.
   * @param config - Mission mode configuration, validated here before the domain opens.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'mission')
    this.resolved = resolveMissionConfig(config)
    this.ready = this.openDomain()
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
   * Store one Mission in the design phase against the configured application registry.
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
    const now = Date.now()
    const record: MissionRecord = {
      title,
      task,
      phase: 'design',
      applications: this.resolved.applications.map(application => ({
        name: application.name,
        path: application.path,
        ...application.preset === undefined ? {} : { preset: application.preset },
      })),
      tickets: [],
      sessions: { executors: [] },
      applicationBranches: {},
      marks: {},
      createdAt: now,
      updatedAt: now,
    }
    await (await this.ready).table('missions').put(id, record)
    return toSummary(id, record)
  }

  private openDomain(): Promise<Domain<typeof missionDomain>> {
    return this.ctx.storageDomain.open(missionDomain).then((domain) => {
      this.ctx.effect(() => () => domain.close(), 'mission.domainClose')
      return domain
    })
  }
}

export default MissionService
