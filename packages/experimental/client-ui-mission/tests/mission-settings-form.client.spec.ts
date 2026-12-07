// @vitest-environment jsdom
/**
 * The Mission row's staged configuration: seeding, the named refusals, and the
 * one fenced write.
 *
 * spec: tickets/mission-mode/12-plugin-card.md#К12.3, #К12.4
 * spec: docs/plans/mission-mode.md#Г18
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import type { MissionConfigInput } from '@deepseek-ai/dsh-mission'
import { MissionSettingsForm } from '../src/client/mission-settings-form.ts'

const ROUTE = (model: string) => ({ provider: 'fixture', model })

/** The five groups a served form starts from. */
const CONFIG: MissionConfigInput = {
  repository: '/repo',
  applications: [
    { name: 'web', path: 'apps/web' },
    { name: 'api', path: 'apps/api' },
  ],
  roles: {
    architect: ROUTE('architect'),
    lead: { ...ROUTE('lead'), reasoningEffort: 'high' },
    executor: ROUTE('executor'),
  },
  executor: {
    sandboxMode: 'workspace-write',
    maxSteps: 10,
    maxMinutes: 90,
    writableRoots: ['/store'],
    bootstrap: [['pnpm', 'install']],
  },
  validationPool: [ROUTE('pool-1'), ROUTE('pool-2'), ROUTE('pool-3')],
}

afterEach(() => { vi.restoreAllMocks() })

/**
 * Mount one staged form over a stubbed Host scope.
 * @param presets - roster the form reads on demand.
 * @returns the form, its actions, its observable, and the stubbed scope.
 */
function mount(presets: readonly string[] = ['ship', 'standard']) {
  const scope = stubConfigForm<MissionConfigInput>()
  const loadPresets = vi.fn(async () => presets)
  const warn = vi.fn<(message: string, cause: unknown) => void>()
  const form = new MissionSettingsForm(scope.scope, loadPresets, warn)
  const { hooks, ...actions } = form.inject()
  const state = () => hooks.missionSettings.getSnapshot()
  return { scope, form, actions, state, loadPresets, warn }
}

/** Serve a ready snapshot that carries the fixture configuration. */
function serve(
  scope: ReturnType<typeof stubConfigForm<MissionConfigInput>>,
  value: MissionConfigInput = CONFIG,
  revision = 4,
): void {
  scope.publish({
    status: 'ready', value, base: undefined, user: value, writable: true, revision,
  })
}

describe('Mission settings form', () => {
  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('starts unavailable and empty until the Host serves the namespace', () => {
    const { state, form } = mount()
    expect(state()).toMatchObject({
      available: false, writable: false, dirty: false, invalid: false, saving: false, failed: false, error: null,
    })
    expect(state().draft).toMatchObject({ repository: '', applications: [], validationPool: [] })
    expect(state().presets).toEqual({ status: 'idle', ids: [] })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('seeds every group from the served configuration and drops an absent effort', () => {
    const { scope, state, form } = mount()
    serve(scope)
    expect(state().available).toBe(true)
    expect(state().writable).toBe(true)
    expect(state().draft).toEqual({
      repository: '/repo',
      applications: [
        { name: 'web', path: 'apps/web', preset: '' },
        { name: 'api', path: 'apps/api', preset: '' },
      ],
      roles: {
        architect: { provider: 'fixture', model: 'architect', effort: '' },
        lead: { provider: 'fixture', model: 'lead', effort: 'high' },
        executor: { provider: 'fixture', model: 'executor', effort: '' },
      },
      executor: {
        sandboxMode: 'workspace-write',
        maxSteps: '10',
        maxMinutes: '90',
        writableRoots: '/store',
        bootstrap: 'pnpm install',
      },
      validationPool: [
        { provider: 'fixture', model: 'pool-1', effort: '' },
        { provider: 'fixture', model: 'pool-2', effort: '' },
        { provider: 'fixture', model: 'pool-3', effort: '' },
      ],
    })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('keeps an edited draft when the Host republishes while the form is dirty', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editRepository('/other')
    expect(state().dirty).toBe(true)
    serve(scope, { ...CONFIG, repository: '/third' })
    expect(state().draft.repository).toBe('/other')
    actions.discard()
    expect(state().draft.repository).toBe('/third')
    expect(state().dirty).toBe(false)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('stages every edit action', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editApplication(0, 'name', 'frontend')
    actions.editApplication(0, 'path', 'apps/frontend')
    actions.addApplication()
    actions.editApplication(2, 'preset', 'standard')
    actions.editRole('lead', 'effort', 'low')
    actions.editExecutor('maxSteps', '12')
    actions.editExecutor('maxMinutes', '')
    actions.editExecutor('writableRoots', '/store\n/tmp')
    actions.editExecutor('bootstrap', 'pnpm install\nmake build')
    actions.setSandboxMode('danger-full-access')
    actions.editPoolRoute(0, 'model', 'judge')
    actions.addPoolRoute()
    actions.editPoolRoute(3, 'provider', 'extra')
    actions.removePoolRoute(3)
    actions.removeApplication(2)
    const draft = state().draft
    expect(draft.applications[0]).toEqual({ name: 'frontend', path: 'apps/frontend', preset: '' })
    expect(draft.roles.lead.effort).toBe('low')
    expect(draft.executor).toEqual({
      sandboxMode: 'danger-full-access',
      maxSteps: '12',
      maxMinutes: '',
      writableRoots: '/store\n/tmp',
      bootstrap: 'pnpm install\nmake build',
    })
    expect(draft.validationPool[0]?.model).toBe('judge')
    expect(draft.validationPool).toHaveLength(3)
    expect(state()).toMatchObject({ dirty: true, error: null, failed: false })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses an empty repository before writing', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editRepository('   ')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.repository' })
    expect(scope.mutate).not.toHaveBeenCalled()
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses an empty application registry', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.removeApplication(1)
    actions.removeApplication(0)
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.applicationsEmpty' })
    expect(scope.mutate).not.toHaveBeenCalled()
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses an application without a name or a path', () => {
    const unnamed = mount()
    serve(unnamed.scope)
    unnamed.actions.editApplication(0, 'name', ' ')
    unnamed.actions.save()
    expect(unnamed.state().error).toEqual({ key: 'settings.error.applicationName' })
    unnamed.form.dispose()

    const pathless = mount()
    serve(pathless.scope)
    pathless.actions.editApplication(0, 'path', ' ')
    pathless.actions.save()
    expect(pathless.state().error).toEqual({ key: 'settings.error.applicationPath' })
    pathless.form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses a relative repository before writing', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editRepository('relative/repository')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.repositoryRelative' })
    expect(scope.mutate).not.toHaveBeenCalled()
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses a duplicate application name and names it', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editApplication(1, 'name', 'web')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.applicationDuplicate', params: { name: 'web' } })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses applications whose paths overlap and names both', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editApplication(1, 'path', 'apps/web/api')
    actions.save()
    expect(state().error).toEqual({
      key: 'settings.error.applicationOverlap', params: { first: 'web', second: 'api' },
    })

    actions.editApplication(1, 'path', 'apps/web/../api')
    actions.save()
    expect(state().error).toBeNull()
    expect(scope.mutate).toHaveBeenCalledTimes(1)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('compares absolute, Windows, dot-segment, and repository-root overlap forms', () => {
    const { scope, state, actions, form } = mount()
    serve(scope, {
      ...CONFIG,
      repository: '/repo/',
      applications: [{ name: 'root', path: '.' }, { name: 'web', path: 'apps\\web' }],
    })
    actions.editApplication(1, 'path', '/repo/apps/../apps/web')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.applicationOverlap', params: { first: 'root', second: 'web' } })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses an unknown preset and names the application and preset', async () => {
    const { state, actions, form, scope } = mount()
    serve(scope)
    actions.loadPresets()
    await vi.waitFor(() => { expect(state().presets.status).toBe('ready') })
    actions.editApplication(0, 'preset', 'ghost')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.preset', params: { name: 'web', preset: 'ghost' } })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses to write a preset while the roster is unread', () => {
    const { state, actions, form, scope } = mount()
    serve(scope)
    actions.editApplication(0, 'preset', 'ship')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.presets' })
    expect(scope.mutate).not.toHaveBeenCalled()
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses an incomplete role route and then an incomplete pool route', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editRole('architect', 'model', '')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.route' })

    actions.editRole('architect', 'model', 'architect')
    actions.editPoolRoute(1, 'provider', '')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.route' })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses a limit that is not a positive whole number', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editExecutor('maxSteps', 'many')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.executorNumber' })

    actions.editExecutor('maxSteps', '0')
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.executorNumber' })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('refuses an empty, short, and duplicated validation pool', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    for (const index of [2, 1, 0]) actions.removePoolRoute(index)
    actions.save()
    expect(state().error).toEqual({ key: 'settings.error.poolEmpty' })
    form.dispose()

    const short = mount()
    serve(short.scope)
    short.actions.removePoolRoute(2)
    short.actions.save()
    expect(short.state().error).toEqual({ key: 'settings.error.poolSize' })
    short.form.dispose()

    const duplicated = mount()
    serve(duplicated.scope)
    duplicated.actions.editPoolRoute(2, 'model', 'pool-1')
    duplicated.actions.save()
    expect(duplicated.state().error).toEqual({ key: 'settings.error.poolDuplicate' })
    duplicated.form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('writes all five groups in one fenced mutation and reseeds from the acceptance', async () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.loadPresets()
    await vi.waitFor(() => { expect(state().presets.status).toBe('ready') })
    actions.editRepository(' /repo ')
    actions.editApplication(0, 'preset', 'standard')
    actions.editRole('architect', 'effort', 'medium')
    actions.editExecutor('writableRoots', '/store\n\n/tmp ')
    actions.editExecutor('bootstrap', ' pnpm   install \n')
    actions.save()
    expect(scope.mutate).toHaveBeenCalledWith([
      { op: 'set', path: ['repository'], value: '/repo' },
      {
        op: 'set',
        path: ['applications'],
        value: [{ name: 'web', path: 'apps/web', preset: 'standard' }, { name: 'api', path: 'apps/api' }],
      },
      {
        op: 'set',
        path: ['roles'],
        value: {
          architect: { provider: 'fixture', model: 'architect', reasoningEffort: 'medium' },
          lead: { provider: 'fixture', model: 'lead', reasoningEffort: 'high' },
          executor: { provider: 'fixture', model: 'executor' },
        },
      },
      {
        op: 'set',
        path: ['executor'],
        value: {
          sandboxMode: 'workspace-write', maxSteps: 10, maxMinutes: 90, writableRoots: ['/store', '/tmp'], bootstrap: [['pnpm', 'install']],
        },
      },
      {
        op: 'set',
        path: ['validationPool'],
        value: [{ provider: 'fixture', model: 'pool-1' }, { provider: 'fixture', model: 'pool-2' }, { provider: 'fixture', model: 'pool-3' }],
      },
    ], 4)
    await vi.waitFor(() => { expect(state().saving).toBe(false) })
    expect(state().dirty).toBe(false)
    expect(state().failed).toBe(false)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('omits an unset limit and an empty extra list from the written policy', async () => {
    const { scope, actions, form } = mount()
    serve(scope, { ...CONFIG, executor: { sandboxMode: 'read-only' } })
    actions.save()
    await vi.waitFor(() => { expect(scope.mutate).toHaveBeenCalledTimes(1) })
    const operations = scope.mutate.mock.calls[0]?.[0] as readonly { path: readonly string[]; value: unknown }[]
    expect(operations.find(operation => operation.path[0] === 'executor')?.value).toEqual({ sandboxMode: 'read-only' })
    expect(operations.find(operation => operation.path[0] === 'applications')?.value).toEqual(CONFIG.applications)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('reports a refused write without dropping the draft', async () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    scope.mutate.mockResolvedValueOnce(false)
    actions.editRepository('/refused')
    actions.save()
    await vi.waitFor(() => { expect(state().failed).toBe(true) })
    expect(state().draft.repository).toBe('/refused')
    expect(state().dirty).toBe(true)
    expect(state().error).toBeNull()
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('names a profile conflict when the revision moved after the form opened', async () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editRepository('/mine')
    // Another writer advanced the profile while the draft was open.
    serve(scope, { ...CONFIG, repository: '/theirs' }, 5)
    scope.mutate.mockResolvedValueOnce(false)
    actions.save()
    await vi.waitFor(() => { expect(state().error).toEqual({ key: 'settings.error.conflict' }) })
    expect(state().draft.repository).toBe('/mine')
    expect(scope.mutate.mock.calls[0]?.[1]).toBe(4)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('reports a write that rejected and logs its cause', async () => {
    const { scope, state, actions, form, warn } = mount()
    serve(scope)
    const failure = new Error('offline')
    scope.mutate.mockRejectedValueOnce(failure)
    actions.save()
    await vi.waitFor(() => { expect(state().failed).toBe(true) })
    expect(state().saving).toBe(false)
    expect(warn).toHaveBeenCalledWith('client-ui-mission: the mission configuration write failed', failure)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('ignores a second save while one is in flight', async () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    let release: (accepted: boolean) => void = () => {}
    scope.mutate.mockImplementationOnce(() => new Promise<boolean>((resolve) => { release = resolve }))
    actions.save()
    actions.save()
    expect(scope.mutate).toHaveBeenCalledTimes(1)
    release(true)
    await vi.waitFor(() => { expect(state().saving).toBe(false) })
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
  it('reads the preset roster once, retries after a failure, and exposes the ids', async () => {
    const { state, actions, form, loadPresets } = mount()
    actions.loadPresets()
    expect(state().presets).toEqual({ status: 'loading', ids: [] })
    await vi.waitFor(() => { expect(state().presets).toEqual({ status: 'ready', ids: ['ship', 'standard'] }) })
    actions.loadPresets()
    expect(loadPresets).toHaveBeenCalledTimes(1)

    const failing = mount()
    const failure = new Error('offline')
    failing.loadPresets.mockRejectedValueOnce(failure)
    failing.actions.loadPresets()
    await vi.waitFor(() => { expect(failing.state().presets.status).toBe('failed') })
    expect(failing.warn).toHaveBeenCalledWith('client-ui-mission: the agent preset roster read failed', failure)
    failing.actions.loadPresets()
    await vi.waitFor(() => { expect(failing.state().presets.status).toBe('ready') })
    expect(failing.loadPresets).toHaveBeenCalledTimes(2)
    form.dispose()
    failing.form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('drops a staged write when the page is left', () => {
    const { scope, state, actions, form } = mount()
    serve(scope)
    actions.editRepository('/staged')
    actions.discard()
    expect(state().draft.repository).toBe('/repo')
    expect(state().dirty).toBe(false)
    form.dispose()
  })

  /** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
  it('stages a draft only after a served value exists', () => {
    const { scope, state, form } = mount()
    scope.publish({ status: 'loading' })
    expect(state().draft.repository).toBe('')
    scope.publish({ status: 'ready', value: undefined, writable: true, revision: 1 })
    expect(state().draft.repository).toBe('')
    form.dispose()
  })
})
