/**
 * Mission service tests boot a real Cordis Context, a real domain facility over
 * an in-memory backend, a real Session store, the production Session
 * Controller, and the worktree runtime over a fresh Git repository with one
 * existing directory per configured application, so configuration resolution,
 * session-checkout allocation, and Session spawn run against the real
 * filesystem instead of a mock.
 *
 * The Agent factory is the one deliberate fixture: it builds the same
 * Session-backed `AgentModel` the production loop uses, but no loop driver
 * runs, so a delivered prompt is written into the Session log directly.
 * @module
 */

import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { Context, Service } from '@deepseek-ai/cordis'
import AgentRegistry, { AgentModel, modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { JsonlSessionPersistence } from '@deepseek-ai/dsh-session-persistence-jsonl'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import DeepSeekAuth from '@deepseek-ai/dsh-deepseek-auth'
import * as LlmDeepSeek from '@deepseek-ai/dsh-llm-deepseek-api-key'
import type {
  Agent, AgentFactory, AgentHandle, AgentOptions, Inbox, InboxTarget, ModelSelectionProjectionState,
} from '@deepseek-ai/dsh-agent'
import AgentDefaultModelConfig from '@deepseek-ai/dsh-agent-default-model'
import SessionController from '@deepseek-ai/dsh-api-session-controller'
import { brandString } from '@deepseek-ai/dsh-brand'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import SandboxProvider from '@deepseek-ai/dsh-sandbox'
import type { ConfinedArgv, SandboxMode, SandboxPolicy } from '@deepseek-ai/dsh-sandbox'
import SandboxPolicyService from '@deepseek-ai/dsh-sandbox-policy'
import LocalSandbox from '@deepseek-ai/dsh-sandbox-local'
import LocalSubprocessRuntime from '@deepseek-ai/dsh-subprocess-local'
import WorkingDirectoryService from '@deepseek-ai/dsh-working-directory'
import WorktreeService from '@deepseek-ai/dsh-experimental-worktree'
import {
  apply as sessionStatsApply, inject as sessionStatsInject, name as sessionStatsName,
} from '@deepseek-ai/dsh-session-stats'
import LlmRuntime, { LlmAdapter } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions, LlmModelInfo, LlmResolvedModelInfo, MessageId, ReasoningEffortId, StreamChunk, UserMessage,
} from '@deepseek-ai/dsh-llm'
import Storage from '@deepseek-ai/dsh-storage'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import type { CreateAgentOptions } from '@deepseek-ai/dsh-agent'
import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import SessionProjectionRegistry, { type ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import SessionQueryEngine from '@deepseek-ai/dsh-session-query'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import MissionService from '../src/index.ts'
import { missionRecordSchema, type MissionRecord } from '../src/spec.ts'
import { resolveMissionConfig } from '../src/config.ts'
import type {
  MissionConfigValues, MissionApplicationConfig, MissionRoute, ResolvedMissionApplication, ResolvedMissionConfig,
} from '../src/config.ts'
import type { MissionId } from '../src/types.ts'
import {
  MemoryMediaPool, MemoryStorageBackend,
} from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

const execute = promisify(execFile)

/**
 * Run one Git command in a test repository.
 * @param cwd - repository directory.
 * @param args - Git arguments.
 * @returns trimmed stdout.
 */
export async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await execute('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd,
    env: {
      ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '', GIT_CONFIG_PARAMETERS: '', GIT_CONFIG_COUNT: '0',
      GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined,
    },
  })
  return result.stdout.trim()
}

/** Sandbox provider of an unconfined fixture; any confinement request fails the test. */
class UnusedSandbox extends SandboxProvider {
  async confine(_argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    throw new Error('unexpected confinement in a danger-full-access fixture')
  }
}

/** Application registry a default harness writes into every created Mission. */
const DEFAULT_APPLICATIONS: readonly MissionApplicationConfig[] = [
  { name: 'alpha', path: 'alpha' },
  { name: 'beta', path: 'beta', preset: 'ship' },
]

/** One distinct, schema-valid route per role; an omitted effort models a model without effort tiers. */
function route(role: string, reasoningEffort: string | undefined = 'high'): MissionRoute {
  return {
    provider: 'test-provider',
    model: role,
    ...reasoningEffort === undefined ? {} : { reasoningEffort },
  }
}

/** Provider route the test LLM adapter serves. */
const TEST_PROVIDER = 'test-provider'

/** Model catalog the test LLM adapter advertises for the configured routes. */
const TEST_MODELS: readonly LlmModelInfo[] = [
  ...['architect', 'lead', 'executor', 'validation-1', 'validation-2', 'validation-3', 'default-model'].map(model => ({
    provider: TEST_PROVIDER,
    id: model,
    name: model,
  })),
]

/**
 * Test LLM routing: advertises the models the Mission configuration names and
 * accepts every reasoning effort the configuration selects.
 */
class TestLlmAdapter extends LlmAdapter {
  override providerInfo(provider: string): { id: string; name: string } {
    return { id: provider, name: provider }
  }

  override listModels(): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(TEST_MODELS)
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return Promise.resolve({
      provider,
      id: model,
      name: model,
      reasoning: { efforts: [{ id: brandString<ReasoningEffortId>('high'), name: 'High' }] },
    })
  }

  override async *stream(_options: GenerateOptions): AsyncIterable<StreamChunk> {
    // The Mission tests never issue a model request.
  }
}

/** Default model selection the controller reads for Agents without a recorded route. */
class TestDefaultModel extends AgentDefaultModelConfig {
  constructor(ctx: Context) {
    super(ctx, {
      provider: { get: () => TEST_PROVIDER },
      model: { get: () => 'default-model' },
      reasoningEffort: { get: () => undefined },
    })
  }
}

/** Concrete Session query for tests that exercise corpus and point reads only. */
class TestSessionQuery extends SessionQueryEngine {
  override searchSessions(): Promise<never> {
    return Promise.reject(new Error('session search is not configured in this test'))
  }

  override searchEvents(): Promise<never> {
    return Promise.reject(new Error('event search is not configured in this test'))
  }

  initialize(): Promise<void> {
    return this[Service.init]()
  }
}

/** Production controller with its protected initialization exposed to the harness. */
class TestSessionController extends SessionController {
  initialize(): Promise<void> {
    return this[Service.init]()
  }
}

/** In-memory pending-input lists for a fixture Agent; no driver claims them. */
class TestInbox implements Inbox {
  private turn: UserMessage[] = []
  private step: UserMessage[] = []

  get nextTurn(): readonly UserMessage[] {
    return this.turn
  }

  get nextStep(): readonly UserMessage[] {
    return this.step
  }

  clear(): void {
    this.step = []
    this.turn = []
  }

  append(target: InboxTarget, message: UserMessage): void {
    this.list(target).push(message)
  }

  prepend(target: InboxTarget, message: UserMessage): void {
    this.list(target).unshift(message)
  }

  replace(messageId: MessageId, message: UserMessage): boolean {
    for (const list of [this.turn, this.step]) {
      const index = list.findIndex(candidate => candidate.id === messageId)
      if (index >= 0) {
        list[index] = message
        return true
      }
    }
    return false
  }

  remove(messageId: MessageId): boolean {
    const turn = this.turn.filter(message => message.id !== messageId)
    const step = this.step.filter(message => message.id !== messageId)
    const removed = turn.length !== this.turn.length || step.length !== this.step.length
    this.turn = turn
    this.step = step
    return removed
  }

  splice(target: InboxTarget, start: number, deleteCount: number, inserted: UserMessage[]): UserMessage[] {
    return this.list(target).splice(start, deleteCount, ...inserted)
  }

  private list(target: InboxTarget): UserMessage[] {
    return target === 'next-turn' ? this.turn : this.step
  }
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
  readonly configure?: (base: MissionConfigValues) => MissionConfigValues
  /** Agent presets the fake roster resolves by name; the roster accepts any name it lists. */
  readonly presets?: readonly string[]
  /**
   * Run the production Agent loop behind the real `deepseek-official` provider
   * instead of the fixture factory, so a delivered role prompt reaches a model.
   * The caller supplies an API key through the environment; every other suite
   * keeps the keyless fixture.
   */
  readonly liveModel?: boolean
}

/** Settings service double recording the Mission entry's generated-page policy. */
export class SettingsConfigureSpy {
  /** Arguments of every `settings.configure` call, in order. */
  readonly calls: unknown[][] = []

  /**
   * Record one generated-page policy request.
   * @param args - the presentation and the owning fiber.
   * @returns the disposer the settings effect receives.
   */
  readonly configure = (...args: unknown[]): (() => void) => {
    this.calls.push(args)
    return () => {}
  }
}

/** Booted Mission service and the fixture around it. */
export interface MissionHarness {
  /** Context hosting storage, Session, tool, and controller services. */
  readonly ctx: Context
  /** Booted Mission service with its domain open. */
  readonly service: MissionService
  /** Production Session Controller the service calls. */
  readonly sessionController: SessionController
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
  /** Worktree runtime the Mission service allocates executors' checkouts with. */
  readonly worktrees: WorktreeService
  /** Sandbox provider of the fixture: unconfined or the local confinement backend. */
  readonly sandbox: SandboxProvider
  /** Settings service double the Mission entry configures. */
  readonly settings: SettingsConfigureSpy
  /** One stored record read back through the durable schema. */
  readRecord(id: MissionId): MissionRecord
  /** Live Sessions of every kind, in creation order. */
  liveSessions(): readonly Session[]
  /** Sessions the fixture Workspace registry archived, in archive order. */
  archivedSessions(): readonly SessionId[]
  /** Immutable events of one live Session at its current cut. */
  sessionEvents(id: SessionId): Promise<readonly SessionEvent[]>
  /** Stop the service, close owned storage, and remove an owned repository. */
  dispose(): Promise<void>
}

/**
 * Boot a real storage hub, domain facility, Session stack, and Mission service
 * over a fresh temporary repository.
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
    await git(repository, 'init', '-b', 'main')
    await git(repository, 'config', 'core.autocrlf', 'false')
    await git(repository, 'config', 'user.name', 'Mission fixture')
    await git(repository, 'config', 'user.email', 'mission@example.invalid')
    await git(repository, 'config', 'commit.gpgSign', 'false')
    await writeFile(join(repository, 'tracked.txt'), 'initial\n')
    await git(repository, 'add', 'tracked.txt')
    await git(repository, 'commit', '-m', 'initial')
  }
  const base: MissionConfigValues = {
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
  const executorMode: SandboxMode = requested.executor.sandboxMode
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
    await ctx.plugin(SessionStore)
    await ctx.plugin(PersistedSessionDataService)
    // A durability participant makes the Session store acknowledge a flush; the
    // Mission service treats an unacknowledged flush as a failed delivery.
    ctx.on('session/flush', () => undefined)
    // The production Agent loop takes a write handle per Session, so the
    // fixture uses the shipped JSONL backend inside its own repository.
    await ctx.plugin(JsonlSessionPersistence, { root: join(repository, '.sessions'), compression: 'none' })
    const archived: SessionId[] = []
    ctx.provide('workspaceRegistry', {
      get archivedSessionIds(): readonly SessionId[] {
        return archived
      },
      archiveSession: async (sessionId: SessionId) => { archived.push(sessionId) },
      forgetSession: async () => {},
    } as never)
    // The state controller reads pending approvals and input-request events
    // from the gateway; no interaction domain is composed in these tests.
    ctx.provide('typertGateway', { getPendingRemoteEvents: () => [] } as never)
    await ctx.plugin(LlmRuntime)
    ctx.llm.registerAdapter([TEST_PROVIDER], new TestLlmAdapter())
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin({
      name: sessionStatsName,
      inject: sessionStatsInject,
      apply: sessionStatsApply,
    })
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    new TypertRegistry(ctx)
    new TestDefaultModel(ctx)
    if (options.presets !== undefined) {
      const known = new Set(options.presets)
      const presetForSession = new Map<SessionId, string>()
      ctx.provide('agentPresets', {
        defaultId: options.presets[0],
        presetForSession: (session: Session) => presetForSession.get(session.id),
        resolve: (id?: string) => Promise.resolve({ id: id ?? options.presets?.[0] ?? '' }),
        mount: (_agentCtx: Context, id: string) => {
          /* v8 ignore next -- test fixtures always name presets the fake roster lists */
          if (!known.has(id)) throw new Error(`unknown preset ${id}`)
          return Promise.resolve({ id })
        },
        select: async (agent: Agent, agentPreset: string) => {
          presetForSession.set(agent.id, agentPreset)
          agent.session.append('agent-preset/selected', { agentPreset })
          return agentPreset
        },
      } as never)
    }
    await new TestSessionQuery(ctx).initialize()
    ctx.provide('attachments', {
      imageLimits: {
        maxImageBytes: 5 * 1024 * 1024,
        maxImagesPerMessage: 20,
        maxMessageImageBytes: 100 * 1024 * 1024,
        maxImagePixels: 40_000_000,
        maxImageDimension: 2000,
        mediaTypes: ['image/png'],
      },
      admitPromptContent: async (content: readonly unknown[]) => content,
    } as never)
    ctx.provide('fileUploads', {
      registerAgentResolver: () => () => {},
      resolve: () => undefined,
      bindPrompt: () => ({ commit: () => {}, [Symbol.dispose]: () => {} }),
      retirePrompt: () => {},
    } as never)
    await ctx.plugin(LocalFileSystem, { cwd: repository })
    await ctx.plugin(LocalSubprocessRuntime)
    await ctx.plugin(executorMode === 'danger-full-access' ? UnusedSandbox : LocalSandbox)
    await ctx.plugin(SandboxPolicyService, { mode: executorMode, workspaceRoot: repository })
    await ctx.plugin(WorkingDirectoryService)
    await ctx.plugin(WorktreeService, {})
    await ctx.plugin(NativeToolExecutor)
    if (options.liveModel === true) {
      await ctx.plugin(DeepSeekAuth)
      await ctx.plugin(LlmDeepSeek, { retryPolicy: { mode: 'normal', maxRetries: 0 } })
      await ctx.plugin(AgentLoop, { agents: [] })
    } else {
      const modelSelection = await ctx.sessionProjections.register(modelSelectionProjectionDefinition)
      ctx.agents.setFactory(missionAgentFactory(ctx, modelSelection))
    }
    const sessionController = new TestSessionController(ctx, {})
    await sessionController.initialize()
    // The Mission entry declares five volatile groups and replaces the
    // generated settings page; the fixture records that declaration.
    const settings = new SettingsConfigureSpy()
    ctx.provide('settings', settings as never)
    // The Loader hands the service the schema's output, where each group is a
    // volatile settings reference; the fixture composes the same shape.
    const service = new MissionService(ctx, MissionService.Config(requested))
    await service[Service.init]()
    const config = resolveMissionConfig(requested)
    return {
      ctx,
      service,
      sessionController,
      repository,
      applications: config.applications,
      applicationRoots,
      config,
      worktrees: ctx.worktrees,
      sandbox: ctx.sandbox,
      settings,
      pool: backend.pool,
      backend,
      readRecord: id => missionRecordSchema.parse(
        ctx.storageDomain.get('mission')?.table('missions').get(id),
      ),
      liveSessions: () => ctx.sessions.list(),
      archivedSessions: () => [...archived],
      sessionEvents: async (id) => {
        using observation = await ctx.sessionQuery.observeSession(id)
        return [...observation.events]
      },
      dispose,
    }
  } catch (error) {
    await dispose()
    throw error
  }
}

/**
 * Build the Agent factory that publishes one Session-backed Agent per create
 * call. Setup runs before Agent registration; a setup throw detaches the
 * entered Session and rethrows the same error, as the production factory does.
 * @param ctx - harness context owning Sessions and the Agent registry.
 * @param projection - the harness-wide model-selection handle every fixture Agent reads.
 * @returns the factory the registry delegates to.
 */
function missionAgentFactory(ctx: Context, projection: ProjectionHandle<ModelSelectionProjectionState>): AgentFactory {
  return {
    async createAgent(ownerCtx: Context, options: CreateAgentOptions): Promise<AgentHandle> {
      const data = await ctx.sessionData.create(options.sessionId, options.meta)
      const session = ctx.sessions.prepare(data, { mode: 'create' })
      // The handle owns the Session lifecycle so a controller delete really
      // removes the Session from the store, as the production factory does.
      const detachSession = ctx.sessions.enter(session)
      ctx.sessions.announce(session)
      const agentOptions: AgentOptions = options.agentOptions ?? {}
      const model = new AgentModel(() => projection.stateOf(session), session, agentOptions)
      const agent: Agent = {
        id: session.id,
        session,
        ctx: ownerCtx,
        options: agentOptions,
        model,
        inbox: new TestInbox(),
        status: 'idle',
        send: () => {},
        // No loop driver runs in these tests: the delivered prompt is the Session's user message.
        followup: (message) => { session.append('user/message', message, { surfaceOp: 'append' }) },
        steer: () => {},
        inject: (message) => { session.append('user/message', message, { surfaceOp: 'append' }) },
        cancel: () => {},
        whenIdle: () => Promise.resolve(),
        runMaintenance: <T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> => task(new AbortController().signal),
      }
      try {
        await options.setup?.(ownerCtx, agent)
      } catch (error) {
        // A failed setup must not leave a live Session the caller never
        // received a handle for; the production factory rolls back the same way.
        detachSession()
        throw error
      }
      const unregisterAgent = ctx.agents.register(agent)
      await unregisterAgent
      return {
        agent,
        dispose: async () => {
          await unregisterAgent()
          detachSession()
          await data.close()
        },
      }
    },
    resume: () => Promise.reject(new Error('the Mission test harness never resumes an Agent')),
    createFromData: () => Promise.reject(new Error('the Mission test harness never creates from data')),
  }
}
