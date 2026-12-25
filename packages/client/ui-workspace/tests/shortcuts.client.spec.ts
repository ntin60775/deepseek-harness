// @vitest-environment jsdom
/** Workspace commands capture their business target before the dispatcher executes them. */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionListState, SessionSummary, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionForkError } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ShortcutCommand, ShortcutGesture, ShortcutPlatform } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { PanelInfo, MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { ShortcutRegistry } from '../../shortcuts/src/client/registry.ts'
import { apply as applyLayout } from '../../ui-layout/src/client/index.ts'
import { apply as applySidebarBrowser } from '../../ui-sidebar-browser/src/client/index.ts'
import { registerSidebarShortcuts } from '../../ui-sidebar-right/src/client/shortcuts.ts'
import { provideSessionStatus } from './session-status.client.ts'
import { createWorkspaceShortcutControls, installWorkspaceShortcuts } from '../src/client/shortcuts.ts'
import { en, zh } from '../src/client/locales.ts'

const sid = (value: string) => value as SessionId
const context = { region: 'page', modal: null, target: null } as const
const key = (code: string, rest: Partial<ShortcutGesture> = {}): ShortcutGesture => ({
  code, control: false, alt: false, shift: false, meta: true, repeat: false,
  composing: false, defaultPrevented: false, ...rest,
})
const row = (id: string, main = false): SessionSummary => ({
  id: sid(id), title: id, displayTitle: id, cwd: `/workspace/${id}`, blank: false,
  running: false, updatedAt: 0, retainedBy: main ? { mainView: 1 } : {},
})
const SIX_PROFILES = [
  'desktop:macos', 'desktop:windows', 'desktop:linux',
  'web:macos', 'web:windows', 'web:linux',
] as const
const TAB_COMMAND_IDS = [
  'session.tab1', 'session.tab2', 'session.tab3', 'session.tab4', 'session.tab5',
  'session.tab6', 'session.tab7', 'session.tab8', 'session.tab9',
  'session.nextTab', 'session.prevTab', 'session.closeTab',
] as const
/** Register the real competing commands from their owning packages in production form. */
function registerCompetingCommands(registry: ShortcutRegistry): void {
  const register = (command: ShortcutCommand): (() => void) => registry.register(command)
  registerSidebarShortcuts(
    { register, runtime: registry.runtime },
    {
      splitBlock: () => undefined,
      commandTarget: () => undefined,
      isTargetCurrent: () => false,
      toggleExpanded: () => {},
      focusedTarget: () => undefined,
      canCloseTarget: () => false,
      closeTarget: () => {},
    } as never,
    ((key: string) => key) as never,
    () => {},
  )
  const layoutCtx = {
    locale: { register: () => () => {}, bind: () => (key: string) => key },
    effect: (effect: () => unknown) => { effect() },
    slots: { entries: () => [], provideRoot: () => () => {}, register: () => () => {}, subscribe: () => () => {} },
    reflect: { provide: () => async () => {} },
    shortcuts: { register },
    theme: {
      getTheme: () => ({
        preference: 'light',
        fontSizes: { text: 16, code: 14, terminal: 14 },
        fontFamilies: { text: '', code: '', terminal: '' },
        active: { colorScheme: 'light', tokens: {} },
        themes: [],
        revision: 0,
      }),
    },
    on: () => () => {},
  }
  applyLayout(layoutCtx as never)
  const browserCtx = {
    locale: { bind: () => (key: string) => key, register: () => () => {} },
    inject: (_names: readonly string[], callback: (scope: unknown) => void) => { callback(browserCtx) },
    effect: (effect: () => unknown) => { effect() },
    shortcuts: { register },
    sidebarRight: { openTabs: createSnapshotStore<readonly unknown[]>([]) },
    sidebarRightTabs: { register: () => () => {} },
    slots: {
      inject: (_name: string, register: () => unknown) => { register() },
      register: () => () => {},
    },
  }
  applySidebarBrowser(browserCtx as never)
}
async function bench(
  runtime: 'web' | 'desktop' = 'desktop',
  platform: ShortcutPlatform = 'macos',
  options: { readonly competitors?: boolean } = {},
) {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  const registry = new ShortcutRegistry(runtime, platform)
  const commands = new Map<string, ShortcutCommand>()
  ctx.provide('shortcuts', { register: (command: ShortcutCommand) => {
    commands.set(command.id, command)
    return registry.register(command)
  }, catalog: registry.catalog })
  const list = createSnapshotStore<SessionListState>({
    ids: [sid('a'), sid('b')], byId: { [sid('a')]: row('a', true), [sid('b')]: row('b') },
    phase: 'ready', projectionsBySession: {},
  })
  const history = createSnapshotStore({ openState: 'open', hasMore: false, loadingOlder: false } as SessionSnapshot)
  const loadOlder = vi.fn(async () => {})
  const bindings = new Map(['a', 'b'].map(id => [sid(id), {
    sessionId: sid(id), session: { ...history, loadOlder },
  }]))
  ctx.provide('sessions', { list, binding: (id: SessionId) => bindings.get(id) })
  const panelInfo = createSnapshotStore<PanelInfo>({ activePanelId: null })
  ctx.provide('layout', { panelInfo })
  const workspaces = createSnapshotStore<{ readonly archivedSessionIds: readonly SessionId[] }>(
    { archivedSessionIds: [] },
  )
  ctx.provide('workspaces', { list: workspaces } as never)
  const status = provideSessionStatus(ctx)
  const access = createSnapshotStore(true)
  ctx.provide('remoteAccess', { source: () => access })
  const directory = createSnapshotStore(true)
  ctx.provide('slots', { entries: () => directory.getSnapshot() ? [{}] : [], subscribe: (_name: string, listener: () => void) => directory.subscribe(listener) })
  const locale = new LocaleRuntime(ctx)
  locale.register('workspace', { en, zh })
  locale.setLocale('en')
  ctx.provide('locale', locale)
  const openTabs = createSnapshotStore<readonly SessionId[]>([sid('a'), sid('b')])
  const navigation = {
    startSession: vi.fn(), forkSession: vi.fn(async () => 'fork-child' as SessionId), archiveSession: vi.fn(async (_sessionId: SessionId) => {}),
    openSession: vi.fn(), openTabs, closeTab: vi.fn(),
  }
  const controls = createWorkspaceShortcutControls()
  const reportForkFailure = vi.fn()
  const markSession = vi.fn()
  if (options.competitors === true) registerCompetingCommands(registry)
  const fiber = ctx.plugin((scoped) => {
    installWorkspaceShortcuts(scoped, navigation, controls,
      (id) => { void navigation.archiveSession(id) }, reportForkFailure, markSession)
  })
  await fiber.await()
  const select = (id: string) => { list.set({ ...list.getSnapshot(), byId: {
    [sid('a')]: row('a', id === 'a'), [sid('b')]: row('b', id === 'b'),
  } }) }
  return { ctx, fiber, registry, commands, navigation, controls, reportForkFailure, list, directory,
    select, history, loadOlder, panelInfo, status, access, markSession, workspaces, openTabs }
}

afterEach(() => { vi.restoreAllMocks() })

describe('workspace shortcut ownership', () => {
  it('refuses rename and archive without a selected Session and keeps a busy picker closed', async () => {
    const b = await bench()
    b.select('none')
    for (const id of ['session.rename', 'session.archive']) {
      expect(b.commands.get(id)!.resolve(context)).toMatchObject({ status: 'blocked', reason: en['shortcut.noSession'] })
    }
    b.controls.directoryBusy(true)
    b.controls.add()
    expect(b.controls.state.getSnapshot().addRequested).toBe(false)
  })
  it.each([
    ['session.new', 'KeyN'], ['session.search', 'KeyK'], ['workspace.add', 'KeyO'],
    ['session.rename', 'KeyG'], ['session.fork', 'KeyF'], ['session.archive', 'KeyA'],
  ])('allows %s from the drawer and blocks it behind another dialog', async (id, code) => {
    const b = await bench('web')
    const gesture = key(code, { alt: code !== 'KeyF', shift: code === 'KeyF' })
    expect(b.registry.dispatch(gesture, { ...context, modal: 'settings' }, vi.fn()).status).toBe('blocked')
    expect(b.registry.dispatch(gesture, { ...context, modal: 'sidebar' }, vi.fn()).status).toBe('handled')
    expect(b.commands.get(id)!.modals).toContain('sidebar')
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it('registers commands with Desktop and Web defaults and removes registrations with the plugin', async () => {
    const b = await bench()
    expect(b.registry.catalog.getSnapshot().map(row => row.id)).toEqual([
      'session.new', 'session.search', 'workspace.add', 'session.rename', 'session.fork', 'session.archive',
      'session.toggleRead', 'session.tab1', 'session.tab2', 'session.tab3', 'session.tab4', 'session.tab5',
      'session.tab6', 'session.tab7', 'session.tab8', 'session.tab9',
      'session.nextTab', 'session.prevTab', 'session.closeTab',
    ])
    expect(b.registry.catalog.getSnapshot().every(row => row.keys.length > 0)).toBe(true)
    const web = await bench('web')
    expect(web.registry.catalog.getSnapshot().map(row => row.aria)).toEqual([
      'Alt+Meta+N', 'Alt+Meta+K', 'Alt+Meta+O', 'Alt+Meta+G', 'Shift+Meta+F', 'Alt+Meta+A',
      'Shift+Meta+U', 'Alt+Meta+1', 'Alt+Meta+2', 'Alt+Meta+3', 'Alt+Meta+4', 'Alt+Meta+5',
      'Alt+Meta+6', 'Alt+Meta+7', 'Alt+Meta+8', 'Alt+Meta+9',
      'Alt+Meta+]', 'Alt+Meta+[', 'Alt+Shift+Meta+W',
    ])
    for (const id of TAB_COMMAND_IDS) {
      const command = b.commands.get(id)!
      expect(command.regions).toEqual(['page', 'editable'])
      expect(Object.keys(command.defaults).sort()).toEqual([...SIX_PROFILES].sort())
    }
    for (let number = 1; number <= 9; number++) {
      const command = b.commands.get(`session.tab${number}`)!
      expect(command.label()).toBe(`Go to tab ${number}`)
      expect(command.aliases).toEqual([`session tab ${number}`])
    }
    expect(b.commands.get('session.nextTab')!.label()).toBe('Next tab')
    expect(b.commands.get('session.nextTab')!.aliases).toEqual(['next session tab'])
    expect(b.commands.get('session.prevTab')!.label()).toBe('Previous tab')
    expect(b.commands.get('session.prevTab')!.aliases).toEqual(['previous session tab'])
    expect(b.commands.get('session.closeTab')!.label()).toBe('Close tab')
    expect(b.commands.get('session.closeTab')!.aliases).toEqual(['close session tab'])
    await b.fiber.dispose()
    expect(b.registry.catalog.getSnapshot()).toEqual([])
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it.each([
    { runtime: 'web', platform: 'macos' }, { runtime: 'web', platform: 'windows' },
    { runtime: 'web', platform: 'linux' }, { runtime: 'desktop', platform: 'macos' },
    { runtime: 'desktop', platform: 'windows' }, { runtime: 'desktop', platform: 'linux' },
  ] as const)('registers the twelve tab commands on $runtime/$platform beside the real competing defaults', async ({ runtime, platform }) => {
    const b = await bench(runtime, platform, { competitors: true })
    const catalog = b.registry.catalog.getSnapshot()
    const expectedCompetitors: Record<string, string | undefined> = runtime === 'web' && platform === 'linux'
      ? { 'page.close': undefined, 'sidebar.right.toggle': undefined, 'sidebar.left.toggle': undefined, 'browser.new': undefined }
      : runtime === 'web'
        ? {
          'page.close': platform === 'macos' ? 'Alt+Meta+W' : 'Control+Alt+W',
          'sidebar.right.toggle': platform === 'macos' ? 'Shift+Meta+B' : 'Control+Shift+B',
          'sidebar.left.toggle': platform === 'macos' ? 'Alt+Meta+B' : 'Control+Alt+B',
          'browser.new': platform === 'macos' ? 'Alt+Meta+T' : 'Control+Alt+T',
        }
        : {
          'page.close': platform === 'macos' ? 'Meta+W' : 'Control+W',
          'sidebar.right.toggle': platform === 'macos' ? 'Alt+Meta+B' : 'Control+Alt+B',
          'sidebar.left.toggle': platform === 'macos' ? 'Meta+B' : 'Control+B',
          'browser.new': platform === 'macos' ? 'Meta+T' : 'Control+T',
        }
    for (const [id, aria] of Object.entries(expectedCompetitors)) {
      const row = catalog.find(candidate => candidate.id === id)
      expect(row).toBeDefined()
      expect(row?.aria).toBe(aria)
    }
    for (const id of TAB_COMMAND_IDS) {
      const row = catalog.find(candidate => candidate.id === id)
      expect(row).toBeDefined()
      expect(row?.binding).not.toBeNull()
      expect(row?.keys.length ?? 0).toBeGreaterThan(0)
      expect(row?.issue).toBeNull()
    }
    const tab1 = catalog.find(candidate => candidate.id === 'session.tab1')
    expect(tab1?.aria).toBe(platform === 'macos' ? 'Alt+Meta+1' : 'Control+Alt+1')
    const close = catalog.find(candidate => candidate.id === 'session.closeTab')
    expect(close?.aria).toBe(platform === 'macos' ? 'Alt+Shift+Meta+W' : 'Control+Alt+Shift+W')
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it.each([
    { runtime: 'web', platform: 'macos', passes: true }, { runtime: 'web', platform: 'windows', passes: true },
    { runtime: 'web', platform: 'linux', passes: true }, { runtime: 'desktop', platform: 'linux', passes: true },
    { runtime: 'desktop', platform: 'windows', passes: false }, { runtime: 'desktop', platform: 'macos', passes: false },
  ] as const)('keeps the terminal region contract for tab gestures on $runtime/$platform', async ({ runtime, platform, passes }) => {
    const b = await bench(runtime, platform, { competitors: true })
    b.openTabs.set([sid('a'), sid('b')])
    b.select('a')
    const primary = { meta: platform === 'macos', control: platform !== 'macos' }
    const gestures = [
      key('Digit2', { ...primary, alt: true }),
      key('BracketRight', { ...primary, alt: true }),
      key('KeyW', { ...primary, alt: true, shift: true }),
    ]
    for (const gesture of gestures) {
      const consume = vi.fn()
      const result = b.registry.dispatch(gesture, { ...context, region: 'terminal' }, consume)
      if (passes) {
        expect(result).toEqual({ status: 'pass' })
        expect(consume).not.toHaveBeenCalled()
      } else {
        expect(result.status).toBe('handled')
        expect(consume).toHaveBeenCalledOnce()
      }
    }
    if (passes) {
      expect(b.navigation.openSession).not.toHaveBeenCalled()
      expect(b.navigation.closeTab).not.toHaveBeenCalled()
    } else {
      expect(b.navigation.openSession).toHaveBeenCalledWith(sid('b'))
      expect(b.navigation.closeTab).toHaveBeenCalledExactlyOnceWith(sid('a'))
    }
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it('resolves numbered tab commands from the current open tabs and blocks missing numbers and empty lists', async () => {
    const b = await bench()
    b.openTabs.set([sid('a'), sid('b'), sid('c')])
    const resolution = b.commands.get('session.tab2')!.resolve(context)
    expect(resolution.status).toBe('handled')
    if (resolution.status === 'handled') resolution.run()
    expect(b.navigation.openSession).toHaveBeenCalledExactlyOnceWith(sid('b'))

    const missing = b.commands.get('session.tab4')!.resolve(context)
    expect(missing).toMatchObject({ status: 'blocked', reason: 'Session tab not found' })
    expect(missing.status === 'blocked' ? missing.reason : '').not.toBe('shortcut.tabMissing')

    b.openTabs.set([])
    for (const id of ['session.tab1', 'session.nextTab', 'session.prevTab', 'session.closeTab']) {
      const blocked = b.commands.get(id)!.resolve(context)
      expect(blocked).toMatchObject({ status: 'blocked', reason: en['shortcut.noSession'] })
      expect(blocked.status === 'blocked' ? blocked.reason : '').not.toBe('shortcut.noSession')
    }
    expect(b.navigation.openSession).toHaveBeenCalledOnce()
    expect(b.navigation.closeTab).not.toHaveBeenCalled()
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it('cycles next and previous tabs and selects an edge when no active tab is in the list', async () => {
    const b = await bench()
    const setMain = (active: string | undefined): void => {
      b.list.set({
        ...b.list.getSnapshot(),
        byId: Object.fromEntries(['a', 'b', 'c'].map(id => [sid(id), row(id, id === active)])),
      })
    }
    const invoke = (id: string): void => {
      const resolution = b.commands.get(id)!.resolve(context)
      expect(resolution.status).toBe('handled')
      if (resolution.status === 'handled') resolution.run()
    }
    b.openTabs.set([sid('a'), sid('b'), sid('c')])
    setMain('b')
    invoke('session.nextTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('c'))
    setMain('c')
    invoke('session.nextTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('a'))
    setMain('a')
    invoke('session.prevTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('c'))

    setMain(undefined)
    invoke('session.nextTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('a'))
    invoke('session.prevTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('c'))

    setMain('b')
    b.openTabs.set([sid('c'), sid('a')])
    invoke('session.nextTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('c'))
    invoke('session.prevTab')
    expect(b.navigation.openSession).toHaveBeenLastCalledWith(sid('a'))
  })

  // spec: docs/plans/session-tabs-management.md (Г5)
  it('closes the active Session tab only when it is open and never archives or deletes it', async () => {
    const b = await bench()
    b.select('a')
    b.openTabs.set([sid('a'), sid('b')])
    const resolution = b.commands.get('session.closeTab')!.resolve(context)
    expect(resolution.status).toBe('handled')
    if (resolution.status === 'handled') resolution.run()
    expect(b.navigation.closeTab).toHaveBeenCalledExactlyOnceWith(sid('a'))
    expect(b.navigation.archiveSession).not.toHaveBeenCalled()

    b.select('a')
    b.openTabs.set([sid('b')])
    const blocked = b.commands.get('session.closeTab')!.resolve(context)
    expect(blocked).toMatchObject({ status: 'blocked', reason: en['shortcut.noSession'] })
    if (blocked.status === 'handled') blocked.run()
    expect(b.navigation.closeTab).toHaveBeenCalledOnce()
  })

  it.each([
    { runtime: 'web', platform: 'macos' }, { runtime: 'web', platform: 'windows' },
    { runtime: 'desktop', platform: 'macos' }, { runtime: 'desktop', platform: 'windows' },
  ] as const)('uses the shared three-key rename binding on $runtime/$platform', async ({ runtime, platform }) => {
    const b = await bench(runtime, platform)
    const primary = { meta: platform === 'macos', control: platform === 'windows' }
    const consume = vi.fn()
    for (const shift of [false, true]) {
      expect(b.registry.dispatch(key('KeyR', { ...primary, shift }), context, consume)).toEqual({ status: 'pass' })
    }
    expect(consume).not.toHaveBeenCalled()
    expect(b.controls.state.getSnapshot().renameTarget).toBeNull()
    expect(b.registry.dispatch(key('KeyG', { ...primary, alt: true }), context, consume).status).toBe('handled')
    expect(b.controls.state.getSnapshot().renameTarget?.sessionId).toBe('a')
  })

  it.each(['web', 'desktop'] as const)('renames only a nonblank main Conversation without an obscuring modal on %s', async (runtime) => {
    const b = await bench(runtime)
    const gesture = key('KeyG', { alt: true })
    const invoke = (modal: string | null = null) => b.registry.dispatch(gesture, { ...context, modal }, vi.fn())
    b.list.set({ ...b.list.getSnapshot(), byId: { [sid('a')]: { ...row('a', true), blank: true } } })
    expect(invoke().status).toBe('blocked')
    expect(b.controls.state.getSnapshot().renameTarget).toBeNull()
    b.select('a')
    b.panelInfo.set({ activePanelId: 'plugins' as MainPanelId })
    expect(invoke().status).toBe('blocked')
    expect(b.controls.state.getSnapshot().renameTarget).toBeNull()
    b.panelInfo.set({ activePanelId: null })
    expect(invoke('settings').status).toBe('blocked')
    expect(b.controls.state.getSnapshot().renameTarget).toBeNull()
    expect(invoke().status).toBe('handled')
    expect(b.controls.state.getSnapshot().renameTarget?.sessionId).toBe('a')
  })

  it('uses the owner for new/search/add from terminals and modals while preserving repeat and directory occupancy', async () => {
    const b = await bench()
    const consume = vi.fn()
    expect(b.registry.dispatch(key('KeyN'), context, consume).status).toBe('handled')
    b.registry.dispatch(key('KeyN', { repeat: true }), context, consume)
    expect(b.navigation.startSession).toHaveBeenCalledOnce()
    expect(b.registry.dispatch(key('KeyN'), { ...context, modal: 'settings' }, consume).status).toBe('handled')
    expect(b.registry.dispatch(key('KeyN'), { ...context, region: 'terminal' }, consume).status).toBe('handled')
    expect(b.navigation.startSession).toHaveBeenCalledTimes(3)
    b.registry.dispatch(key('KeyK'), context, consume)
    expect(b.controls.state.getSnapshot().searchRequest).toBe(1)
    b.registry.dispatch(key('KeyO'), context, consume)
    expect(b.controls.state.getSnapshot().addRequested).toBe(true)
    b.controls.closeAdd()
    b.controls.directoryBusy(true)
    expect(b.registry.dispatch(key('KeyO'), context, consume).status).toBe('blocked')
    expect(b.controls.state.getSnapshot().addRequested).toBe(false)
    b.controls.directoryBusy(false)
    b.directory.set(false)
    expect(b.registry.dispatch(key('KeyO'), context, consume).status).toBe('blocked')
  })

  it('captures rename and archive targets while the main Session changes', async () => {
    const b = await bench()
    for (const command of ['session.rename', 'session.archive']) {
      b.select('a')
      const resolution = b.commands.get(command)!.resolve(context)
      b.select('b')
      expect(resolution.status).toBe('handled')
      if (resolution.status === 'handled') resolution.run()
    }
    expect(b.controls.state.getSnapshot().renameTarget).toEqual({ sessionId: 'a', currentTitle: 'a' })
    expect(b.navigation.archiveSession).toHaveBeenCalledWith('a')
  })

  it('leaves loaded history unchanged when commands mount, Sessions change, or Fork runs', async () => {
    const b = await bench()
    b.history.set({ ...b.history.getSnapshot(), hasMore: true })
    b.select('b')
    b.select('a')
    expect(b.registry.dispatch(key('KeyF', { alt: true }), context, vi.fn()).status).toBe('handled')
    await Promise.resolve()
    expect(b.loadOlder).not.toHaveBeenCalled()
    expect(b.navigation.forkSession).toHaveBeenCalledWith('a')
  })

  it('captures the source Session and lets the Host choose its last completed turn', async () => {
    const b = await bench()
    const resolution = b.commands.get('session.fork')!.resolve(context)
    b.select('b')
    if (resolution.status !== 'handled') throw new Error('nonblank Session was unavailable')
    resolution.run()
    expect(b.navigation.forkSession).toHaveBeenCalledWith('a')
  })

  it('blocks absent or blank Sessions and permits retry while running after the Host refuses a fork', async () => {
    const b = await bench()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    b.navigation.forkSession.mockRejectedValueOnce(new SessionForkError(
      new RemoteError('session/fork-unavailable', 'no completed turn', { sessionId: sid('a') }), sid('a'),
    ))
    const invoke = () => b.registry.dispatch(key('KeyF', { alt: true }), context, vi.fn())
    expect(invoke().status).toBe('handled')
    await vi.waitFor(() => { expect(b.reportForkFailure).toHaveBeenCalledExactlyOnceWith('unavailable') })
    expect(warning).not.toHaveBeenCalled()
    b.navigation.forkSession.mockRejectedValueOnce(new Error('connection closed'))
    expect(invoke().status).toBe('handled')
    await vi.waitFor(() => { expect(b.reportForkFailure).toHaveBeenNthCalledWith(2, 'failed') })
    expect(warning).toHaveBeenCalledOnce()
    b.list.set({ ...b.list.getSnapshot(), byId: { [sid('a')]: { ...row('a', true), running: true } } })
    expect(invoke().status).toBe('handled')
    expect(b.navigation.forkSession).toHaveBeenCalledTimes(3)
    b.list.set({ ...b.list.getSnapshot(), byId: { [sid('a')]: { ...row('a', true), blank: true } } })
    expect(invoke()).toMatchObject({ status: 'blocked', reason: en['shortcut.noCompletedTurn'] })
    b.list.set({ ...b.list.getSnapshot(), byId: {} })
    expect(invoke()).toMatchObject({ status: 'blocked', reason: en['shortcut.noSession'] })
    expect(b.loadOlder).not.toHaveBeenCalled()
  })
})

it('opens an empty rename draft for unnamed history instead of its directory label', async () => {
  const b = await bench()
  const unnamed = row('a', true)
  delete unnamed.title
  unnamed.displayTitle = 'Default workspace'
  b.list.set({ ...b.list.getSnapshot(), byId: { [unnamed.id]: unnamed } })
  const command = b.commands.get('session.rename')!.resolve(context)
  expect(command.status).toBe('handled')
  if (command.status === 'handled') command.run()
  expect(b.controls.state.getSnapshot().renameTarget).toEqual({ sessionId: 'a', currentTitle: '' })
})

it.each([
  ['desktop', 'macos'], ['web', 'macos'], ['desktop', 'windows'], ['web', 'windows'],
] as const)('toggles the main Session reading state with the %s/%s binding', async (runtime, platform) => {
  const b = await bench(runtime, platform)
  const gesture = key('KeyU', { shift: true, meta: platform === 'macos', control: platform === 'windows' })
  expect(b.registry.dispatch(gesture, context, vi.fn()).status).toBe('handled')
  expect(b.markSession).toHaveBeenLastCalledWith(sid('a'), true)
  b.status.setUnread(sid('a'), true)
  expect(b.registry.dispatch(gesture, context, vi.fn()).status).toBe('handled')
  expect(b.markSession).toHaveBeenLastCalledWith(sid('a'), false)
  const command = b.commands.get('session.toggleRead')!.resolve(context)
  b.select('b')
  if (command.status !== 'handled') throw new Error('reading action was unavailable')
  command.run()
  expect(b.markSession).toHaveBeenLastCalledWith(sid('a'), false)
})

it.each(['desktop', 'web'] as const)('leaves Linux %s reading bindings available for customization without a default', async (runtime) => {
  const b = await bench(runtime, 'linux')
  expect(b.registry.catalog.getSnapshot().find(command => command.id === 'session.toggleRead')?.binding).toBeNull()
  expect(b.registry.dispatch(key('KeyU', { shift: true, meta: false, control: true }), context, vi.fn())).toEqual({ status: 'pass' })
  expect(b.markSession).not.toHaveBeenCalled()
})

it('blocks reading shortcuts while unavailable or outside the main Conversation and passes without mark access', async () => {
  const b = await bench()
  const command = b.commands.get('session.toggleRead')!
  b.status.readingReady.set(false)
  expect(command.resolve(context)).toMatchObject({ status: 'blocked', reason: en['shortcut.readingUnavailable'] })
  b.status.readingReady.set(true)
  b.access.set(false)
  expect(command.resolve(context)).toEqual({ status: 'pass' })
  expect(command.resolve({ ...context, modal: 'settings' })).toEqual({ status: 'pass' })
  b.access.set(true)
  expect(command.resolve({ ...context, modal: 'settings' })).toMatchObject({ status: 'blocked', reason: en['shortcut.closeDialog'] })
  b.panelInfo.set({ activePanelId: 'plugins' as MainPanelId })
  expect(command.resolve(context)).toMatchObject({ status: 'blocked', reason: en['shortcut.closePanel'] })
  b.panelInfo.set({ activePanelId: null })
  b.workspaces.set({ archivedSessionIds: [sid('a')] })
  expect(command.resolve(context)).toMatchObject({ status: 'blocked', reason: en['shortcut.archivedReading'] })
  b.workspaces.set({ archivedSessionIds: [] })
  b.list.set({ ...b.list.getSnapshot(), byId: { [sid('a')]: { ...row('a', true), blank: true } } })
  expect(command.resolve(context)).toMatchObject({ status: 'blocked', reason: en['shortcut.noSession'] })
  b.select('none')
  expect(command.resolve(context)).toMatchObject({ status: 'blocked', reason: en['shortcut.noSession'] })
  expect(b.markSession).not.toHaveBeenCalled()
})
