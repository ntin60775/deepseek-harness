/**
 * Mission mode configuration: the repository and application registry every
 * Mission is opened against, the role routes, the executor policy, and the
 * projection-validation pool. Shape checks stay in the schema; filesystem and
 * cross-field checks run once at load through {@link resolveMissionConfig}.
 * @module @deepseek-ai/dsh-mission/src/config
 */

import { existsSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import type { Volatile } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { SandboxMode } from '@deepseek-ai/dsh-sandbox'
import z from '@deepseek-ai/schemastery'

/** One model route a mode role or the projection-validation pool runs on. */
export interface MissionRoute {
  /** LLM provider id. */
  provider: string
  /** Model id inside that provider. */
  model: string
  /** Reasoning effort id the route selects; absent for models without effort tiers. */
  reasoningEffort?: string
}

/** Registry entry declaring one application the mode may change. */
export interface MissionApplicationConfig {
  /** Registry name, unique inside the configuration. */
  name: string
  /** Repository-relative or absolute path of the application root. */
  path: string
  /** Agent preset the application's executor Session runs; the mode default when absent. */
  preset?: string
}

/** Policy the mode writes into every executor Session and its checkout. */
export interface MissionExecutorConfig {
  /** Sandbox mode recorded on the executor Session and used for its checkout. */
  sandboxMode: SandboxMode
  /** Step limit the Mission domain enforces; unlimited when absent. */
  maxSteps?: number
  /** Duration limit in minutes the Mission domain enforces; unlimited when absent. */
  maxMinutes?: number
  /** Extra writable roots recorded on the executor Session, such as a dependency store outside the checkout. */
  writableRoots?: readonly string[]
  /**
   * Argv commands that prepare each fresh checkout, run in order before its
   * Session starts; the deployment names its package manager here.
   */
  bootstrap?: readonly (readonly string[])[]
}

/** Roles the mode spawns, each pinned to one route. */
export interface MissionRoles {
  /** Verdict and design role. */
  architect: MissionRoute
  /** Slicing and merge-driving role. */
  lead: MissionRoute
  /** One Session per application. */
  executor: MissionRoute
}

/** Mission mode configuration as a profile patch carries it. */
export interface MissionConfigValues {
  /** Absolute repository root every application path resolves against. */
  readonly repository: string
  /** Application registry the Mission slice is chosen from. */
  readonly applications: readonly MissionApplicationConfig[]
  /** Route per mode role. */
  readonly roles: MissionRoles
  /** Executor policy. */
  readonly executor: MissionExecutorConfig
  /** Projection-validation pool: exactly three distinct routes. */
  readonly validationPool: readonly MissionRoute[]
}

/**
 * Mission mode configuration as the running Loader hands it to the service.
 *
 * Every group is a settings field, so the row's Configure page can edit it
 * without remounting the plugin; the service resolves the values once at load.
 */
export interface Config {
  /** Absolute repository root every application path resolves against. */
  readonly repository: Volatile<string>
  /** Application registry the Mission slice is chosen from. */
  readonly applications: Volatile<readonly MissionApplicationConfig[]>
  /** Route per mode role. */
  readonly roles: Volatile<MissionRoles>
  /** Executor policy. */
  readonly executor: Volatile<MissionExecutorConfig>
  /** Projection-validation pool: exactly three distinct routes. */
  readonly validationPool: Volatile<readonly MissionRoute[]>
}

/** Registry entry with its application root resolved to an absolute existing path. */
export interface ResolvedMissionApplication extends MissionApplicationConfig {
  /** Absolute application root. */
  path: string
}

/** Executor policy after resolution: both list fields are present, empty when unset. */
export interface ResolvedMissionExecutorConfig extends MissionExecutorConfig {
  /** Absolute existing writable roots, empty when the deployment names none. */
  readonly writableRoots: readonly string[]
  /** Checkout bootstrap commands, empty when the deployment names none. */
  readonly bootstrap: readonly (readonly string[])[]
}

/** Configuration after every load-time check passed. */
export interface ResolvedMissionConfig extends MissionConfigValues {
  /** Absolute repository root. */
  readonly repository: string
  /** Registry entries with absolute, existing, contained application roots. */
  readonly applications: ResolvedMissionApplication[]
  /** Executor policy with the resolved writable roots and bootstrap list. */
  readonly executor: ResolvedMissionExecutorConfig
}

/** Named load-time configuration failure. */
export type MissionConfigErrorCode =
  | 'mission/config/repository-not-absolute'
  | 'mission/config/repository-missing'
  | 'mission/config/application-duplicate'
  | 'mission/config/application-path-missing'
  | 'mission/config/application-outside-repository'
  | 'mission/config/validation-pool-size'
  | 'mission/config/validation-pool-duplicate'
  | 'mission/config/writable-root-invalid'

/** Rejection of a Mission configuration the mode cannot run under. */
export class MissionConfigError extends HarnessError {
  override readonly code: MissionConfigErrorCode

  /**
   * @param code - stable failure kind the loader report names.
   * @param message - complete, actionable description of the rejected value.
   */
  constructor(code: MissionConfigErrorCode, message: string) {
    super(`[${code}] ${message}`, code)
    this.code = code
  }
}

/** Validated Mission mode configuration schema; every group is a settings field. */
export const Config: z<MissionConfigValues, Config> = z.object({
  repository: z.string().min(1).required().volatile(),
  applications: z.array(z.object({
    name: z.string().min(1).required(),
    path: z.string().min(1).required(),
    preset: z.string().min(1),
  })).min(1).required().volatile(),
  roles: z.object({
    architect: z.object({
      provider: z.string().min(1).required(),
      model: z.string().min(1).required(),
      reasoningEffort: z.string().min(1),
    }).required(),
    lead: z.object({
      provider: z.string().min(1).required(),
      model: z.string().min(1).required(),
      reasoningEffort: z.string().min(1),
    }).required(),
    executor: z.object({
      provider: z.string().min(1).required(),
      model: z.string().min(1).required(),
      reasoningEffort: z.string().min(1),
    }).required(),
  }).required().volatile(),
  executor: z.object({
    sandboxMode: z.union(['read-only', 'workspace-write', 'danger-full-access'] as const).required(),
    maxSteps: z.natural().min(1),
    maxMinutes: z.natural().min(1),
    writableRoots: z.array(z.string().min(1)),
    bootstrap: z.array(z.array(z.string().min(1)).min(1)),
  }).required().volatile(),
  validationPool: z.array(z.object({
    provider: z.string().min(1).required(),
    model: z.string().min(1).required(),
    reasoningEffort: z.string().min(1),
  })).min(1).required().volatile(),
}) as z<MissionConfigValues, Config>

/** Route identity used to detect duplicates in the validation pool. */
function routeIdentity(route: MissionRoute): string {
  return `${route.provider}/${route.model}#${route.reasoningEffort ?? ''}`
}

/**
 * Whether a resolved application path stays inside the repository root.
 * @param repository - absolute repository root.
 * @param applicationPath - absolute application path.
 * @returns true when the path is the repository or lies below it.
 */
function isInside(repository: string, applicationPath: string): boolean {
  const path = relative(repository, applicationPath)
  return path === '' || (!path.startsWith('..') && !isAbsolute(path))
}

/**
 * Validate every filesystem and cross-field rule the schema cannot express and
 * resolve application paths against the repository root.
 * @param config - configuration accepted by the schema.
 * @returns the configuration with absolute, existing, contained application roots.
 * @throws MissionConfigError naming the rejected field and the rule it broke.
 */
export function resolveMissionConfig(config: MissionConfigValues): ResolvedMissionConfig {
  if (!isAbsolute(config.repository)) {
    throw new MissionConfigError(
      'mission/config/repository-not-absolute',
      `mission repository must be an absolute path, got "${config.repository}"`,
    )
  }
  const repository = resolve(config.repository)
  if (!existsSync(repository) || !statSync(repository).isDirectory()) {
    throw new MissionConfigError(
      'mission/config/repository-missing',
      `mission repository "${repository}" does not exist or is not a directory`,
    )
  }
  const names = new Set<string>()
  const applications = config.applications.map((application): ResolvedMissionApplication => {
    if (names.has(application.name)) {
      throw new MissionConfigError(
        'mission/config/application-duplicate',
        `mission application "${application.name}" is declared more than once`,
      )
    }
    names.add(application.name)
    const applicationPath = resolve(repository, application.path)
    if (!existsSync(applicationPath) || !statSync(applicationPath).isDirectory()) {
      throw new MissionConfigError(
        'mission/config/application-path-missing',
        `mission application "${application.name}" path "${applicationPath}" does not exist or is not a directory`,
      )
    }
    if (!isInside(repository, applicationPath)) {
      throw new MissionConfigError(
        'mission/config/application-outside-repository',
        `mission application "${application.name}" path "${applicationPath}" is outside repository "${repository}"`,
      )
    }
    return { ...application, path: applicationPath }
  })
  if (config.validationPool.length !== 3) {
    throw new MissionConfigError(
      'mission/config/validation-pool-size',
      `mission validation pool must hold exactly three routes, got ${config.validationPool.length}`,
    )
  }
  const routes = new Set(config.validationPool.map(routeIdentity))
  if (routes.size !== config.validationPool.length) {
    throw new MissionConfigError(
      'mission/config/validation-pool-duplicate',
      `mission validation pool routes must be distinct, got ${[...routes].join(', ')}`,
    )
  }
  const writableRoots = (config.executor.writableRoots ?? []).map((root) => {
    const absolute = resolve(root)
    if (!isAbsolute(root) || !existsSync(absolute) || !statSync(absolute).isDirectory()) {
      throw new MissionConfigError(
        'mission/config/writable-root-invalid',
        `mission executor writable root "${root}" must be an absolute existing directory`,
      )
    }
    return absolute
  })
  return {
    repository,
    applications,
    roles: config.roles,
    executor: {
      ...config.executor,
      writableRoots,
      bootstrap: config.executor.bootstrap ?? [],
    },
    validationPool: config.validationPool.map(route => ({ ...route })),
  }
}
