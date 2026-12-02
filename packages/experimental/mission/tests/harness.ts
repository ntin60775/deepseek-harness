/**
 * Mission service tests boot a real Cordis Context and a real domain facility
 * over an in-memory backend. Every harness owns a fresh temporary repository
 * with one existing directory per configured application, so configuration
 * resolution runs against the real filesystem instead of a mock.
 * @module
 */

import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import MissionService, { resolveMissionConfig } from '../src/index.ts'
import type {
  Config, MissionApplicationConfig, MissionRoute, ResolvedMissionApplication, ResolvedMissionConfig,
} from '../src/index.ts'
import {
  MemoryMediaPool, MemoryStorageBackend,
} from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

/** Application registry a default harness writes into every created Mission. */
const DEFAULT_APPLICATIONS: readonly MissionApplicationConfig[] = [
  { name: 'alpha', path: 'alpha' },
  { name: 'beta', path: 'beta', preset: 'ship' },
]

/** One distinct, schema-valid route per role. */
function route(role: string): MissionRoute {
  return { provider: 'test-provider', model: role, reasoningEffort: 'high' }
}

/** Options that replace part of the valid fixture a harness builds. */
export interface MissionHarnessOptions {
  /** Backend to reuse across a simulated restart; its medium and pool stay owned by the caller. */
  readonly backend?: MemoryStorageBackend
  /** Medium to open when the caller wants a fresh backend over the same stored records. */
  readonly pool?: MemoryMediaPool
  /** Repository root to reuse instead of a fresh temporary directory. */
  readonly repository?: string
  /** Application registry entries created under the repository. */
  readonly applications?: readonly MissionApplicationConfig[]
  /** Adjust the valid base configuration before the service validates it. */
  readonly configure?: (base: Config) => Config
}

/** Booted Mission service and the fixture around it. */
export interface MissionHarness {
  /** Context hosting the storage hub, domain facility, and service. */
  readonly ctx: Context
  /** Booted Mission service with its domain open. */
  readonly service: MissionService
  /** Repository root the configuration resolves against. */
  readonly repository: string
  /** Application registry after path resolution, as the service sees it. */
  readonly applications: readonly ResolvedMissionApplication[]
  /** Absolute root of each application directory this harness created, keyed by registry name. */
  readonly applicationRoots: Readonly<Record<string, string>>
  /** Configuration after every load-time check passed. */
  readonly config: ResolvedMissionConfig
  /** Medium the backend reads and writes; share it to reopen stored records. */
  readonly pool: MemoryMediaPool
  /** Backend serving the domain; reuse it to simulate a service restart. */
  readonly backend: MemoryStorageBackend
  /** Stop the service, close owned storage, and remove an owned repository. */
  dispose(): Promise<void>
}

/**
 * Boot a real storage hub, domain facility, and Mission service over a fresh
 * temporary repository.
 * @param options - Backend, repository, registry, or configuration overrides.
 * @returns the booted service and its fixture, plus the disposer.
 */
export async function missionHarness(options: MissionHarnessOptions = {}): Promise<MissionHarness> {
  const backend = options.backend ?? new MemoryStorageBackend(options.pool ?? new MemoryMediaPool())
  const ownsBackend = options.backend === undefined
  const providedRepository = options.repository
  const repository = providedRepository ?? await realpath(await mkdtemp(join(tmpdir(), 'dsh-mission-')))
  const ownsRepository = providedRepository === undefined
  const applications = options.applications ?? DEFAULT_APPLICATIONS
  const applicationRoots: Record<string, string> = {}
  if (ownsRepository) {
    for (const application of applications) {
      const root = resolve(repository, application.path)
      await mkdir(root, { recursive: true })
      applicationRoots[application.name] = await realpath(root)
    }
  }
  const base: Config = {
    repository,
    applications: applications.map(application => ({ ...application })),
    roles: {
      architect: route('architect'),
      lead: route('lead'),
      executor: route('executor'),
    },
    executor: { sandboxMode: 'danger-full-access' },
    validationPool: [route('validation-1'), route('validation-2'), route('validation-3')],
  }
  const requested = options.configure?.(base) ?? base
  const ctx = new Context()
  let disposed = false
  const dispose = async (): Promise<void> => {
    if (disposed) return
    disposed = true
    await ctx.fiber.dispose()
    if (ownsBackend) await backend.close()
    if (ownsRepository) await rm(repository, { recursive: true, force: true })
  }
  try {
    await ctx.plugin(Storage)
    ctx.effect(() => ctx.storage.backend.register('fixture', backend))
    const facility = new DomainFacility(ctx, { backend: 'fixture' })
    ctx.effect(() => {
      const unmount = ctx.storage.mount('domain', facility)
      ctx.provide('storageDomain', facility)
      return async () => {
        await facility.closeAll()
        unmount()
      }
    })
    const service = new MissionService(ctx, requested)
    await service[Service.init]()
    const config = resolveMissionConfig(requested)
    return {
      ctx,
      service,
      repository,
      applications: config.applications,
      applicationRoots,
      config,
      pool: backend.pool,
      backend,
      dispose,
    }
  } catch (error) {
    await dispose()
    throw error
  }
}
