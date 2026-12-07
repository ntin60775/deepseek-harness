/**
 * Staged Mission row settings over the Host's volatile configuration
 * namespace: the five config groups as an editable draft, the named refusals
 * that block a write, and the single fenced write that stores them.
 *
 * The draft keeps every route and application as text because the page edits
 * strings; {@link MissionSettingsForm.save} converts the draft into the
 * configuration the Host schema accepts before it writes anything.
 */

import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  MissionApplicationConfig, MissionConfigInput, MissionExecutorConfig, MissionRoles, MissionRoute,
} from '@deepseek-ai/dsh-mission'
import type { SettingsFormPathOp, SettingsFormScope, SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MissionPageKey } from './locales.ts'

/** Sandbox mode the executor policy records. */
export type MissionSandboxMode = MissionExecutorConfig['sandboxMode']

/** One route as the page edits it: every field is a string. */
export interface MissionRouteDraft {
  /** LLM provider id. */
  provider: string
  /** Model id inside that provider. */
  model: string
  /** Reasoning effort id; empty when the model declares no tiers. */
  effort: string
}

/** One application as the page edits it. */
export interface MissionApplicationDraft {
  /** Registry name. */
  name: string
  /** Repository-relative or absolute application root. */
  path: string
  /** Agent preset id; empty selects the mode default. */
  preset: string
}

/** Executor policy as the page edits it. */
export interface MissionExecutorDraft {
  /** Sandbox mode recorded on every executor Session. */
  sandboxMode: MissionSandboxMode
  /** Step limit text; empty means unlimited. */
  maxSteps: string
  /** Duration limit text in minutes; empty means unlimited. */
  maxMinutes: string
  /** Extra writable roots, one path per line. */
  writableRoots: string
  /** Checkout bootstrap commands, one argv command per line. */
  bootstrap: string
}

/** The five configuration groups as one editable draft. */
export interface MissionSettingsDraft {
  /** Absolute repository root. */
  repository: string
  /** Application registry. */
  applications: MissionApplicationDraft[]
  /** Route per mode role. */
  roles: Record<MissionRoleName, MissionRouteDraft>
  /** Executor policy. */
  executor: MissionExecutorDraft
  /** Projection-validation routes. */
  validationPool: MissionRouteDraft[]
}

/** Roles a Mission spawns. */
export type MissionRoleName = keyof MissionRoles

/** Fields of one route row. */
export type MissionRouteField = 'provider' | 'model' | 'effort'

/** Fields of one application row. */
export type MissionApplicationField = 'name' | 'path' | 'preset'

/** Fields of the executor policy. */
export type MissionExecutorField = 'sandboxMode' | 'maxSteps' | 'maxMinutes' | 'writableRoots' | 'bootstrap'

/** A refusal the page names before it writes the profile. */
export interface MissionSettingsError {
  /** Dictionary key naming the rejected value. */
  readonly key: MissionSettingsErrorKey
  /** Values the named message interpolates, such as the overlapping applications. */
  readonly params?: Readonly<Record<string, string>>
}

/** Copy keys the configuration refusals use. */
export type MissionSettingsErrorKey = Extract<MissionPageKey, `settings.error.${string}`>

/** Agent-preset roster the application rows validate against. */
export interface MissionPresetState {
  /** Whether the roster is still unread, loading, ready, or failed to read. */
  readonly status: 'idle' | 'loading' | 'ready' | 'failed'
  /** Preset ids the roster lists. */
  readonly ids: readonly string[]
}

/** Everything the configuration page renders. */
export interface MissionSettingsState extends SettingsFormShell {
  /** Current draft; seeded from the Host value until the first edit. */
  readonly draft: MissionSettingsDraft
  /** Named refusal of the last save attempt, or null when the draft is acceptable. */
  readonly error: MissionSettingsError | null
  /** Agent-preset roster the application rows offer and validate against. */
  readonly presets: MissionPresetState
}

/** Edits and actions the page invokes. */
export interface MissionSettingsActions {
  /** Read the agent-preset roster once; already-settled reads are not repeated. */
  loadPresets(): void
  /** Stage the repository text. */
  editRepository(text: string): void
  /** Stage one field of one application row. */
  editApplication(index: number, field: MissionApplicationField, text: string): void
  /** Append an empty application row. */
  addApplication(): void
  /** Remove one application row. */
  removeApplication(index: number): void
  /** Stage one field of one role route. */
  editRole(role: MissionRoleName, field: MissionRouteField, text: string): void
  /** Stage one text field of the executor policy. */
  editExecutor(field: Exclude<MissionExecutorField, 'sandboxMode'>, text: string): void
  /** Stage the sandbox mode the executor policy records. */
  setSandboxMode(mode: MissionSandboxMode): void
  /** Stage one field of one validation-pool row. */
  editPoolRoute(index: number, field: MissionRouteField, text: string): void
  /** Append an empty validation-pool row. */
  addPoolRoute(): void
  /** Remove one validation-pool row. */
  removePoolRoute(index: number): void
  /** Validate the draft and write the five groups; a refusal writes nothing. */
  save(): void
  /** Drop the draft and reseed it from the Host value. */
  discard(): void
}

/** Registration-side observable and actions the row page reads. */
export interface MissionSettingsInjected extends MissionSettingsActions {
  /** Staged draft and its shared form status. */
  hooks: { missionSettings: SnapshotStore<MissionSettingsState> }
}

/** One empty route draft. */
function emptyRoute(): MissionRouteDraft {
  return { provider: '', model: '', effort: '' }
}

/** The draft shown before the Host value arrives. */
function emptyDraft(): MissionSettingsDraft {
  return {
    repository: '',
    applications: [],
    roles: { architect: emptyRoute(), lead: emptyRoute(), executor: emptyRoute() },
    executor: { sandboxMode: 'workspace-write', maxSteps: '', maxMinutes: '', writableRoots: '', bootstrap: '' },
    validationPool: [],
  }
}

/**
 * Convert one stored route into its draft.
 * @param route - route the configuration carries.
 * @returns the editable row.
 */
function routeDraft(route: MissionRoute): MissionRouteDraft {
  return { provider: route.provider, model: route.model, effort: route.reasoningEffort ?? '' }
}

/**
 * Convert one draft row into the configuration value, omitting an empty effort.
 * @param draft - editable row.
 * @returns the route the Host schema accepts.
 */
function routeValue(draft: MissionRouteDraft): MissionRoute {
  const provider = draft.provider.trim()
  const model = draft.model.trim()
  const effort = draft.effort.trim()
  return { provider, model, ...effort === '' ? {} : { reasoningEffort: effort } }
}

/**
 * Convert the Host value into the editable draft.
 * @param value - accepted configuration of the five groups.
 * @returns the draft the page renders.
 */
function toDraft(value: MissionConfigInput): MissionSettingsDraft {
  const executor = value.executor
  return {
    repository: value.repository,
    applications: value.applications.map(application => ({
      name: application.name,
      path: application.path,
      preset: application.preset ?? '',
    })),
    roles: {
      architect: routeDraft(value.roles.architect),
      lead: routeDraft(value.roles.lead),
      executor: routeDraft(value.roles.executor),
    },
    executor: {
      sandboxMode: executor.sandboxMode,
      maxSteps: executor.maxSteps === undefined ? '' : String(executor.maxSteps),
      maxMinutes: executor.maxMinutes === undefined ? '' : String(executor.maxMinutes),
      writableRoots: (executor.writableRoots ?? []).join('\n'),
      bootstrap: (executor.bootstrap ?? []).map(command => command.join(' ')).join('\n'),
    },
    validationPool: value.validationPool.map(routeDraft),
  }
}

/**
 * Normalize one configured path for overlap comparison: separators unified,
 * empty and `.` segments dropped, `..` applied, a leading slash preserved.
 * @param value - repository or application path as configured.
 * @returns the comparable path spelling.
 */
function normalizePath(value: string): string {
  const slashed = value.replaceAll('\\', '/')
  const rooted = slashed.startsWith('/')
  const segments: string[] = []
  for (const segment of slashed.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') { segments.pop(); continue }
    segments.push(segment)
  }
  return `${rooted ? '/' : ''}${segments.join('/')}`
}

/**
 * Resolve one application path against the repository for comparison.
 * @param repository - configured repository root.
 * @param applicationPath - configured application path.
 * @returns the absolute spelling used by the overlap check.
 */
function resolveApplicationPath(repository: string, applicationPath: string): string {
  const root = normalizePath(repository)
  return /^[\\/]/u.test(applicationPath) || /^[A-Za-z]:[\\/]/u.test(applicationPath)
    ? normalizePath(applicationPath)
    : normalizePath(`${root}/${applicationPath}`)
}

/**
 * Whether two application roots name the same tree or one contains the other.
 * @param left - absolute application root.
 * @param right - absolute application root.
 * @returns true when the paths overlap.
 */
function overlaps(left: string, right: string): boolean {
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`)
}

/**
 * Whether a path is absolute on either platform the Host may run on.
 * @param value - repository path as configured.
 * @returns true for a POSIX root, a Windows drive path, or a UNC path.
 */
function isAbsolutePath(value: string): boolean {
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/u.test(value) || value.startsWith('\\\\')
}

/**
 * Read one positive whole-number limit.
 * @param text - draft text of the limit.
 * @returns the number, undefined for a blank draft, or null when the draft is not a positive whole number.
 */
function parseLimit(text: string): number | undefined | null {
  const trimmed = text.trim()
  if (trimmed === '') return undefined
  if (!/^[0-9]+$/u.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

/**
 * Turn one multiline draft into its trimmed nonempty lines.
 * @param text - multiline draft.
 * @returns the lines that carry a value.
 */
function lines(text: string): string[] {
  return text.split('\n').map(line => line.trim()).filter(line => line !== '')
}

/**
 * List the distinct route identities of a pool draft.
 * @param pool - pool rows.
 * @returns one identity per distinct route.
 */
function poolIdentities(pool: readonly MissionRouteDraft[]): Set<string> {
  return new Set(pool.map(route => `${route.provider.trim()}/${route.model.trim()}#${route.effort.trim()}`))
}

/**
 * Stage the Mission row's five configuration groups and write them together.
 */
export class MissionSettingsForm {
  private readonly store: SnapshotStore<MissionSettingsState>
  private readonly unsubscribe: () => void
  private draft = emptyDraft()
  private error: MissionSettingsError | null = null
  private presets: MissionPresetState = { status: 'idle', ids: [] }
  /** Revision the draft was seeded from; a save writes only against it. */
  private fence: number | undefined
  private dirty = false
  private saving = false
  private failed = false

  /**
   * @param scope - Host-backed form of the `mission` namespace.
   * @param loadPresets - reads the agent-preset roster the application rows validate against.
   * @param warn - reports a failed roster read or profile write with its cause.
   */
  constructor(
    private readonly scope: SettingsFormScope<MissionConfigInput>,
    private readonly loadPresets: () => Promise<readonly string[]>,
    private readonly warn: (message: string, cause: unknown) => void,
  ) {
    this.store = createSnapshotStore(this.state())
    this.unsubscribe = scope.subscribe(() => {
      this.sync()
      this.publish()
    })
    this.sync()
  }

  /**
   * Build the registration face for the row page.
   * @returns the observable and the edit, save, and discard actions.
   */
  inject(): MissionSettingsInjected {
    return {
      hooks: { missionSettings: this.store },
      loadPresets: () => { this.readPresets() },
      editRepository: (text) => { this.edit(draft => ({ ...draft, repository: text })) },
      editApplication: (index, field, text) => {
        this.edit(draft => ({
          ...draft,
          applications: draft.applications.map((application, current) =>
            current === index ? { ...application, [field]: text } : application),
        }))
      },
      addApplication: () => {
        this.edit(draft => ({
          ...draft,
          applications: [...draft.applications, { name: '', path: '', preset: '' }],
        }))
      },
      removeApplication: (index) => {
        this.edit(draft => ({ ...draft, applications: draft.applications.filter((_, current) => current !== index) }))
      },
      editRole: (role, field, text) => {
        this.edit(draft => ({
          ...draft,
          roles: { ...draft.roles, [role]: { ...draft.roles[role], [field]: text } },
        }))
      },
      editExecutor: (field, text) => {
        this.edit(draft => ({ ...draft, executor: { ...draft.executor, [field]: text } }))
      },
      setSandboxMode: (mode) => {
        this.edit(draft => ({ ...draft, executor: { ...draft.executor, sandboxMode: mode } }))
      },
      editPoolRoute: (index, field, text) => {
        this.edit(draft => ({
          ...draft,
          validationPool: draft.validationPool.map((route, current) =>
            current === index ? { ...route, [field]: text } : route),
        }))
      },
      addPoolRoute: () => {
        this.edit(draft => ({ ...draft, validationPool: [...draft.validationPool, emptyRoute()] }))
      },
      removePoolRoute: (index) => {
        this.edit(draft => ({ ...draft, validationPool: draft.validationPool.filter((_, current) => current !== index) }))
      },
      save: () => { this.save() },
      discard: () => { this.discard() },
    }
  }

  /** Stop observing the Host form. */
  dispose(): void {
    this.unsubscribe()
  }

  /** Read the preset roster unless a read already settled. */
  private readPresets(): void {
    if (this.presets.status === 'loading' || this.presets.status === 'ready') return
    this.presets = { status: 'loading', ids: [] }
    this.publish()
    void this.loadPresets().then((ids) => {
      this.presets = { status: 'ready', ids: [...ids] }
      this.publish()
    }, (error: unknown) => {
      this.warn('client-ui-mission: the agent preset roster read failed', error)
      this.presets = { status: 'failed', ids: [] }
      this.publish()
    })
  }

  /** Reseed the draft from the Host value while it carries no edit. */
  private sync(): void {
    const snapshot = this.scope.getSnapshot()
    if (!this.dirty && snapshot.status === 'ready' && snapshot.value !== undefined) {
      this.draft = toDraft(snapshot.value)
      this.fence = snapshot.revision
    }
  }

  /** Stage one draft change and clear the previous refusal. */
  private edit(change: (draft: MissionSettingsDraft) => MissionSettingsDraft): void {
    this.draft = change(this.draft)
    this.dirty = true
    this.error = null
    this.failed = false
    this.publish()
  }

  /** Drop every staged edit. */
  private discard(): void {
    this.dirty = false
    this.error = null
    this.failed = false
    this.sync()
    this.publish()
  }

  /** Validate the draft, then write all five groups in one fenced mutation. */
  private save(): void {
    if (this.saving) return
    const error = this.validate()
    if (error !== undefined) {
      this.error = error
      this.failed = false
      this.publish()
      return
    }
    const value = this.value()
    const operations: readonly SettingsFormPathOp[] = [
      { op: 'set', path: ['repository'], value: value.repository },
      { op: 'set', path: ['applications'], value: value.applications },
      { op: 'set', path: ['roles'], value: value.roles },
      { op: 'set', path: ['executor'], value: value.executor },
      { op: 'set', path: ['validationPool'], value: value.validationPool },
    ]
    this.saving = true
    this.error = null
    this.failed = false
    this.publish()
    const fence = this.fence
    void this.scope.mutate(operations, fence).then((accepted) => {
      this.saving = false
      if (accepted) {
        this.dirty = false
        this.sync()
      } else if (this.scope.getSnapshot().revision !== undefined && this.scope.getSnapshot().revision !== fence) {
        this.error = { key: 'settings.error.conflict' }
      } else {
        this.failed = true
      }
      this.publish()
    }, (error: unknown) => {
      this.warn('client-ui-mission: the mission configuration write failed', error)
      this.saving = false
      this.failed = true
      this.publish()
    })
  }

  /**
   * Name the first refusal this draft earns.
   * @returns the refusal, or undefined when the Host schema would accept the draft.
   */
  private validate(): MissionSettingsError | undefined {
    const draft = this.draft
    const repository = draft.repository.trim()
    if (repository === '') return { key: 'settings.error.repository' }
    if (!isAbsolutePath(repository)) return { key: 'settings.error.repositoryRelative' }
    if (draft.applications.length === 0) return { key: 'settings.error.applicationsEmpty' }
    const names = new Set<string>()
    for (const application of draft.applications) {
      const name = application.name.trim()
      if (name === '') return { key: 'settings.error.applicationName' }
      if (application.path.trim() === '') return { key: 'settings.error.applicationPath' }
      if (names.has(name)) return { key: 'settings.error.applicationDuplicate', params: { name } }
      names.add(name)
    }
    const applications = draft.applications.map(application => ({
      name: application.name.trim(),
      path: resolveApplicationPath(draft.repository, application.path.trim()),
    }))
    for (const [leftIndex, left] of applications.entries()) {
      for (const [rightIndex, right] of applications.entries()) {
        if (rightIndex <= leftIndex || !overlaps(left.path, right.path)) continue
        return {
          key: 'settings.error.applicationOverlap',
          params: { first: left.name, second: right.name },
        }
      }
    }
    const known = new Set(this.presets.ids)
    for (const application of draft.applications) {
      const preset = application.preset.trim()
      if (preset === '') continue
      if (this.presets.status !== 'ready') return { key: 'settings.error.presets' }
      if (!known.has(preset)) {
        return { key: 'settings.error.preset', params: { name: application.name.trim(), preset } }
      }
    }
    for (const role of ['architect', 'lead', 'executor'] as const) {
      const route = draft.roles[role]
      if (route.provider.trim() === '' || route.model.trim() === '') return { key: 'settings.error.route' }
    }
    for (const limit of [draft.executor.maxSteps, draft.executor.maxMinutes]) {
      if (parseLimit(limit) === null) return { key: 'settings.error.executorNumber' }
    }
    if (draft.validationPool.length === 0) return { key: 'settings.error.poolEmpty' }
    if (draft.validationPool.length !== 3) return { key: 'settings.error.poolSize' }
    for (const route of draft.validationPool) {
      if (route.provider.trim() === '' || route.model.trim() === '') return { key: 'settings.error.route' }
    }
    if (poolIdentities(draft.validationPool).size !== draft.validationPool.length) {
      return { key: 'settings.error.poolDuplicate' }
    }
    return undefined
  }

  /**
   * Convert the validated draft into the configuration the Host stores.
   * @returns the five groups with trimmed text and numeric limits.
   */
  private value(): MissionConfigInput {
    const draft = this.draft
    const maxSteps = parseLimit(draft.executor.maxSteps)
    const maxMinutes = parseLimit(draft.executor.maxMinutes)
    const writableRoots = lines(draft.executor.writableRoots)
    const bootstrap = lines(draft.executor.bootstrap).map(command => command.split(/\s+/u))
    return {
      repository: draft.repository.trim(),
      applications: draft.applications.map((application): MissionApplicationConfig => {
        const preset = application.preset.trim()
        return {
          name: application.name.trim(),
          path: application.path.trim(),
          ...preset === '' ? {} : { preset },
        }
      }),
      roles: {
        architect: routeValue(draft.roles.architect),
        lead: routeValue(draft.roles.lead),
        executor: routeValue(draft.roles.executor),
      },
      executor: {
        sandboxMode: draft.executor.sandboxMode,
        ...typeof maxSteps === 'number' ? { maxSteps } : {},
        ...typeof maxMinutes === 'number' ? { maxMinutes } : {},
        ...writableRoots.length === 0 ? {} : { writableRoots },
        ...bootstrap.length === 0 ? {} : { bootstrap },
      },
      validationPool: draft.validationPool.map(routeValue),
    }
  }

  /** Publish the current projection to the page. */
  private publish(): void {
    this.store.set(this.state())
  }

  /** @returns the page state built from the form's current reads. */
  private state(): MissionSettingsState {
    const snapshot = this.scope.getSnapshot()
    return {
      available: snapshot.status === 'ready',
      writable: snapshot.writable,
      dirty: this.dirty,
      invalid: this.error !== null,
      saving: this.saving,
      failed: this.failed,
      draft: this.draft,
      error: this.error,
      presets: this.presets,
    }
  }
}
