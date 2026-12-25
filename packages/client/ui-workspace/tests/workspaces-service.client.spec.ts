import { setImmediate } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type {
  ISessions, SessionListState, SessionReference, SessionSummary,
} from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionCreateError, SessionDeleteError } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SubagentAddress } from '@deepseek-ai/dsh-subagent/client'
import type {
  IWorkspaces, WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { ClientRemote, DirectoryListing } from '@deepseek-ai/dsh-api-remotes/client'
import { RemoteError, SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LayoutController } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { DraftInitializationOptions, SessionInputResolver } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { RowToast } from '../src/client/contract/slots.ts'
import { DirectoryBrowseError, UiWorkspaceService } from '../src/client/navigation.ts'
import { en, zh } from '../src/client/locales.ts'
import { createWorkspaceViewStore, FLAT_SESSION_ORDER_KEY } from '../src/client/stores.ts'
import { UNGROUPED_KEY } from '../src/client/tree.ts'
import { brandString } from '@deepseek-ai/dsh-brand'

const sid = (id: string): SessionId => brandString<SessionId>(id)
const wid = (id: string): WorkspaceId => id as WorkspaceId

const contexts: Context[] = []

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function persistSelection(selection: {
  readonly sessionId?: SessionId
  readonly subagentAddress?: SubagentAddress
}): Map<string, string> {
  const backing = new Map([['dsh.sessions.current', JSON.stringify(selection)]])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => { backing.set(key, value) },
    removeItem: (key: string) => { backing.delete(key) },
  })
  return backing
}

function workspace(
  id: string,
  sessionIds: readonly SessionId[] = [],
  createdAt = '2026-01-01T00:00:00.000Z',
): WorkspaceView {
  return {
    workspaceId: wid(id),
    path: `/w/${id}`,
    title: id,
    sessionIds,
    createdAt,
    updatedAt: createdAt,
  }
}

function summary(id: string, overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: sid(id),
    displayTitle: id,
    running: false,
    blank: false,
    updatedAt: 0,
    ...overrides,
    retainedBy: overrides.retainedBy ?? {},
  }
}

function sessionState(
  summaries: readonly SessionSummary[] = [],
  phase: SessionListState['phase'] = 'ready',
): SessionListState {
  return {
    ids: summaries.map(item => item.id),
    byId: Object.fromEntries(summaries.map(item => [item.id, item])),
    phase,
    projectionsBySession: {},
  }
}

/** Manual tab-order methods of the open-tabs slice, viewed locally for the base proof. */
interface TabOrderApi {
  reorderTabs(nextOrder: readonly SessionId[]): void
  openTabInBackground(sessionId: SessionId): void
}

/** The navigation service as the tab-order specs use it; implementation adds these methods. */
function tabOrderApi(ui: UiWorkspaceService): UiWorkspaceService & TabOrderApi {
  return ui as UiWorkspaceService & TabOrderApi
}

function workspaceState(
  items: WorkspaceSnapshot['items'] = [],
  archivedSessionIds: readonly SessionId[] = [],
  phase: WorkspaceSnapshot['phase'] = 'ready',
): WorkspaceSnapshot {
  return {
    items,
    archivedSessionIds,
    pinnedSessionIds: [],
    phase,
    state: phase === 'ready' ? 'idle' : 'loading',
    error: null,
  }
}

class MutableSource<T> {
  private readonly listeners = new Set<() => void>()

  constructor(private value: T) {}

  getSnapshot(): T {
    return this.value
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  set(value: T): void {
    this.value = value
    for (const listener of [...this.listeners]) listener()
  }

  update(update: (value: T) => T): void {
    this.set(update(this.value))
  }

  listenersSnapshot(): readonly (() => void)[] {
    return [...this.listeners]
  }
}

interface RetainedSession {
  readonly reference: SessionReference
  readonly release: ReturnType<typeof vi.fn<() => void>>
}

class FakeSessions implements ISessions {
  readonly list: MutableSource<SessionListState>
  readonly create: ReturnType<typeof vi.fn<ISessions['create']>>
  readonly fork = vi.fn<ISessions['fork']>(async () => sid('forked'))
  readonly retained: RetainedSession[] = []
  readonly refreshProjections = vi.fn<ISessions['refreshProjections']>(() => Promise.resolve())
  readonly retain = vi.fn<ISessions['retain']>((target) => {
    const release = vi.fn<() => void>()
    const sessionId = typeof target === 'string' ? target : target.childSessionId
    const binding = { sessionId } as SessionReference['binding']
    const reference: SessionReference = {
      sessionId,
      binding,
      ready: Promise.resolve(binding),
      release,
      [Symbol.dispose]: release,
    }
    this.retained.push({ reference, release })
    return reference
  })
  readonly subagentAddress = vi.fn<ISessions['subagentAddress']>()
  readonly binding = vi.fn<ISessions['binding']>(sessionId =>
    this.retained.findLast(item => item.reference.sessionId === sessionId
      && item.release.mock.calls.length === 0)?.reference.binding)
  readonly deleteCalls: SessionId[] = []
  onDelete: ISessions['delete'] = async (sessionId) => {
    this.list.update((state) => {
      const { [sessionId]: _dead, ...rest } = state.byId
      return { ...state, ids: state.ids.filter(id => id !== sessionId), byId: rest }
    })
  }
  readonly retainInfo = vi.fn<ISessions['retainInfo']>((sessionId) => {
    const referenceCount = this.retained.filter(item =>
      item.reference.sessionId === sessionId && item.release.mock.calls.length === 0).length
    const snapshot = Object.freeze({ referenceCount, retainedBy: {} })
    return { getSnapshot: () => snapshot, subscribe: () => () => {} }
  })
  declare readonly using: ISessions['using']
  declare readonly searchResultLimit: ISessions['searchResultLimit']
  declare readonly refresh: ISessions['refresh']
  declare readonly search: ISessions['search']
  declare readonly scope: ISessions['scope']
  declare readonly scopeOf: ISessions['scopeOf']
  declare readonly sessionOf: ISessions['sessionOf']

  constructor(initial: SessionListState) {
    this.list = new MutableSource(initial)
    this.create = vi.fn<ISessions['create']>(async options =>
      options?.sessionId ?? sid(`created-${String(options?.workspaceId ?? 'none')}`))
  }

  delete(sessionId: SessionId): Promise<void> {
    this.deleteCalls.push(sessionId)
    return this.onDelete(sessionId)
  }
}

class FakeWorkspaces implements IWorkspaces {
  readonly initializeDefault = vi.fn<IWorkspaces['initializeDefault']>(async () => undefined)
  readonly list: MutableSource<WorkspaceSnapshot>
  readonly archiveCalls: SessionId[] = []
  readonly unarchiveCalls: SessionId[] = []
  onArchive: IWorkspaces['archiveSession'] = async (sessionId) => {
    this.list.update(state => ({
      ...state,
      archivedSessionIds: [...state.archivedSessionIds, sessionId],
    }))
  }

  onUnarchive: IWorkspaces['unarchiveSession'] = async (sessionId) => {
    this.list.update(state => ({
      ...state,
      archivedSessionIds: state.archivedSessionIds.filter(id => id !== sessionId),
    }))
  }

  readonly archiveAllSessions = vi.fn<IWorkspaces['archiveAllSessions']>(async () => [])
  declare readonly create: IWorkspaces['create']
  declare readonly rename: IWorkspaces['rename']
  declare readonly delete: IWorkspaces['delete']
  declare readonly insertBefore: IWorkspaces['insertBefore']
  declare readonly insertSessionBefore: IWorkspaces['insertSessionBefore']
  readonly pinCalls: SessionId[] = []
  readonly unpinCalls: SessionId[] = []
  onPin: IWorkspaces['pinSession'] = async (sessionId) => {
    this.list.update(state => ({
      ...state,
      pinnedSessionIds: [sessionId, ...state.pinnedSessionIds.filter(id => id !== sessionId)],
    }))
  }

  constructor(initial: WorkspaceSnapshot) {
    this.list = new MutableSource(initial)
  }

  archiveSession(sessionId: SessionId): Promise<void> {
    this.archiveCalls.push(sessionId)
    return this.onArchive(sessionId)
  }

  unarchiveSession(sessionId: SessionId): Promise<void> {
    this.unarchiveCalls.push(sessionId)
    return this.onUnarchive(sessionId)
  }

  pinSession(sessionId: SessionId): Promise<void> {
    this.pinCalls.push(sessionId)
    return this.onPin(sessionId)
  }

  async unpinSession(sessionId: SessionId): Promise<void> {
    this.unpinCalls.push(sessionId)
    this.list.update(state => ({
      ...state,
      pinnedSessionIds: state.pinnedSessionIds.filter(id => id !== sessionId),
    }))
  }
}

const listing: DirectoryListing = {
  path: '/home/u',
  home: '/home/u',
  crumbs: [{ name: '/', path: '/', hidden: false }],
  entries: [{ name: 'project', path: '/home/u/project', hidden: false }],
  truncated: false,
}

/** The directory-picking Remote namespace, recorded and scripted per case. */
class FakeDirectoryPicker {
  readonly calls: { method: string; payload: unknown }[] = []

  onPick: () => Promise<RemoteResult<string | null>> = () => Promise.resolve({ ok: true, value: null })
  onList: () => Promise<RemoteResult<DirectoryListing>> = () => Promise.resolve({ ok: true, value: listing })
  onCreateDirectory: () => Promise<RemoteResult<string>> =
    () => Promise.resolve({ ok: true, value: '/home/u/new' })

  readonly remote: ClientRemote['directoryPicker'] = {
    pick: () => this.record('pick', {}, this.onPick()),
    list: (path?: string) => this.record('list', { path }, this.onList()),
    createDirectory: (path: string, name: string) =>
      this.record('createDirectory', { path, name }, this.onCreateDirectory()),
  }

  callsOf(method: string): unknown[] {
    return this.calls.filter(call => call.method === method).map(call => call.payload)
  }

  private record<T>(method: string, payload: unknown, result: Promise<T>): Promise<T> {
    this.calls.push({ method, payload })
    return result
  }
}

interface BenchOptions {
  readonly conversation?: boolean
  readonly configureWorkspaces?: (workspaces: FakeWorkspaces) => void
  readonly workspaces?: WorkspaceSnapshot
  readonly sessions?: SessionListState
  readonly configureSessions?: (sessions: FakeSessions) => void
}

function bench(options: BenchOptions = {}) {
  const ctx = new Context()
  contexts.push(ctx)
  const locale = new LocaleRuntime(ctx)
  locale.setLocale('en')
  ctx.effect(() => locale.register('workspace', { en, zh }))
  ctx.provide('locale', locale)
  const requestDraftInitialization = vi.fn<SessionInputResolver['requestDraftInitialization']>(() => 'applied')
  if (options.conversation !== false) ctx.provide('conversation', { input: { requestDraftInitialization } })
  const layout = new LayoutController({
    selectPanel: vi.fn(), retainMainPanels: vi.fn(),
    setSidebar: vi.fn(), toggleSidebar: vi.fn(), setViewportWidth: vi.fn(),
    setRightbar: vi.fn(), openRightbar: vi.fn(), closeRightbar: vi.fn(),
  }, () => true, createSnapshotStore({ activePanelId: null }))
  const selectPanel = vi.spyOn(layout, 'selectPanel')
  ctx.provide('layout', layout)
  ctx.effect(() => () => { layout.dispose() })
  const directoryPicker = new FakeDirectoryPicker()
  const workspaces = new FakeWorkspaces(options.workspaces ?? workspaceState([], [], 'pending'))
  const sessions = new FakeSessions(options.sessions ?? sessionState([], 'pending'))
  options.configureWorkspaces?.(workspaces)
  options.configureSessions?.(sessions)
  const view = createWorkspaceViewStore().create()
  const notify = vi.fn<(toast: RowToast) => void>()
  const status = new MutableSource<SessionStatusSnapshot>(new Map())
  ctx.provide('uiSession', { sessionStatus: status } as never)
  const uiWorkspace = new UiWorkspaceService(
    ctx,
    directoryPicker.remote,
    workspaces,
    sessions,
    view.actions,
    notify,
    createSnapshotStore<number | undefined>(10),
  )
  return { ctx, directoryPicker, sessions, uiWorkspace, workspaces, layout, selectPanel, view, notify, requestDraftInitialization, status }
}

function lastOpening(open: MockInstance<UiWorkspaceService['openWorkspace']>): Promise<void> {
  const result = open.mock.results.at(-1)
  if (result?.type !== 'return') throw new Error('startSession did not start Workspace navigation')
  return result.value
}

describe('UiWorkspaceService', () => {
  it('prepares and selects the default Workspace after both startup baselines', async () => {
    const b = bench({ configureWorkspaces: (workspaces) => {
      workspaces.initializeDefault.mockImplementation(async () => {
        const item = workspace('default')
        workspaces.list.set(workspaceState([item]))
        return item
      })
    } })
    expect(b.workspaces.initializeDefault).not.toHaveBeenCalled()
    b.sessions.list.set(sessionState())
    expect(b.workspaces.initializeDefault).not.toHaveBeenCalled()
    b.workspaces.list.set(workspaceState())
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('created-default'), { source: 'mainView', facets: { conversation: true } })
    })
    expect(b.workspaces.initializeDefault).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal))
    expect(b.sessions.create).toHaveBeenCalledWith({ workspaceId: wid('default') })
    expect(b.notify).not.toHaveBeenCalled()
  })

  it('leaves an ineligible empty installation without a Session or failure notice', async () => {
    const b = bench({ workspaces: workspaceState(), sessions: sessionState() })
    await setImmediate()
    b.workspaces.list.set(workspaceState())
    b.sessions.list.set(sessionState())
    await setImmediate()
    expect(b.workspaces.initializeDefault).toHaveBeenCalledOnce()
    expect(b.sessions.create).not.toHaveBeenCalled()
    expect(b.notify).not.toHaveBeenCalled()
  })

  it('requires explicit selection when the startup Session list contains history', async () => {
    const b = bench({ workspaces: workspaceState(), sessions: sessionState([summary('history')]) })
    await setImmediate()
    expect(b.workspaces.initializeDefault).not.toHaveBeenCalled()
    expect(b.sessions.create).not.toHaveBeenCalled()
  })

  it('publishes a startup directory failure once without creating a Session', async () => {
    const b = bench({ workspaces: workspaceState(), sessions: sessionState(), configureWorkspaces: (workspaces) => {
      workspaces.initializeDefault.mockRejectedValueOnce(new Error('denied'))
    } })
    await vi.waitFor(() => { expect(b.notify).toHaveBeenCalledExactlyOnceWith({ kind: 'defaultWorkspaceFailed' }) })
    b.workspaces.list.set(workspaceState())
    await setImmediate()
    expect(b.workspaces.initializeDefault).toHaveBeenCalledOnce()
    expect(b.sessions.create).not.toHaveBeenCalled()
    expect(b.notify).toHaveBeenCalledExactlyOnceWith({ kind: 'defaultWorkspaceFailed' })
  })

  it.each(['session', 'panel', 'disposal'] as const)('cancels startup directory preparation after %s navigation', async (kind) => {
    const pending = Promise.withResolvers<WorkspaceView>()
    const b = bench({ workspaces: workspaceState(), sessions: sessionState(), configureWorkspaces: (workspaces) => {
      workspaces.initializeDefault.mockReturnValueOnce(pending.promise)
    } })
    if (kind === 'session') b.uiWorkspace.openSession(sid('manual'))
    else if (kind === 'panel') b.layout.selectPanel('other-panel' as MainPanelId)
    else await b.ctx.fiber.dispose()
    expect(b.workspaces.initializeDefault.mock.calls[0]![0]?.aborted).toBe(true)
    pending.resolve(workspace('default'))
    await setImmediate()
    expect(b.sessions.create).not.toHaveBeenCalled()
    expect(b.sessions.retain.mock.calls.map(args => args[0])).toEqual(kind === 'session' ? [sid('manual')] : [])
    expect(b.notify).not.toHaveBeenCalled()
  })

  it.each(['session', 'panel', 'disposal'] as const)('suppresses a startup directory failure after %s navigation', async (kind) => {
    const pending = Promise.withResolvers<WorkspaceView>()
    const b = bench({ workspaces: workspaceState(), sessions: sessionState(), configureWorkspaces: (workspaces) => {
      workspaces.initializeDefault.mockReturnValueOnce(pending.promise)
    } })
    if (kind === 'session') b.uiWorkspace.openSession(sid('manual'))
    else if (kind === 'panel') b.layout.selectPanel('other-panel' as MainPanelId)
    else await b.ctx.fiber.dispose()
    pending.reject(new Error('late failure'))
    await setImmediate()
    expect(b.sessions.create).not.toHaveBeenCalled()
    expect(b.notify).not.toHaveBeenCalled()
  })

  it.each([false, true])('reports Session failure without a directory error and retains the Workspace (superseded: %s)', async (superseded) => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const created = Promise.withResolvers<SessionId>()
    const b = bench({ workspaces: workspaceState(), sessions: sessionState(), configureWorkspaces: (workspaces) => {
      workspaces.initializeDefault.mockImplementationOnce(async () => {
        const item = workspace('default')
        workspaces.list.set(workspaceState([item]))
        return item
      })
    }, configureSessions: (sessions) => { sessions.create.mockReturnValueOnce(created.promise) } })
    await vi.waitFor(() => { expect(b.sessions.create).toHaveBeenCalledOnce() })
    if (superseded) b.layout.selectPanel('other-panel' as MainPanelId)
    const failure = new Error('session failed')
    created.reject(failure)
    await vi.waitFor(() => {
      expect(warning).toHaveBeenCalledExactlyOnceWith('initial Session restoration failed:', failure)
    })
    expect(b.workspaces.list.getSnapshot().items).toEqual([workspace('default')])
    expect(b.notify).not.toHaveBeenCalled()
    expect(b.sessions.retain).not.toHaveBeenCalled()
  })

  it('retains an explicit main target before revealing its Conversation', () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('target'))
    expect(b.selectPanel).toHaveBeenCalledWith(null)
    expect(b.sessions.retain).toHaveBeenCalledWith(sid('target'), { source: 'mainView', facets: { conversation: true } })
    expect(b.sessions.refreshProjections).not.toHaveBeenCalled()
  })

  it('keeps a left Session as a recent view until navigation returns to it or disposes', async () => {
    const b = bench({ sessions: sessionState([summary('a'), summary('b'), summary('blank', { blank: true })]) })
    const live = (): SessionId[] => b.sessions.retained
      .filter(item => item.release.mock.calls.length === 0)
      .map(item => item.reference.sessionId)
    b.uiWorkspace.openSession(sid('a'))
    b.uiWorkspace.openSession(sid('b'))
    expect(b.sessions.retain).toHaveBeenLastCalledWith(sid('a'), { source: 'recentViews' })
    expect(live()).toEqual([sid('b'), sid('a')])
    b.uiWorkspace.openSession(sid('a'))
    expect(live()).toEqual([sid('a'), sid('b')])
    b.uiWorkspace.openSession(sid('blank'))
    b.uiWorkspace.openSession(sid('b'))
    expect(live()).toEqual([sid('a'), sid('b')])
    await b.ctx.fiber.dispose()
    expect(live()).toEqual([])
  })

  it('keeps ten recent views when the main view returns to one and ignores reselecting the current Session', () => {
    const ids = Array.from({ length: 12 }, (_, index) => `r${index}`)
    const b = bench({ sessions: sessionState(ids.map(id => summary(id))) })
    const recent = (): SessionId[] => b.sessions.retained
      .filter(item => item.release.mock.calls.length === 0 && b.sessions.retain.mock.calls[b.sessions.retained.indexOf(item)]?.[1].source === 'recentViews')
      .map(item => item.reference.sessionId)
    for (const id of ids.slice(0, 11)) b.uiWorkspace.openSession(sid(id))
    expect(recent()).toHaveLength(10)
    expect(recent()).not.toContain(sid('r10'))
    b.uiWorkspace.openSession(sid('r5'))
    expect(recent()).toHaveLength(10)
    expect(recent()).toContain(sid('r10'))
    expect(recent()).not.toContain(sid('r5'))
    const calls = b.sessions.retain.mock.calls.length
    b.uiWorkspace.openSession(sid('r5'))
    expect(b.sessions.retain.mock.calls.slice(calls)).toEqual([[sid('r5'), { source: 'mainView', facets: { conversation: true } }]])
    expect(recent()).toHaveLength(10)
  })

  it('returns to a recent view through the same generation without reopening its history', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value) },
      removeItem: (key: string) => { storage.delete(key) },
      clear: () => { storage.clear() },
    })
    const runtime = await SlotTestRuntime.create()
    const sessions = runtime.sessions
    const opened = vi.fn()
    await sessions.add({ id: 'a', initialOpen: opened })
    await sessions.add({ id: 'b' })
    const b = bench()
    runtime.ctx.provide('layout', b.layout)
    const owner = runtime.ctx.isolate('uiWorkspace').isolate('uiSession')
    owner.provide('uiSession', { sessionStatus: b.status } as never)
    const uiWorkspace = new UiWorkspaceService(
      owner, b.directoryPicker.remote, b.workspaces, sessions, b.view.actions, b.notify,
      createSnapshotStore<number | undefined>(10),
    )
    uiWorkspace.openSession(sid('a'))
    const binding = sessions.binding('a')
    expect(sessions.retainInfo(sid('a')).getSnapshot().retainedFacets?.conversation).toBe(1)
    uiWorkspace.openSession(sid('b'))
    expect(sessions.binding('a')).toBe(binding)
    expect(sessions.retainInfo(sid('a')).getSnapshot().retainedFacets?.conversation).toBeUndefined()
    uiWorkspace.openSession(sid('a'))
    expect(sessions.binding('a')).toBe(binding)
    expect(sessions.retainInfo(sid('a')).getSnapshot().retainedFacets?.conversation).toBe(1)
    expect(opened).toHaveBeenCalledOnce()
    await runtime.dispose()
    expect(sessions.retainInfo(sid('a')).getSnapshot().referenceCount).toBe(0)
  })

  it('reconciles recent views from Session and Workspace list changes until disposal', async () => {
    const b = bench({ sessions: sessionState([summary('a'), summary('b'), summary('c')]) })
    const live = (id: string): boolean => b.sessions.retained.some((item, index) => item.reference.sessionId === sid(id)
      && item.release.mock.calls.length === 0 && b.sessions.retain.mock.calls[index]?.[1].source === 'recentViews')
    b.uiWorkspace.openSession(sid('a'))
    b.uiWorkspace.openSession(sid('b'))
    b.uiWorkspace.openSession(sid('c'))
    expect(live('a') && live('b')).toBe(true)
    b.workspaces.list.update(state => ({ ...state, archivedSessionIds: [sid('a')] }))
    expect(live('a')).toBe(false)
    b.sessions.list.set(sessionState([summary('c')]))
    expect(live('b')).toBe(false)
    b.status.set(new Map([[sid('c'), { running: true, pendingInteraction: undefined, completionUnread: false, completionFailed: false }]]))
    await b.ctx.fiber.dispose()
    expect(b.sessions.list.listenersSnapshot()).toHaveLength(0)
    expect(b.workspaces.list.listenersSnapshot()).toHaveLength(0)
    expect(b.status.listenersSnapshot()).toHaveLength(0)
  })

  it('keeps the current panel when retaining the target fails', () => {
    const b = bench()
    b.sessions.retain.mockImplementationOnce(() => { throw new Error('open failed') })
    expect(() => { b.uiWorkspace.openSession(sid('target')) }).toThrow('open failed')
    expect(b.selectPanel).not.toHaveBeenCalled()
  })

  it('releases a newly retained target when Workspace preparation throws', async () => {
    const b = bench({
      workspaces: workspaceState([workspace('a')]),
      sessions: sessionState([], 'pending'),
    })
    b.uiWorkspace.openSession(sid('current'))
    const failure = new Error('preparation failed')

    await expect(b.uiWorkspace.openWorkspace(wid('a'), () => { throw failure })).rejects.toBe(failure)

    expect(b.sessions.retained.map(item => item.reference.sessionId)).toEqual([sid('current'), sid('created-a')])
    expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()
    expect(b.sessions.retained[1]!.release).toHaveBeenCalledOnce()
  })

  it('opens only the latest Workspace when creation finishes out of order', async () => {
    const b = bench({ workspaces: workspaceState([workspace('a'), workspace('b')]) })
    const first = Promise.withResolvers<SessionId>()
    const second = Promise.withResolvers<SessionId>()
    b.sessions.create.mockImplementation(options => options?.workspaceId === wid('a') ? first.promise : second.promise)
    const prepareA = vi.fn()
    const prepareB = vi.fn()
    const openingA = b.uiWorkspace.openWorkspace(wid('a'), prepareA)
    const openingB = b.uiWorkspace.openWorkspace(wid('b'), prepareB)
    second.resolve(sid('newer'))
    await openingB
    first.resolve(sid('older'))
    await openingA
    expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('newer'), { source: 'mainView', facets: { conversation: true } })
    expect(prepareB).toHaveBeenCalledExactlyOnceWith(sid('newer'))
    expect(prepareA).not.toHaveBeenCalled()
  })

  it('does not reopen a Workspace after a later panel or Session navigation', async () => {
    for (const panel of [true, false]) {
      const b = bench({ workspaces: workspaceState([workspace('a')]) })
      const created = Promise.withResolvers<SessionId>()
      b.sessions.create.mockReturnValueOnce(created.promise)
      const opening = b.uiWorkspace.openWorkspace(wid('a'))
      if (panel) b.layout.selectPanel('other-panel' as MainPanelId)
      else b.uiWorkspace.openSession(sid('chosen'))
      created.resolve(sid('late'))
      await opening
      expect(b.sessions.retain.mock.calls.map(args => args[0])).toEqual(panel ? [] : [sid('chosen')])
    }
  })

  it('does not deliver pending Workspace and fork targets after disposal', async () => {
    for (const kind of ['workspace', 'fork'] as const) {
      const b = bench({ workspaces: workspaceState([workspace('a')]) })
      const created = Promise.withResolvers<SessionId>()
      b.sessions.create.mockReturnValueOnce(created.promise)
      b.sessions.fork.mockReturnValueOnce(created.promise)
      const pending = kind === 'workspace' ? b.uiWorkspace.openWorkspace(wid('a')) : b.uiWorkspace.forkSession(sid('source'))
      await b.ctx.fiber.dispose()
      created.resolve(sid('late'))
      await pending
      expect(b.sessions.retain).not.toHaveBeenCalled()
    }
  })

  it.each(['disposal', 'a later navigation'] as const)('keeps a creation refused after %s silent', async (kind) => {
    const b = bench({ workspaces: workspaceState([workspace('a')]) })
    const created = Promise.withResolvers<SessionId>()
    b.sessions.create.mockReturnValueOnce(created.promise)
    const pending = b.uiWorkspace.openWorkspace(wid('a'))
    if (kind === 'disposal') await b.ctx.fiber.dispose()
    else b.uiWorkspace.openSession(sid('elsewhere'))
    created.reject(new Error('late refusal'))
    await expect(pending).rejects.toThrow('late refusal')
    expect(b.notify).not.toHaveBeenCalled()
  })

  it('ignores a rejected startup selection and stale catalog callbacks after disposal', async () => {
    const created = Promise.withResolvers<SessionId>()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const b = bench({
      workspaces: workspaceState([workspace('a')], [], 'ready'),
      sessions: sessionState([], 'pending'),
      configureSessions: (sessions) => { sessions.create.mockReturnValue(created.promise) },
    })
    const staleReconcile = b.sessions.list.listenersSnapshot()[0]!
    b.sessions.list.set(sessionState())
    await b.ctx.fiber.dispose()
    staleReconcile()
    created.reject(new Error('late failure'))
    await Promise.resolve()

    expect(warning).not.toHaveBeenCalled()
  })

  it('does not run startup selection after a main Session was chosen while catalogs loaded', () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('chosen'))

    b.workspaces.list.set(workspaceState([workspace('a')]))
    b.sessions.list.set(sessionState())

    expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('chosen'), { source: 'mainView', facets: { conversation: true } })
    expect(b.sessions.create).not.toHaveBeenCalled()
  })

  it('forks with title increment without selecting or retaining the child, and rejects failure', async () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('source'))
    b.sessions.retain.mockClear()
    b.selectPanel.mockClear()
    await b.uiWorkspace.forkSession(sid('source'))
    expect(b.sessions.fork).toHaveBeenCalledWith({ sessionId: sid('source'), increaseTitle: true, onCreated: expect.any(Function) as (childId: SessionId) => void })
    expect(b.sessions.retain).not.toHaveBeenCalled()
    b.sessions.fork.mockRejectedValueOnce(new Error('fork failed'))
    await expect(b.uiWorkspace.forkSession(sid('source'))).rejects.toThrow('fork failed')
    expect(b.sessions.retain).not.toHaveBeenCalled()
    expect(b.selectPanel).not.toHaveBeenCalled()
    expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()
  })

  it.each([undefined, false, true])('forwards migration permission %s without retaining or selecting a Session', async (allowMigration) => {
    const b = bench()
    const onCreated = vi.fn<(childId: SessionId) => void>()
    b.sessions.fork.mockImplementationOnce(async (options) => {
      options.onCreated?.(sid('forked'))
      return sid('forked')
    })
    const options = allowMigration === undefined ? undefined : { allowMigration }

    await expect(b.uiWorkspace.forkSession(sid('source'), onCreated, options)).resolves.toBe(sid('forked'))

    expect(b.sessions.fork).toHaveBeenCalledExactlyOnceWith({
      sessionId: sid('source'), increaseTitle: true, onCreated: expect.any(Function) as (childId: SessionId) => void,
      ...allowMigration === undefined ? {} : { allowMigration },
    })
    expect(onCreated).toHaveBeenCalledExactlyOnceWith(sid('forked'))
    expect(b.sessions.retain).not.toHaveBeenCalled()
    expect(b.selectPanel).not.toHaveBeenCalled()
  })

  it.each([
    ['its Workspace', 'a'],
    ['Ungrouped', ''],
  ])('saves a Manual fork child directly above its source in %s and the flat list', async (_name, key) => {
    const members = [sid('one'), sid('source'), sid('three')]
    const b = bench({
      workspaces: workspaceState(key === '' ? [] : [workspace(wid('a'), members)]),
      sessions: sessionState([
        summary('one', { updatedAt: 3 }), summary('source', { updatedAt: 2 }), summary('three', { updatedAt: 1 }),
      ]),
    })
    b.view.actions.setOrderBy('manual', { [key]: members, [FLAT_SESSION_ORDER_KEY]: members })
    b.sessions.fork.mockImplementationOnce(async (options) => {
      options.onCreated?.(sid('forked'))
      return sid('forked')
    })

    await b.uiWorkspace.forkSession(sid('source'))

    expect(b.view.getSnapshot().sessionOrderByAccount).toMatchObject({
      [key]: ['one', 'forked', 'source', 'three'],
      [FLAT_SESSION_ORDER_KEY]: ['one', 'forked', 'source', 'three'],
    })
  })

  function manualForkBench(options: { pinned?: readonly SessionId[]; flat?: boolean } = {}) {
    const members = [sid('one'), sid('source'), sid('three')]
    const workspaces = workspaceState([workspace(wid('a'), members)])
    const b = bench({
      workspaces: { ...workspaces, pinnedSessionIds: options.pinned ?? [] },
      sessions: sessionState([
        summary('one', { updatedAt: 3 }), summary('source', { updatedAt: 2 }), summary('three', { updatedAt: 1 }),
      ]),
    })
    b.view.actions.setOrderBy('manual', { a: members, [FLAT_SESSION_ORDER_KEY]: members })
    b.sessions.fork.mockImplementationOnce(async (options) => {
      options.onCreated?.(sid('forked'))
      return sid('forked')
    })
    return b
  }

  it('forwards an event cut and places the child above its source', async () => {
    const b = manualForkBench()
    const onCreated = vi.fn<(childId: SessionId) => void>()

    await b.uiWorkspace.forkSession(sid('source'), onCreated, { atSeq: 7 })

    expect(b.sessions.fork).toHaveBeenCalledWith(expect.objectContaining({ sessionId: sid('source'), atSeq: 7 }))
    expect(onCreated).toHaveBeenCalledExactlyOnceWith(sid('forked'))
    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['one', 'forked', 'source', 'three'])
  })

  it('leads the ordinary rows with a fork of a pinned source in the saved order', async () => {
    const b = manualForkBench({ pinned: [sid('source')] })

    await b.uiWorkspace.forkSession(sid('source'))

    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['one', 'forked', 'source', 'three'])
  })

  it('keeps a fork position that an order already saves', async () => {
    const b = manualForkBench()
    b.view.actions.setSessionOrder('a', ['forked', 'one', 'source', 'three'], {})

    await b.uiWorkspace.forkSession(sid('source'))

    expect(b.view.getSnapshot().sessionOrderByAccount).toMatchObject({
      a: ['forked', 'one', 'source', 'three'],
      [FLAT_SESSION_ORDER_KEY]: ['one', 'forked', 'source', 'three'],
    })
  })

  it('moves a fork child that is already a member above its source', async () => {
    const b = manualForkBench()
    b.workspaces.list.set(workspaceState([workspace(wid('a'), [sid('one'), sid('source'), sid('three'), sid('forked')])]))
    b.sessions.list.set(sessionState([
      summary('one', { updatedAt: 3 }), summary('source', { updatedAt: 2 }), summary('three', { updatedAt: 1 }),
      summary('forked', { updatedAt: 4 }),
    ]))

    await b.uiWorkspace.forkSession(sid('source'))

    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['one', 'forked', 'source', 'three'])
  })

  it('leaves an order that does not list the source to the supplementation rule', async () => {
    const b = manualForkBench()
    b.view.actions.setSessionOrder('a', ['one', 'three'], {})
    b.view.actions.setSessionOrder(FLAT_SESSION_ORDER_KEY, ['one', 'three'], {})
    b.sessions.list.set(sessionState([summary('one', { updatedAt: 3 }), summary('three', { updatedAt: 1 })]))

    await b.uiWorkspace.forkSession(sid('source'))

    expect(b.view.getSnapshot().sessionOrderByAccount[FLAT_SESSION_ORDER_KEY]).toEqual(['one', 'three'])
  })

  it.each(['disposal', 'pending Workspace list'] as const)('does not save a fork position after %s', async (kind) => {
    const b = manualForkBench()
    const created = Promise.withResolvers<SessionId>()
    b.sessions.fork.mockReset()
    b.sessions.fork.mockImplementationOnce(async (options) => {
      const childId = await created.promise
      options.onCreated?.(childId)
      return childId
    })
    const before = b.view.getSnapshot().sessionOrderByAccount
    const forking = b.uiWorkspace.forkSession(sid('source'))
    if (kind === 'disposal') await b.ctx.fiber.dispose()
    else b.workspaces.list.set(workspaceState([], [], 'pending'))
    created.resolve(sid('forked'))
    await forking

    expect(b.view.getSnapshot().sessionOrderByAccount).toEqual(before)
  })

  it('leaves Last updated without a saved order when a fork completes', async () => {
    const b = bench({
      workspaces: workspaceState([workspace(wid('a'), [sid('source')])]),
      sessions: sessionState([summary('source')]),
    })
    b.sessions.fork.mockImplementationOnce(async (options) => {
      options.onCreated?.(sid('forked'))
      return sid('forked')
    })

    await b.uiWorkspace.forkSession(sid('source'))

    expect(b.view.getSnapshot()).toMatchObject({ orderBy: 'updated', sessionOrderByAccount: {} })
  })

  it('does not supersede a pending Workspace selection when a sidebar fork completes', async () => {
    const b = bench({ workspaces: workspaceState([workspace('a')]) })
    const created = Promise.withResolvers<SessionId>()
    b.sessions.create.mockReturnValueOnce(created.promise)
    const opening = b.uiWorkspace.openWorkspace(wid('a'))
    await b.uiWorkspace.forkSession(sid('source'))
    created.resolve(sid('chosen'))
    await opening
    expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('chosen'), { source: 'mainView', facets: { conversation: true } })
  })

  it('pins on the Host, then leads the Session in its group and flat saved orders; unpin leaves them', async () => {
    const b = bench({
      workspaces: workspaceState([workspace(wid('a'), [sid('one'), sid('two'), sid('three')])]),
      sessions: sessionState([summary('one', { updatedAt: 3 }), summary('two', { updatedAt: 2 }), summary('three', { updatedAt: 1 })]),
    })
    b.view.actions.setSessionOrder('a', ['one', 'two', 'three'], {})
    await b.uiWorkspace.pinSession(sid('three'))
    expect(b.workspaces.pinCalls).toEqual([sid('three')])
    expect(b.view.getSnapshot().sessionOrderByAccount).toMatchObject({
      a: ['three', 'one', 'two'],
      [FLAT_SESSION_ORDER_KEY]: ['three', 'one', 'two'],
    })
    // Unpin is a Host fact only: the saved positions do not move.
    await b.uiWorkspace.unpinSession(sid('three'))
    expect(b.workspaces.unpinCalls).toEqual([sid('three')])
    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['three', 'one', 'two'])
    // A rejected pin writes no order.
    b.workspaces.onPin = async () => { throw new Error('pin failed') }
    await expect(b.uiWorkspace.pinSession(sid('one'))).rejects.toThrow('pin failed')
    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['three', 'one', 'two'])
  })

  it('keeps newer saved orders when a pending pin completes', async () => {
    const b = bench({
      workspaces: workspaceState([workspace('a', [sid('one'), sid('two'), sid('three')])]),
      sessions: sessionState([summary('one', { updatedAt: 3 }), summary('two', { updatedAt: 2 }), summary('three', { updatedAt: 1 })]),
    })
    const pending = Promise.withResolvers<undefined>()
    const hostPin = b.workspaces.onPin
    b.workspaces.onPin = async (sessionId) => { await pending.promise; await hostPin(sessionId) }
    const pin = b.uiWorkspace.pinSession(sid('three'))
    b.view.actions.setSessionOrder('a', ['two', 'one', 'three'], {})
    b.view.actions.setSessionOrder(FLAT_SESSION_ORDER_KEY, ['two', 'one', 'three'], {})
    pending.resolve(undefined)
    await pin
    expect(b.view.getSnapshot().sessionOrderByAccount).toMatchObject({
      a: ['three', 'two', 'one'],
      [FLAT_SESSION_ORDER_KEY]: ['three', 'two', 'one'],
    })
  })

  it('uses the membership current at completion when a Workspace disappears during a pending pin', async () => {
    const b = bench({
      workspaces: workspaceState([workspace('a', [sid('one'), sid('two')])]),
      sessions: sessionState([summary('one', { updatedAt: 2 }), summary('two', { updatedAt: 1 })]),
    })
    const pending = Promise.withResolvers<undefined>()
    const hostPin = b.workspaces.onPin
    b.workspaces.onPin = async (sessionId) => { await pending.promise; await hostPin(sessionId) }
    const pin = b.uiWorkspace.pinSession(sid('two'))
    b.workspaces.list.update(state => ({ ...state, items: [] }))
    pending.resolve(undefined)
    await pin
    expect(b.view.getSnapshot().sessionOrderByAccount).not.toHaveProperty('a')
    expect(b.view.getSnapshot().sessionOrderByAccount).toMatchObject({
      [UNGROUPED_KEY]: ['two', 'one'],
      [FLAT_SESSION_ORDER_KEY]: ['two', 'one'],
    })
  })

  it('keeps saved Workspace members whose summaries are temporarily missing when pinning in Last updated', async () => {
    const b = bench({
      workspaces: workspaceState([workspace('a', [sid('one'), sid('two'), sid('three')])]),
      sessions: sessionState([summary('one', { updatedAt: 3 }), summary('two', { updatedAt: 2 }), summary('three', { updatedAt: 1 })]),
    })
    await b.uiWorkspace.pinSession(sid('one'))
    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['one', 'two', 'three'])
    b.sessions.list.set(sessionState([summary('one', { updatedAt: 3 }), summary('three', { updatedAt: 1 })]))
    await b.uiWorkspace.pinSession(sid('three'))
    expect(b.view.getSnapshot().orderBy).toBe('updated')
    expect(b.view.getSnapshot().sessionOrderByAccount.a).toEqual(['three', 'one', 'two'])
  })

  it('reuses only an unarchived member blank and coalesces concurrent creation', async () => {
    const b = bench({
      sessions: sessionState([
        summary('stray', { blank: true, cwd: '/w/a' }),
        summary('blank', { blank: true, cwd: '/w/a' }),
        summary('archived', { blank: true, cwd: '/w/b' }),
      ], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')]), workspace('b', [sid('archived')])], [sid('archived')]),
    })
    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('blank'))
    expect(b.sessions.create).toHaveBeenCalledExactlyOnceWith({ workspaceId: wid('a'), sessionId: sid('blank') })
    b.sessions.create.mockClear()
    b.sessions.retain.mockClear()
    const created = Promise.withResolvers<SessionId>()
    b.sessions.create.mockReturnValue(created.promise)
    const first = b.uiWorkspace.connectWorkspace(wid('b'))
    const second = b.uiWorkspace.connectWorkspace(wid('b'))
    expect(b.sessions.create).toHaveBeenCalledOnce()
    created.resolve(sid('new'))
    await expect(Promise.all([first, second])).resolves.toEqual([sid('new'), sid('new')])
    await expect(b.uiWorkspace.connectWorkspace(wid('missing'))).rejects.toThrow('unknown workspace')
    expect(b.sessions.retain).not.toHaveBeenCalled()
  })

  it('returns New Session to the Workspace blank that holds its unsent draft', async () => {
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
    })
    b.uiWorkspace.startSession(wid('a'))
    await vi.waitFor(() => {
      expect(b.sessions.create).toHaveBeenCalledExactlyOnceWith({ workspaceId: wid('a'), sessionId: sid('blank') })
    })
    await vi.waitFor(() => { expect(b.sessions.retain).toHaveBeenCalledWith(sid('blank'), expect.anything()) })
  })

  it('reuses any blank without a requested preset and only a matching blank with one', async () => {
    const b = bench({
      sessions: sessionState([
        summary('creator', { blank: true, cwd: '/w/a', projectionValues: { agentPreset: 'cordis' } }),
        summary('plain', { blank: true, cwd: '/w/a', projectionValues: { agentPreset: 'standard' } }),
      ], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('creator'), sid('plain')])]),
    })
    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('creator'))
    await expect(b.uiWorkspace.connectWorkspace(wid('a'), { agentPreset: 'standard' })).resolves.toBe(sid('plain'))
    await expect(b.uiWorkspace.connectWorkspace(wid('a'), { agentPreset: 'ptc' })).resolves.toBe(sid('created-a'))
    expect(b.sessions.create.mock.calls).toEqual([
      [{ workspaceId: wid('a'), sessionId: sid('creator') }],
      [{ workspaceId: wid('a'), sessionId: sid('plain'), agentPreset: 'standard' }],
      [{ workspaceId: wid('a'), agentPreset: 'ptc' }],
    ])
  })

  it('reports a refused explicit Session creation through the Workspace notice', async () => {
    const b = bench({ workspaces: workspaceState([workspace('a')]), sessions: sessionState() })
    // Startup restoration creates its own Session first and stays quiet on failure (pinned above).
    await vi.waitFor(() => { expect(b.sessions.retain).toHaveBeenCalledOnce() })
    b.sessions.retain.mockClear()
    expect(b.notify).not.toHaveBeenCalled()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const refused = new SessionCreateError(new RemoteError(
      'agent-preset/invalid',
      'agent-presets: preset "broken" failed to mount: row "workflow-ptc" names a plugin that cannot be resolved',
      { agentPreset: 'broken', reason: 'row "workflow-ptc" names a plugin that cannot be resolved' },
    ), undefined)
    b.sessions.create.mockRejectedValueOnce(refused)
    b.uiWorkspace.startSession(wid('a'))
    await vi.waitFor(() => {
      expect(b.notify).toHaveBeenCalledExactlyOnceWith({
        kind: 'createFailed',
        message: 'agent-preset/invalid: agent-presets: preset "broken" failed to mount: row "workflow-ptc" names a plugin that cannot be resolved',
      })
    })
    expect(warning).toHaveBeenCalledExactlyOnceWith('new session failed:', refused)
    expect(b.sessions.retain).not.toHaveBeenCalled()

    // The hero picker reaches the same creation through openWorkspace; a
    // failure that is not a Host refusal keeps its own message.
    b.sessions.create.mockRejectedValueOnce(new Error('create failed'))
    await expect(b.uiWorkspace.openWorkspace(wid('a'))).rejects.toThrow('create failed')
    expect(b.notify).toHaveBeenLastCalledWith({ kind: 'createFailed', message: 'create failed' })
    b.sessions.create.mockRejectedValueOnce('rejected without an Error')
    await expect(b.uiWorkspace.openWorkspace(wid('a'))).rejects.toBe('rejected without an Error')
    expect(b.notify).toHaveBeenLastCalledWith({ kind: 'createFailed', message: 'rejected without an Error' })
    expect(b.notify).toHaveBeenCalledTimes(3)
  })

  it('uses only an explicit Workspace or the recent-Workspace policy for new Sessions', async () => {
    const current = summary('current', { cwd: '/w/current-home', updatedAt: 1 })
    const recent = summary('recent', { cwd: '/w/recent-home', updatedAt: 2 })
    const b = bench({
      sessions: sessionState([current, recent]),
      workspaces: workspaceState([
        workspace('old'),
        workspace('current-home', [current.id]),
        workspace('recent-home', [recent.id]),
      ]),
    })
    b.uiWorkspace.startSession(wid('old'))
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenLastCalledWith(sid('created-old'), { source: 'mainView', facets: { conversation: true } })
    })
    b.uiWorkspace.openSession(current.id)
    b.uiWorkspace.startSession()
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledWith(sid('created-current-home'), { source: 'mainView', facets: { conversation: true } })
    })
    // Leaving a non-blank Session keeps it as a recent view after the new main view is retained.
    expect(b.sessions.retain).toHaveBeenLastCalledWith(current.id, { source: 'recentViews' })
    const recentOnly = bench({
      sessions: sessionState([current, recent]),
      workspaces: workspaceState([
        workspace('current-home', [current.id]),
        workspace('recent-home', [recent.id]),
      ]),
    })
    recentOnly.uiWorkspace.startSession()
    await vi.waitFor(() => {
      expect(recentOnly.sessions.retain).toHaveBeenLastCalledWith(sid('created-recent-home'), { source: 'mainView', facets: { conversation: true } })
    })
    b.sessions.create.mockRejectedValueOnce(new Error('create failed'))
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    b.uiWorkspace.startSession(wid('recent-home'))
    await vi.waitFor(() => { expect(warning).toHaveBeenCalledWith('new session failed:', expect.any(Error)) })
    const empty = bench()
    empty.uiWorkspace.startSession()
    expect(empty.selectPanel).toHaveBeenCalledWith(null)

    const missingMember = bench({
      sessions: sessionState(),
      workspaces: workspaceState([
        workspace('older', [sid('missing')], '2026-01-01T00:00:00.000Z'),
        workspace('newer', [], '2026-02-01T00:00:00.000Z'),
      ]),
    })
    missingMember.uiWorkspace.startSession()
    await vi.waitFor(() => {
      expect(missingMember.sessions.create).toHaveBeenCalledWith({ workspaceId: wid('newer') })
    })
  })

  it('opens nothing when a New Session request has no Workspace to open', () => {
    const b = bench()

    b.uiWorkspace.startSession()

    expect(b.selectPanel).toHaveBeenCalledWith(null)
  })

  describe('startSession draft initialization', () => {
    it.each<{ name: string; options: DraftInitializationOptions }>([
      { name: 'plain text', options: { prompt: '草稿 🧭\nsecond line', clearPreviousDraft: true } },
      { name: 'empty text', options: { prompt: '' } },
      { name: 'clear without prompt', options: { clearPreviousDraft: true } },
      { name: 'replace without prompt', options: { whenDraftExists: 'replace' } },
      { name: 'appended text', options: { prompt: 'next', whenDraftExists: 'append' } },
      { name: 'reference-like text', options: { prompt: '🧭 @notes.md' } },
    ])('prepares $name on the retained target before replacing the current selection', async ({ options }) => {
      const backing = persistSelection({})
      const b = bench({ workspaces: workspaceState([workspace('a')]) })
      const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')
      b.uiWorkspace.openSession(sid('previous'))
      const previous = b.sessions.retained[0]!
      b.selectPanel.mockClear()
      b.sessions.create.mockResolvedValueOnce(sid('actual-target'))
      b.requestDraftInitialization.mockImplementation((binding) => {
        const target = b.sessions.retained[1]!
        expect(binding).toBe(target.reference.binding)
        expect(binding.sessionId).toBe(sid('actual-target'))
        expect(target.release).not.toHaveBeenCalled()
        expect(previous.release).not.toHaveBeenCalled()
        expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({ sessionId: sid('previous') })
        expect(b.selectPanel).not.toHaveBeenCalled()
        return 'applied'
      })

      b.uiWorkspace.startSession(wid('a'), options)
      await lastOpening(opening)

      expect(b.requestDraftInitialization).toHaveBeenCalledExactlyOnceWith(b.sessions.retained[1]!.reference.binding, options)
      expect(b.sessions.binding).toHaveBeenCalledExactlyOnceWith(sid('actual-target'))
      expect(previous.release).toHaveBeenCalledOnce()
      expect(b.sessions.retained[1]!.release).not.toHaveBeenCalled()
      expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({ sessionId: sid('actual-target') })
      expect(b.notify).not.toHaveBeenCalled()
    })

    it.each<DraftInitializationOptions | undefined>([
      undefined, {}, { clearPreviousDraft: false }, { whenDraftExists: 'append' }, { clearPreviousDraft: true, whenDraftExists: 'keep' },
    ])('does not invoke the draft API for options that cannot change text %j', async (options) => {
      const b = bench({ workspaces: workspaceState([workspace('a')]) })
      const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')

      b.uiWorkspace.startSession(wid('a'), options)
      if (options === undefined) await vi.waitFor(() => { expect(b.sessions.retain).toHaveBeenCalledOnce() })
      else await lastOpening(opening)

      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('created-a'), { source: 'mainView', facets: { conversation: true } })
      expect(b.sessions.binding).not.toHaveBeenCalled()
      expect(b.requestDraftInitialization).not.toHaveBeenCalled()
      expect(b.notify).not.toHaveBeenCalled()
    })

    it('opens the retained target when its draft is preserved', async () => {
      const backing = persistSelection({})
      const b = bench({ workspaces: workspaceState([workspace('a')]) })
      const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')
      b.uiWorkspace.openSession(sid('previous'))
      b.requestDraftInitialization.mockReturnValue('preserved')

      b.uiWorkspace.startSession(wid('a'), { prompt: 'keep the existing draft' })
      await lastOpening(opening)

      expect(b.requestDraftInitialization).toHaveBeenCalledExactlyOnceWith(
        b.sessions.retained[1]!.reference.binding, { prompt: 'keep the existing draft' },
      )
      expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
      expect(b.sessions.retained[1]!.release).not.toHaveBeenCalled()
      expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({ sessionId: sid('created-a') })
      expect(b.notify).not.toHaveBeenCalled()
    })

    it('captures prompt text and clear intent before asynchronous Session creation', async () => {
      const b = bench({ workspaces: workspaceState([workspace('a')]) })
      const created = Promise.withResolvers<SessionId>()
      b.sessions.create.mockReturnValueOnce(created.promise)
      const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')
      const options = {
        prompt: '🧭 @notes.md',
        clearPreviousDraft: true,
      }
      const expected = { ...options }
      b.uiWorkspace.startSession(wid('a'), options)
      const completion = lastOpening(opening)
      expect(b.sessions.create).toHaveBeenCalledOnce()
      expect(b.requestDraftInitialization).not.toHaveBeenCalled()

      options.clearPreviousDraft = false
      options.prompt = 'caller replaced the prompt'
      created.resolve(sid('captured'))
      await completion

      expect(b.requestDraftInitialization).toHaveBeenCalledExactlyOnceWith(
        b.sessions.retained[0]!.reference.binding, expected,
      )
      expect(b.requestDraftInitialization.mock.calls[0]![1]).not.toBe(options)
    })

    it.each(['workspace', 'session', 'panel', 'disposal'] as const)(
      'never initializes a pending target superseded by %s', async (kind) => {
        const b = bench({ workspaces: workspaceState([workspace('a'), workspace('b')]) })
        const created = Promise.withResolvers<SessionId>()
        b.sessions.create.mockReturnValueOnce(created.promise)
        const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')
        b.uiWorkspace.startSession(wid('a'), { prompt: 'late draft' })
        const completion = lastOpening(opening)
        expect(b.sessions.create).toHaveBeenCalledOnce()
        expect(b.requestDraftInitialization).not.toHaveBeenCalled()

        if (kind === 'workspace') {
          b.uiWorkspace.startSession(wid('b'), { prompt: 'chosen draft' })
          await lastOpening(opening)
        } else if (kind === 'session') b.uiWorkspace.openSession(sid('chosen'))
        else if (kind === 'panel') b.layout.selectPanel('other-panel' as MainPanelId)
        else await b.ctx.fiber.dispose()
        created.resolve(sid('late'))
        await completion

        expect(b.sessions.retained.some(item => item.reference.sessionId === sid('late'))).toBe(false)
        expect(b.sessions.binding).not.toHaveBeenCalledWith(sid('late'))
        if (kind === 'workspace') {
          expect(b.requestDraftInitialization).toHaveBeenCalledExactlyOnceWith(
            b.sessions.retained[0]!.reference.binding, { prompt: 'chosen draft' },
          )
        } else expect(b.requestDraftInitialization).not.toHaveBeenCalled()
        expect(b.notify).not.toHaveBeenCalled()
      },
    )

    it.each(['blocked', 'missing conversation', 'missing binding'] as const)(
      'keeps the previous selection and releases the target after %s', async (failure) => {
        const backing = persistSelection({})
        const b = bench({ workspaces: workspaceState([workspace('a')]), conversation: failure !== 'missing conversation' })
        const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')
        const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        b.uiWorkspace.openSession(sid('previous'))
        b.selectPanel.mockClear()
        b.requestDraftInitialization.mockReturnValue('blocked')
        if (failure === 'missing binding') b.sessions.binding.mockReturnValueOnce(undefined)

        b.uiWorkspace.startSession(wid('a'), { prompt: 'unsent' })
        await expect(lastOpening(opening)).rejects.toThrow('Could not fill the draft. Please try again shortly.')

        expect(b.notify).toHaveBeenCalledExactlyOnceWith({
          kind: 'createFailed', message: 'Could not fill the draft. Please try again shortly.',
        })
        expect(warning).toHaveBeenCalledExactlyOnceWith('new session failed:', expect.any(Error))
        expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()
        expect(b.sessions.retained[1]!.release).toHaveBeenCalledOnce()
        expect(b.sessions.binding(sid('created-a'))).toBeUndefined()
        expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({ sessionId: sid('previous') })
        expect(b.selectPanel).not.toHaveBeenCalled()
        expect(b.requestDraftInitialization).toHaveBeenCalledTimes(failure === 'blocked' ? 1 : 0)
      },
    )

    it('requests a Workspace without clearing the current selection when no Workspace is available', () => {
      const backing = persistSelection({})
      const b = bench()
      b.uiWorkspace.openSession(sid('ungrouped'))
      b.selectPanel.mockClear()

      b.uiWorkspace.startSession(undefined, { prompt: 'unsent' })

      expect(b.notify).toHaveBeenCalledExactlyOnceWith({ kind: 'createFailed', message: 'Choose a workspace first.' })
      expect(b.sessions.create).not.toHaveBeenCalled()
      expect(b.requestDraftInitialization).not.toHaveBeenCalled()
      expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()
      expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({ sessionId: sid('ungrouped') })
      expect(b.selectPanel).not.toHaveBeenCalled()
    })

    it('reports an unknown explicit Workspace without preparing a draft or changing selection', async () => {
      const backing = persistSelection({})
      const b = bench()
      const opening = vi.spyOn(b.uiWorkspace, 'openWorkspace')
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      b.uiWorkspace.openSession(sid('previous'))
      b.selectPanel.mockClear()

      b.uiWorkspace.startSession(wid('missing'), { prompt: 'unsent' })
      await expect(lastOpening(opening)).rejects.toThrow('unknown workspace missing')

      expect(b.notify).toHaveBeenCalledExactlyOnceWith({
        kind: 'createFailed', message: 'uiWorkspace.connectWorkspace: unknown workspace missing',
      })
      expect(warning).toHaveBeenCalledExactlyOnceWith('new session failed:', expect.any(Error))
      expect(b.requestDraftInitialization).not.toHaveBeenCalled()
      expect(b.sessions.retained).toHaveLength(1)
      expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()
      expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({ sessionId: sid('previous') })
      expect(b.selectPanel).not.toHaveBeenCalled()
    })
  })

  it('releases a prepared Workspace target when synchronous preparation supersedes it', async () => {
    const b = bench({ workspaces: workspaceState([workspace('a')]) })

    await b.uiWorkspace.openWorkspace(wid('a'), () => {
      b.uiWorkspace.openSession(sid('override'))
    })

    expect(b.sessions.retained.map(item => item.reference.sessionId)).toEqual([
      sid('created-a'), sid('override'),
    ])
    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    expect(b.sessions.retained[1]!.release).not.toHaveBeenCalled()
  })

  it('opens the most recent Workspace after both startup catalogs become ready', async () => {
    const b = bench()
    b.workspaces.list.set(workspaceState([
      workspace('newest', [], '2026-03-01T00:00:00.000Z'),
      workspace('same-time', [], '2026-03-01T00:00:00.000Z'),
      workspace('older', [], '2026-01-01T00:00:00.000Z'),
    ]))
    b.sessions.list.set(sessionState())
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledWith(sid('created-newest'), { source: 'mainView', facets: { conversation: true } })
    })
  })

  it('uses catalog order for Workspace connects without reading the saved selection', async () => {
    persistSelection({ sessionId: sid('saved') })
    const b = bench({
      sessions: sessionState([
        summary('first', { blank: true, cwd: '/w/a' }),
        summary('saved', { blank: true, cwd: '/w/a' }),
      ], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('first'), sid('saved')])]),
    })
    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('first'))
  })

  it.each([
    { archived: true, cwd: '/w/a' },
    { archived: false, cwd: '/other' },
  ])('does not reclaim an ineligible saved blank: %j', async ({ archived, cwd }) => {
    persistSelection({ sessionId: sid('saved') })
    const b = bench({
      sessions: sessionState([summary('saved', { blank: true, cwd })]),
      workspaces: workspaceState([workspace('a', [sid('saved')])], archived ? [sid('saved')] : []),
    })
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('created-a'), { source: 'mainView', facets: { conversation: true } })
    })
    expect(b.sessions.create).toHaveBeenCalledExactlyOnceWith({ workspaceId: wid('a') })
  })

  it('restores a saved ungrouped blank directly', () => {
    persistSelection({ sessionId: sid('saved') })
    const b = bench({
      sessions: sessionState([summary('saved', { blank: true })]),
      workspaces: workspaceState(),
    })
    expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('saved'), { source: 'mainView', facets: { conversation: true } })
    expect(b.sessions.create).not.toHaveBeenCalled()
  })

  it('reclaims the saved blank before opening history, even when another blank is listed first', async () => {
    persistSelection({ sessionId: sid('saved') })
    const acquired = Promise.withResolvers<SessionId>()
    const b = bench({
      sessions: sessionState([
        summary('other', { blank: true, cwd: '/w/a' }),
        summary('saved', { blank: true, cwd: '/w/a' }),
      ]),
      workspaces: workspaceState([workspace('a', [sid('other'), sid('saved')])]),
      configureSessions: (sessions) => { sessions.create.mockReturnValue(acquired.promise) },
    })
    await vi.waitFor(() => {
      expect(b.sessions.create).toHaveBeenCalledExactlyOnceWith({ workspaceId: wid('a'), sessionId: sid('saved') })
    })
    expect(b.sessions.retain).not.toHaveBeenCalled()
    acquired.resolve(sid('saved'))
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('saved'), { source: 'mainView', facets: { conversation: true } })
    })
  })

  it.each(['saved', 'workspace'])('opens the Session the Host returns for the selected %s blank', async (source) => {
    if (source === 'saved') persistSelection({ sessionId: sid('held') })
    const b = bench({
      sessions: sessionState([
        summary('held', { blank: true, cwd: '/w/a' }),
        summary('free', { blank: true, cwd: '/w/a' }),
      ], source === 'saved' ? 'ready' : 'pending'),
      workspaces: workspaceState([workspace('a', [sid('held'), sid('free')])]),
      configureSessions: (sessions) => { sessions.create.mockResolvedValueOnce(sid('created-a')) },
    })
    if (source === 'saved') {
      await vi.waitFor(() => {
        expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('created-a'), { source: 'mainView', facets: { conversation: true } })
      })
    } else {
      await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('created-a'))
    }
    expect(b.sessions.create.mock.calls).toEqual([[{ workspaceId: wid('a'), sessionId: sid('held') }]])
  })

  it('reloads the projections of a blank the Host declined so a stale blank row is corrected', async () => {
    const b = bench({
      sessions: sessionState([summary('stale', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('stale')])]),
      configureSessions: (sessions) => { sessions.create.mockResolvedValueOnce(sid('fresh')) },
    })

    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('fresh'))

    expect(b.sessions.refreshProjections).toHaveBeenCalledExactlyOnceWith(sid('stale'))
  })

  it('leaves the projections of a reused blank to its own follow', async () => {
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
    })

    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('blank'))

    expect(b.sessions.refreshProjections).not.toHaveBeenCalled()
  })

  it('reports a failed projection reload of a declined blank without failing the connection', async () => {
    const failure = new Error('projection reader crashed')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const b = bench({
      sessions: sessionState([summary('stale', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('stale')])]),
      configureSessions: (sessions) => {
        sessions.create.mockResolvedValueOnce(sid('fresh'))
        sessions.refreshProjections.mockRejectedValueOnce(failure)
      },
    })

    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).resolves.toBe(sid('fresh'))

    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledExactlyOnceWith('declined blank Session projection reload failed:', failure)
    })
  })

  it('restores a saved blank under the preset it recorded', async () => {
    persistSelection({ sessionId: sid('saved') })
    const b = bench({
      sessions: sessionState([summary('saved', { blank: true, cwd: '/w/a', projectionValues: { agentPreset: 'ptc' } })]),
      workspaces: workspaceState([workspace('a', [sid('saved')])]),
    })
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('saved'), { source: 'mainView', facets: { conversation: true } })
    })
    expect(b.sessions.create.mock.calls).toEqual([[{ workspaceId: wid('a'), sessionId: sid('saved'), agentPreset: 'ptc' }]])
  })

  it('restores a saved blank under the preset its log recorded when the listed value lags', async () => {
    persistSelection({ sessionId: sid('saved') })
    const b = bench({
      sessions: sessionState([summary('saved', { blank: true, cwd: '/w/a', projectionValues: { agentPreset: 'standard' } })]),
      workspaces: workspaceState([workspace('a', [sid('saved')])]),
      configureSessions: (sessions) => {
        sessions.refreshProjections.mockImplementation(async (id) => {
          sessions.list.update(state => ({
            ...state,
            byId: { ...state.byId, [id]: { ...state.byId[id]!, projectionValues: { agentPreset: 'ptc' } } },
          }))
        })
      },
    })
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('saved'), { source: 'mainView', facets: { conversation: true } })
    })
    expect(b.sessions.refreshProjections).toHaveBeenCalledExactlyOnceWith(sid('saved'))
    expect(b.sessions.create.mock.calls).toEqual([[{ workspaceId: wid('a'), sessionId: sid('saved'), agentPreset: 'ptc' }]])
  })

  it.each(['agent-preset/not-found', 'agent-preset/invalid'] as const)(
    'restores a saved blank under the default when its recorded preset fails with %s',
    async (code) => {
      persistSelection({ sessionId: sid('saved') })
      const b = bench({
        sessions: sessionState([summary('saved', { blank: true, cwd: '/w/a', projectionValues: { agentPreset: 'liangshen' } })]),
        workspaces: workspaceState([workspace('a', [sid('saved')])]),
        configureSessions: (sessions) => {
          const refusal = code === 'agent-preset/not-found'
            ? new RemoteError(code, 'unknown preset', { agentPreset: 'liangshen', available: ['standard'] })
            : new RemoteError(code, 'activation failed', { agentPreset: 'liangshen', reason: 'activation failed' })
          sessions.create.mockRejectedValueOnce(new SessionCreateError(refusal, sid('saved')))
        },
      })
      await vi.waitFor(() => {
        expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('saved'), { source: 'mainView', facets: { conversation: true } })
      })
      expect(b.sessions.create.mock.calls).toEqual([
        [{ workspaceId: wid('a'), sessionId: sid('saved'), agentPreset: 'liangshen' }],
        [{ workspaceId: wid('a'), sessionId: sid('saved') }],
      ])
      expect(b.notify).not.toHaveBeenCalled()
    },
  )

  it('does not retry a saved blank restoration refused for another reason', async () => {
    persistSelection({ sessionId: sid('saved') })
    const refused = new SessionCreateError(new RemoteError('gateway/internal', 'read failed', {}), sid('saved'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const b = bench({
      sessions: sessionState([summary('saved', { blank: true, cwd: '/w/a', projectionValues: { agentPreset: 'ptc' } })]),
      workspaces: workspaceState([workspace('a', [sid('saved')])]),
      configureSessions: (sessions) => { sessions.create.mockRejectedValueOnce(refused) },
    })
    await vi.waitFor(() => { expect(warn).toHaveBeenCalledWith('initial Session restoration failed:', refused) })
    expect(b.sessions.create).toHaveBeenCalledOnce()
    expect(b.sessions.retain).not.toHaveBeenCalled()
  })

  it('requests the New Session preset from the Host with the reusable blank', async () => {
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
    })
    b.uiWorkspace.startSession(wid('a'), { agentPreset: 'ptc' })
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('blank'), { source: 'mainView', facets: { conversation: true } })
    })
    expect(b.sessions.create).toHaveBeenCalledExactlyOnceWith({ workspaceId: wid('a'), sessionId: sid('blank'), agentPreset: 'ptc' })
  })

  it('coalesces only Workspace connections that request the same preset', async () => {
    const acquired = Promise.withResolvers<SessionId>()
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
      configureSessions: (sessions) => { sessions.create.mockReturnValue(acquired.promise) },
    })
    const plain = b.uiWorkspace.connectWorkspace(wid('a'))
    const creator = b.uiWorkspace.connectWorkspace(wid('a'), { agentPreset: 'ptc' })
    const again = b.uiWorkspace.connectWorkspace(wid('a'), { agentPreset: 'ptc' })
    expect(b.sessions.create.mock.calls).toEqual([
      [{ workspaceId: wid('a'), sessionId: sid('blank') }],
      [{ workspaceId: wid('a'), sessionId: sid('blank'), agentPreset: 'ptc' }],
    ])
    acquired.resolve(sid('blank'))
    await expect(Promise.all([plain, creator, again])).resolves.toEqual([sid('blank'), sid('blank'), sid('blank')])
  })

  it('does not join an earlier Workspace connection that a different preset request superseded', async () => {
    const earliest = Promise.withResolvers<SessionId>()
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
      configureSessions: (sessions) => { sessions.create.mockReturnValueOnce(earliest.promise) },
    })
    const plain = b.uiWorkspace.connectWorkspace(wid('a'))
    const creator = b.uiWorkspace.connectWorkspace(wid('a'), { agentPreset: 'ptc' })
    const latest = b.uiWorkspace.connectWorkspace(wid('a'))
    expect(b.sessions.create.mock.calls).toEqual([
      [{ workspaceId: wid('a'), sessionId: sid('blank') }],
      [{ workspaceId: wid('a'), sessionId: sid('blank'), agentPreset: 'ptc' }],
      [{ workspaceId: wid('a'), sessionId: sid('blank') }],
    ])
    earliest.resolve(sid('blank'))
    await expect(Promise.all([plain, creator, latest])).resolves.toEqual([sid('blank'), sid('blank'), sid('blank')])
  })

  it.each(['workspace', 'panel'])('does not let saved blank restoration replace a later %s navigation', async (target) => {
    persistSelection({ sessionId: sid('saved') })
    const acquired = Promise.withResolvers<SessionId>()
    const created = Promise.withResolvers<SessionId>()
    const acquisitionDone = vi.fn()
    const b = bench({
      sessions: sessionState([summary('saved', { blank: true, cwd: '/w/a' })]),
      workspaces: workspaceState([workspace('a', [sid('saved')]), workspace('b')]),
      configureSessions: (sessions) => {
        sessions.create.mockImplementation(options => options?.sessionId === sid('saved')
          ? acquired.promise.then((id) => { acquisitionDone(); return id }) : created.promise)
      },
    })
    const opening = target === 'workspace' ? b.uiWorkspace.openWorkspace(wid('b')) : undefined
    if (target === 'panel') b.layout.selectPanel('other-panel' as MainPanelId)
    acquired.resolve(sid('saved'))
    await vi.waitFor(() => { expect(acquisitionDone).toHaveBeenCalledOnce() })
    expect(b.sessions.retain).not.toHaveBeenCalled()
    created.resolve(sid('created-b'))
    await opening
    expect(b.sessions.retain.mock.calls.map(([id]) => id)).toEqual(target === 'workspace' ? [sid('created-b')] : [])
  })

  it('coalesces overlapping blank acquisitions before starting history', async () => {
    const acquired = Promise.withResolvers<SessionId>()
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
      configureSessions: (sessions) => { sessions.create.mockReturnValue(acquired.promise) },
    })
    const first = b.uiWorkspace.connectWorkspace(wid('a'))
    const second = b.uiWorkspace.connectWorkspace(wid('a'))
    expect(b.sessions.create).toHaveBeenCalledOnce()
    acquired.resolve(sid('blank'))
    await expect(Promise.all([first, second])).resolves.toEqual([sid('blank'), sid('blank')])
  })

  it.each([
    new Error('filesystem denied'),
    'failed transport',
    new SessionCreateError(new RemoteError('gateway/internal', 'read failed', {}), sid('blank')),
  ])('does not replace a blank after a non-contention failure: %s', async (error) => {
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })], 'pending'),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
      configureSessions: (sessions) => { sessions.create.mockRejectedValue(error) },
    })
    await expect(b.uiWorkspace.connectWorkspace(wid('a'))).rejects.toBe(error)
    expect(b.sessions.create).toHaveBeenCalledOnce()
    expect(b.sessions.retain).not.toHaveBeenCalled()
  })

  it('waits for a new catalog before retrying failed startup blank acquisition', async () => {
    persistSelection({ sessionId: sid('blank') })
    const failure = new Error('read failed')
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const b = bench({
      sessions: sessionState([summary('blank', { blank: true, cwd: '/w/a' })]),
      workspaces: workspaceState([workspace('a', [sid('blank')])]),
      configureSessions: (sessions) => { sessions.create.mockRejectedValueOnce(failure) },
    })
    await vi.waitFor(() => {
      expect(warning).toHaveBeenCalledWith('initial Session restoration failed:', failure)
    })
    expect(b.sessions.retain).not.toHaveBeenCalled()
    b.sessions.list.set(b.sessions.list.getSnapshot())
    await vi.waitFor(() => {
      expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(sid('blank'), { source: 'mainView', facets: { conversation: true } })
    })
  })

  it('keeps an explicit creation failure visible after a failed startup and a catalog update', async () => {
    const startupFailure = new Error('startup failed')
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const creating = Promise.withResolvers<undefined>()
    const created = Promise.withResolvers<SessionId>()
    const b = bench({
      sessions: sessionState(),
      workspaces: workspaceState([workspace('a')]),
      configureSessions: (sessions) => {
        sessions.create.mockRejectedValueOnce(startupFailure).mockImplementationOnce(() => {
          creating.resolve(undefined)
          return created.promise
        })
      },
    })
    await vi.waitFor(() => {
      expect(warning).toHaveBeenCalledExactlyOnceWith('initial Session restoration failed:', startupFailure)
    })

    b.uiWorkspace.startSession(wid('a'))
    await creating.promise
    b.sessions.list.set(sessionState([summary('creating', { blank: true, cwd: '/w/a' })]))
    created.reject(new Error('creation refused'))

    await vi.waitFor(() => {
      expect(b.notify).toHaveBeenCalledExactlyOnceWith({ kind: 'createFailed', message: 'creation refused' })
    })
    expect(b.sessions.create).toHaveBeenCalledTimes(2)
    expect(b.sessions.retain).not.toHaveBeenCalled()
    expect(warning.mock.calls).toEqual([
      ['initial Session restoration failed:', startupFailure],
      ['new session failed:', expect.any(Error)],
    ])
  })

  it('settles empty startup without creating a Session on later catalog updates', () => {
    const b = bench({ sessions: sessionState(), workspaces: workspaceState() })
    b.workspaces.list.set(workspaceState([workspace('a')]))
    expect(b.sessions.create).not.toHaveBeenCalled()
  })

  it('clears a selected blank archived by a catalog update without reconnecting', () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('blank'))
    b.workspaces.list.set(workspaceState([workspace('a', [sid('blank')])], [sid('blank')]))
    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    expect(b.sessions.create).not.toHaveBeenCalled()
  })

  it('does not let a pending startup Workspace replace a manual Session selection', async () => {
    const created = Promise.withResolvers<SessionId>()
    const b = bench({
      workspaces: workspaceState([workspace('a')]),
      sessions: sessionState(),
      configureSessions: (sessions) => { sessions.create.mockReturnValue(created.promise) },
    })
    b.uiWorkspace.openSession(sid('chosen'))

    created.resolve(sid('automatic'))
    await b.uiWorkspace.connectWorkspace(wid('a'))

    expect(b.sessions.retain.mock.calls.map(([target]) => target)).toEqual([sid('chosen')])
  })

  it('keeps a chosen panel and pending navigation when initial connection finishes', async () => {
    const created = Promise.withResolvers<SessionId>()
    const b = bench({
      workspaces: workspaceState([workspace('a')]),
      sessions: sessionState(),
      configureSessions: (sessions) => { sessions.create.mockReturnValueOnce(created.promise) },
    })
    const panel = 'other-panel' as MainPanelId
    b.layout.selectPanel(panel)
    const navigation = b.layout.beginNavigation()
    created.resolve(sid('restored'))
    await b.uiWorkspace.connectWorkspace(wid('a'))
    expect(b.sessions.retained).toHaveLength(0)
    expect(b.selectPanel.mock.calls).toEqual([[panel]])
    expect(navigation.aborted).toBe(false)
  })

  it('keeps a chosen panel when the saved target becomes discoverable', () => {
    const saved = sid('saved')
    persistSelection({ sessionId: saved })
    const b = bench({ workspaces: workspaceState(), sessions: sessionState([], 'pending') })
    const panel = 'other-panel' as MainPanelId
    b.layout.selectPanel(panel)
    b.sessions.list.set(sessionState([summary('saved')]))
    expect(b.sessions.retained[0]!.reference.sessionId).toBe(saved)
    expect(b.selectPanel.mock.calls).toEqual([[panel]])
  })

  it('restores a persisted subagent address without a parent catalog', () => {
    const address: SubagentAddress = {
      parentSessionId: sid('parent'),
      childSessionId: sid('child'),
      mode: 'continuable',
    }
    persistSelection({ sessionId: address.childSessionId, subagentAddress: address })

    const b = bench({
      workspaces: workspaceState(),
      sessions: sessionState(),
    })

    expect(b.sessions.retain).toHaveBeenCalledExactlyOnceWith(address, { source: 'mainView', facets: { conversation: true } })
    expect(b.sessions.refreshProjections).not.toHaveBeenCalled()
  })

  it('persists a catalog-resolved address after string subagent navigation', () => {
    const address: SubagentAddress = {
      parentSessionId: sid('parent'),
      childSessionId: sid('child'),
      mode: 'continuable',
    }
    const backing = persistSelection({})
    const b = bench({
      configureSessions: (sessions) => { sessions.subagentAddress.mockReturnValue(address) },
    })

    b.uiWorkspace.openSession(address.childSessionId)

    expect(JSON.parse(backing.get('dsh.sessions.current')!)).toEqual({
      sessionId: address.childSessionId,
      subagentAddress: address,
    })
  })

  it('reports and retries a failed persisted Session restoration', async () => {
    const failure = new Error('restore failed')
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const sessions = sessionState([summary('saved')])
    persistSelection({ sessionId: sid('saved') })
    const b = bench({
      workspaces: workspaceState(),
      sessions,
      configureSessions: (face) => {
        face.retain.mockImplementationOnce(() => { throw failure })
      },
    })

    await vi.waitFor(() => {
      expect(warning).toHaveBeenCalledWith('initial Session restoration failed:', failure)
    })
    b.sessions.list.set(sessions)

    expect(b.sessions.retain).toHaveBeenCalledTimes(2)
    expect(b.sessions.retained).toHaveLength(1)
    expect(b.sessions.retained[0]!.reference.sessionId).toBe(sid('saved'))
  })

  it('clears a selected Session when an external archive snapshot arrives', () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('current'))

    b.workspaces.list.set(workspaceState([], [sid('current')]))

    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    expect(b.selectPanel).toHaveBeenCalledTimes(2)
  })

  it('clears a selected Session after archiving it without an intervening snapshot', async () => {
    const b = bench()
    b.workspaces.onArchive = async () => {}
    b.uiWorkspace.openSession(sid('current'))

    await b.uiWorkspace.archiveSession(sid('current'))

    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    expect(b.selectPanel).toHaveBeenCalledTimes(2)
  })

  it('forwards archive commands and preserves failures', async () => {
    const idle = sid('idle')
    const b = bench()

    await b.uiWorkspace.archiveSession(idle)
    expect(b.workspaces.archiveCalls).toEqual([idle])

    b.workspaces.onArchive = () => Promise.reject(new Error('archive rejected'))
    await expect(b.uiWorkspace.archiveSession(idle)).rejects.toThrow('archive rejected')
    expect(b.workspaces.archiveCalls).toEqual([idle, idle])
  })

  it('clears the selection only when a Workspace archive includes the selected Session', async () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('current'))
    b.workspaces.archiveAllSessions.mockResolvedValueOnce([sid('other')])
    await expect(b.uiWorkspace.archiveAllSessions(wid('alpha'))).resolves.toEqual(['other'])
    expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()

    b.workspaces.archiveAllSessions.mockResolvedValueOnce([sid('current')])
    await b.uiWorkspace.archiveAllSessions(wid('alpha'))
    expect(b.workspaces.archiveAllSessions).toHaveBeenLastCalledWith('alpha')
    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    // With nothing selected the archive leaves the selection alone.
    await b.uiWorkspace.archiveAllSessions(wid('alpha'))
  })

  it('forwards unarchive commands and preserves failures', async () => {
    const idle = sid('idle')
    const b = bench()

    await b.uiWorkspace.unarchiveSession(idle)
    expect(b.workspaces.unarchiveCalls).toEqual([idle])

    b.workspaces.onUnarchive = () => Promise.reject(new Error('unarchive rejected'))
    await expect(b.uiWorkspace.unarchiveSession(idle)).rejects.toThrow('unarchive rejected')
    expect(b.workspaces.unarchiveCalls).toEqual([idle, idle])
  })

  it('deletes an idle Session without touching the selection', async () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('current'))

    await expect(b.uiWorkspace.deleteSession(sid('elsewhere'))).resolves.toEqual({ kind: 'deleted' })

    expect(b.sessions.deleteCalls).toEqual([sid('elsewhere')])
    expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()
    expect(b.selectPanel).toHaveBeenCalledOnce()
  })

  it('closes the selection after the Host removes an idle open Session', async () => {
    const b = bench()
    b.uiWorkspace.openSession(sid('current'))

    await expect(b.uiWorkspace.deleteSession(sid('current'))).resolves.toEqual({ kind: 'deleted' })

    expect(b.sessions.deleteCalls).toEqual([sid('current')])
    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    expect(b.selectPanel).toHaveBeenCalledTimes(2)
  })

  it('asks before stopping running work and stops through the second hop, retrying the Host release', async () => {
    const activity = [{ kind: 'turn' as const }]
    const live = () => new SessionDeleteError(
      new RemoteError('session/live', 'running', { sessionId: sid('busy'), activity, closable: true }),
      sid('busy'),
    )
    const b = bench()
    b.sessions.onDelete = vi.fn<ISessions['delete']>()
      .mockRejectedValueOnce(live())
      .mockResolvedValueOnce(undefined)
    b.uiWorkspace.openSession(sid('busy'))

    await expect(b.uiWorkspace.deleteSession(sid('busy'))).resolves.toEqual({
      kind: 'busy', canStop: true, activity,
    })
    // Nothing is closed or retried until the caller confirms the stop.
    expect(b.sessions.deleteCalls).toEqual([sid('busy')])
    expect(b.sessions.retained[0]!.release).not.toHaveBeenCalled()

    await expect(b.uiWorkspace.stopAndDeleteSession(sid('busy'))).resolves.toEqual({ kind: 'deleted' })
    expect(b.sessions.retained[0]!.release).toHaveBeenCalledOnce()
    expect(b.sessions.deleteCalls).toEqual([sid('busy'), sid('busy')])
  })

  it('reports a Session held by another window without closing anything locally', async () => {
    const activity = [{ kind: 'turn' as const }]
    const b = bench()
    b.sessions.onDelete = vi.fn<ISessions['delete']>().mockRejectedValue(
      new SessionDeleteError(
        new RemoteError('session/live', 'elsewhere', { sessionId: sid('elsewhere'), activity, closable: false }),
        sid('elsewhere'),
      ),
    )

    await expect(b.uiWorkspace.deleteSession(sid('elsewhere'))).resolves.toEqual({
      kind: 'busy', canStop: false, activity,
    })
    expect(b.sessions.deleteCalls).toEqual([sid('elsewhere')])
  })

  it('preserves an unexpected deletion failure', async () => {
    const b = bench()
    b.sessions.onDelete = vi.fn<ISessions['delete']>().mockRejectedValue(new Error('delete exploded'))
    await expect(b.uiWorkspace.deleteSession(sid('idle'))).rejects.toThrow('delete exploded')
  })

  it('passes directory operations to the Host and preserves structured browse failures', async () => {
    const b = bench()
    b.directoryPicker.onPick = () => Promise.resolve({ ok: true, value: '/w/alpha' })
    await expect(b.uiWorkspace.pickDirectory()).resolves.toBe('/w/alpha')
    b.directoryPicker.onPick = () => Promise.resolve({ ok: true, value: null })
    await expect(b.uiWorkspace.pickDirectory()).resolves.toBeNull()
    expect(b.directoryPicker.callsOf('pick')).toEqual([{}, {}])

    await expect(b.uiWorkspace.listDirectory()).resolves.toEqual(listing)
    await expect(b.uiWorkspace.listDirectory('/home/u')).resolves.toEqual(listing)
    expect(b.directoryPicker.callsOf('list')).toEqual([{ path: undefined }, { path: '/home/u' }])
    await expect(b.uiWorkspace.createDirectory('/home/u', 'new')).resolves.toBe('/home/u/new')
    expect(b.directoryPicker.callsOf('createDirectory')).toEqual([{ path: '/home/u', name: 'new' }])
    b.directoryPicker.onPick = () => Promise.resolve({
      ok: false, error: new RemoteError('gateway/internal', 'no chooser', {}),
    })
    await expect(b.uiWorkspace.pickDirectory()).rejects.toThrow('directory picker failed: no chooser')
    b.directoryPicker.onList = () => Promise.resolve({
      ok: false, error: new RemoteError('directory-picker/unreadable', 'denied', { path: '/private' }),
    })
    const listFailure = b.uiWorkspace.listDirectory('/private')
    await expect(listFailure).rejects.toBeInstanceOf(DirectoryBrowseError)
    await expect(listFailure).rejects.toMatchObject({ rpcError: { code: 'directory-picker/unreadable' } })
    b.directoryPicker.onCreateDirectory = () => Promise.resolve({
      ok: false, error: new RemoteError('directory-picker/exists', 'taken', { path: '/home/u/new' }),
    })
    await expect(b.uiWorkspace.createDirectory('/home/u', 'new')).rejects.toMatchObject({
      rpcError: { code: 'directory-picker/exists' },
    })
  })

  /**
   * spec: docs/plans/session-tabs.md (Г1)
   * spec: docs/plans/session-tabs-management.md (Г4)
   * invariant: open tabs keep first-open order as the default and an explicit manual order
   * from reorderTabs; activity, updatedAt, server pin, and reading changes never reorder them,
   * and a visible main session keeps its tab until explicit close, removal, or hidden-origin
   * filtering, never losing other tabs (docs/plans/session-tabs-management.md, Решение 8(а)).
   */
  describe('open session tabs', () => {
    const tabsStorageKey = 'dsh.sessionTabs.v1'

    function openTabsOf(b: ReturnType<typeof bench>): string[] {
      return b.uiWorkspace.openTabs.getSnapshot().map(String)
    }

    /** Session id of the still-retained mainView reference, or undefined after clearMain. */
    function currentMain(b: ReturnType<typeof bench>): string | undefined {
      for (let index = b.sessions.retained.length - 1; index >= 0; index--) {
        const item = b.sessions.retained[index]!
        if (item.release.mock.calls.length > 0) continue
        if (b.sessions.retain.mock.calls[index]?.[1]?.source !== 'mainView') continue
        return String(item.reference.sessionId)
      }
      return undefined
    }

    function seedTabsStorage(raw: string | undefined, selection: { readonly sessionId?: SessionId } = {}): Map<string, string> {
      const backing = persistSelection(selection)
      if (raw !== undefined) backing.set(tabsStorageKey, raw)
      return backing
    }

    /** Opens ids while catalogs are pending, then makes both catalogs ready with visible summaries. */
    function readyBench(ids: readonly string[]): ReturnType<typeof bench> {
      const b = bench()
      for (const id of ids) b.uiWorkspace.openSession(sid(id))
      const memberOrder = [...ids].reverse().map(sid)
      b.workspaces.list.set(workspaceState([workspace('w', memberOrder)]))
      b.sessions.list.set(sessionState(ids.map(id => summary(id))))
      return b
    }

    it('keeps first-open order as the default and reopening activates without reordering', () => {
      const backing = seedTabsStorage(undefined)
      const b = readyBench(['c'])
      for (const id of ['a', 'b']) b.uiWorkspace.openSession(sid(id))
      expect(openTabsOf(b)).toEqual(['c', 'a', 'b'])
      expect(currentMain(b)).toBe('b')

      b.uiWorkspace.openSession(sid('c'))
      expect(openTabsOf(b)).toEqual(['c', 'a', 'b'])
      expect(currentMain(b)).toBe('c')
      expect(JSON.parse(backing.get(tabsStorageKey)!)).toEqual(['c', 'a', 'b'])
    })

    it('does not reorder or drop tabs on activity, updatedAt, pin, or reading changes', () => {
      const b = readyBench(['a', 'b', 'c'])
      b.sessions.list.set(sessionState([
        summary('c', { updatedAt: 99, running: true }),
        summary('a', { updatedAt: 1, running: true }),
        summary('b', { updatedAt: 50 }),
      ]))
      b.workspaces.list.update(state => ({ ...state, pinnedSessionIds: [sid('c'), sid('a')] }))
      b.status.set(new Map([
        [sid('b'), { running: false, pendingInteraction: undefined, completionUnread: true, completionFailed: false }],
      ]))
      expect(openTabsOf(b)).toEqual(['a', 'b', 'c'])
    })

    // spec: docs/plans/session-tabs-management.md (Г4) — manual order persists before catalogs are ready.
    it('reorders a matching id set and immediately writes the manual order even before catalogs are ready', () => {
      const backing = seedTabsStorage(JSON.stringify(['a', 'b', 'c']), { sessionId: sid('b') })
      const b = bench()
      const api = tabOrderApi(b.uiWorkspace)
      const openSession = vi.spyOn(b.uiWorkspace, 'openSession')
      const mainRetains = b.sessions.retain.mock.calls.filter(([, options]) => options?.source === 'mainView').length
      const selectionBefore = backing.get('dsh.sessions.current')

      api.reorderTabs([sid('c'), sid('a'), sid('b')])

      expect(openTabsOf(b)).toEqual(['c', 'a', 'b'])
      expect(JSON.parse(backing.get(tabsStorageKey)!)).toEqual(['c', 'a', 'b'])
      expect(backing.get('dsh.sessions.current')).toBe(selectionBefore)
      expect(b.sessions.retain.mock.calls.filter(([, options]) => options?.source === 'mainView')).toHaveLength(mainRetains)
      expect(currentMain(b)).toBeUndefined()
      expect(openSession).not.toHaveBeenCalled()
      expect(b.selectPanel).not.toHaveBeenCalled()
    })

    // spec: docs/plans/session-tabs-management.md (Г4) — invalid sets and same order write nothing.
    it('writes nothing for the same order and rejects foreign, missing, or duplicated ids', () => {
      const raw = '["a", "b", "c"]'
      const backing = seedTabsStorage(raw)
      const b = bench()
      const api = tabOrderApi(b.uiWorkspace)
      const setItem = vi.spyOn(localStorage, 'setItem')
      try {
        api.reorderTabs([sid('a'), sid('b'), sid('c')])
        expect(setItem).not.toHaveBeenCalled()
        expect(backing.get(tabsStorageKey)).toBe(raw)
        expect(openTabsOf(b)).toEqual(['a', 'b', 'c'])

        for (const invalid of [
          [sid('a'), sid('b'), sid('x')],
          [sid('a'), sid('b')],
          [sid('a'), sid('a'), sid('b')],
          [sid('a'), sid('b'), sid('c'), sid('d')],
        ]) {
          api.reorderTabs(invalid)
        }
        expect(openTabsOf(b)).toEqual(['a', 'b', 'c'])
        expect(backing.get(tabsStorageKey)).toBe(raw)
        expect(setItem).not.toHaveBeenCalled()
      } finally {
        setItem.mockRestore()
      }
    })

    // spec: docs/plans/session-tabs-management.md (Г4) — background open appends once through setOpenTabs.
    it('adds an existing visible non-archived session in the background without changing the main session', () => {
      const backing = seedTabsStorage(undefined)
      const b = bench()
      b.uiWorkspace.openSession(sid('a'))
      b.workspaces.list.set(workspaceState(
        [workspace('w', [sid('a'), sid('b'), sid('c'), sid('arch')])],
        [sid('arch')],
      ))
      b.sessions.list.set(sessionState([
        summary('a'), summary('b'), summary('c'), summary('arch'), summary('hidden', { origin: 'subagent' }),
      ]))
      const api = tabOrderApi(b.uiWorkspace)
      expect(openTabsOf(b)).toEqual(['a'])
      expect(currentMain(b)).toBe('a')
      const openSession = vi.spyOn(b.uiWorkspace, 'openSession')
      const mainRetains = b.sessions.retain.mock.calls.filter(([, options]) => options?.source === 'mainView').length
      const selectionBefore = backing.get('dsh.sessions.current')
      const selectPanelCalls = b.selectPanel.mock.calls.length

      api.openTabInBackground(sid('b'))
      api.openTabInBackground(sid('b'))
      api.openTabInBackground(sid('ghost'))
      api.openTabInBackground(sid('arch'))
      api.openTabInBackground(sid('hidden'))

      expect(openTabsOf(b)).toEqual(['a', 'b'])
      expect(JSON.parse(backing.get(tabsStorageKey)!)).toEqual(['a', 'b'])
      expect(currentMain(b)).toBe('a')
      expect(backing.get('dsh.sessions.current')).toBe(selectionBefore)
      expect(b.sessions.retain.mock.calls.filter(([, options]) => options?.source === 'mainView')).toHaveLength(mainRetains)
      expect(openSession).not.toHaveBeenCalled()
      expect(b.selectPanel).toHaveBeenCalledTimes(selectPanelCalls)
    })

    it('never gives archived or origin-hidden sessions a tab, while rewind stays visible', () => {
      const b = bench({
        workspaces: workspaceState([workspace('w', [sid('a'), sid('sub'), sid('side'), sid('mission'), sid('rewind'), sid('arch')])], [sid('arch')]),
        sessions: sessionState([
          summary('a'), summary('sub', { origin: 'subagent' }), summary('side', { origin: 'side' }),
          summary('mission', { origin: 'mission' }), summary('rewind', { origin: 'rewind' }), summary('arch'),
        ], 'pending'),
      })
      for (const id of ['sub', 'side', 'mission', 'arch']) b.uiWorkspace.openSession(sid(id))
      expect(openTabsOf(b)).toEqual([])
      b.uiWorkspace.openSession(sid('a'))
      b.uiWorkspace.openSession(sid('rewind'))
      expect(openTabsOf(b)).toEqual(['a', 'rewind'])
    })

    // invariant: closing a tab removes only its open-tab record and never archives or deletes its Session.
    it('closes only the requested tab without archiving, deleting, or changing the main session when inactive', () => {
      const b = readyBench(['a', 'b', 'c'])
      expect(currentMain(b)).toBe('c')
      b.uiWorkspace.closeTab(sid('a'))
      expect(openTabsOf(b)).toEqual(['b', 'c'])
      expect(currentMain(b)).toBe('c')
      expect(b.workspaces.archiveCalls).toEqual([])
      expect(b.sessions.deleteCalls).toEqual([])
      expect(b.workspaces.list.getSnapshot().archivedSessionIds).toEqual([])
      expect(Object.keys(b.sessions.list.getSnapshot().byId).sort()).toEqual(['a', 'b', 'c'])
    })

    it('activates the right neighbor then the left neighbor when closing the active tab', () => {
      const b = readyBench(['a', 'b', 'c', 'd'])
      b.uiWorkspace.openSession(sid('b'))
      expect(currentMain(b)).toBe('b')

      b.uiWorkspace.closeTab(sid('b'))
      expect(openTabsOf(b)).toEqual(['a', 'c', 'd'])
      expect(currentMain(b)).toBe('c')

      b.uiWorkspace.closeTab(sid('d'))
      expect(openTabsOf(b)).toEqual(['a', 'c'])
      expect(currentMain(b)).toBe('c')

      b.uiWorkspace.closeTab(sid('c'))
      expect(openTabsOf(b)).toEqual(['a'])
      expect(currentMain(b)).toBe('a')
    })

    it('clears the main session when the last tab closes and keeps the session itself', () => {
      const backing = seedTabsStorage(undefined)
      const b = readyBench(['a'])
      const released = b.sessions.retained.map(item => item.release)
      b.uiWorkspace.closeTab(sid('a'))
      expect(openTabsOf(b)).toEqual([])
      expect(currentMain(b)).toBeUndefined()
      expect(released.every(fn => fn.mock.calls.length === 1)).toBe(true)
      expect(backing.get('dsh.sessions.current')).toBe('{}')
      expect(JSON.parse(backing.get(tabsStorageKey)!)).toEqual([])
      expect(b.workspaces.archiveCalls).toEqual([])
      expect(b.sessions.deleteCalls).toEqual([])
      expect(b.sessions.list.getSnapshot().byId[sid('a')]).toBeDefined()
    })

    /**
     * target: К1.1 (docs/plans/session-tabs.md, Г1) — закрытая активная вкладка не возвращается в список,
     * когда retain нового соседа синхронно перепубликует каталог сессий до смены mainReference.
     */
    it('does not re-add a closed active tab when mainView retain republishes the catalog mid-replace', () => {
      const b = readyBench(['a', 'b', 'c'])
      b.uiWorkspace.openSession(sid('b'))
      const originalRetain = b.sessions.retain.getMockImplementation()
      if (originalRetain === undefined) throw new Error('retain mock has no implementation')
      b.sessions.retain.mockImplementation((target, options) => {
        const reference = originalRetain(target, options)
        if (options?.source === 'mainView') {
          b.sessions.list.update(state => ({
            ...state,
            byId: Object.fromEntries(Object.entries(state.byId).map(([id, row]) => [
              id, { ...row, retainedBy: { ...row.retainedBy, mainView: String(id) === String(target) ? 1 : 0 } },
            ])),
          }))
        }
        return reference
      })
      b.uiWorkspace.closeTab(sid('b'))
      expect(openTabsOf(b)).toEqual(['a', 'c'])
      expect(currentMain(b)).toBe('c')
    })

    // spec: docs/plans/session-tabs.md (Г1) — К1.1, путь живого показа до строки в byId.
    it('keeps a freshly shown main tab when its catalog row is missing at ready, then keeps it once visible', () => {
      const b = readyBench(['a'])
      b.uiWorkspace.openSession(sid('fresh'))
      expect(openTabsOf(b)).toEqual(['a', 'fresh'])
      expect(currentMain(b)).toBe('fresh')

      // Ready catalogs republish before the new Session row reaches byId.
      b.sessions.list.set(sessionState([summary('a')], 'ready'))
      b.workspaces.list.set(workspaceState([workspace('w', [sid('a'), sid('fresh')])], []))
      expect(openTabsOf(b)).toEqual(['a', 'fresh'])
      expect(currentMain(b)).toBe('fresh')

      b.sessions.list.set(sessionState([summary('a'), summary('fresh')], 'ready'))
      expect(openTabsOf(b)).toEqual(['a', 'fresh'])
      expect(currentMain(b)).toBe('fresh')
    })

    // spec: docs/plans/session-tabs.md (Г1) — К1.1, строка byId появилась со скрытым origin.
    it('drops the late main tab when its catalog row is origin-hidden without losing other tabs or main view', () => {
      const b = readyBench(['a'])
      b.uiWorkspace.openSession(sid('fresh'))
      b.sessions.list.set(sessionState([summary('a')], 'ready'))
      expect(openTabsOf(b)).toEqual(['a', 'fresh'])

      b.sessions.list.set(sessionState([summary('a'), summary('fresh', { origin: 'subagent' })], 'ready'))
      expect(openTabsOf(b)).toEqual(['a'])
      // Main area keeps showing the hidden-origin Session (no neighbor switch, no clear), tab is gone.
      expect(currentMain(b)).toBe('fresh')
    })

    it('removes tabs on archive, archiveSession, deleteSession, origin hiding, and catalog disappearance', async () => {
      const b = readyBench(['a', 'b', 'c', 'd', 'e', 'f'])
      b.workspaces.list.update(state => ({ ...state, archivedSessionIds: [sid('a')] }))
      expect(openTabsOf(b)).toEqual(['b', 'c', 'd', 'e', 'f'])

      await b.uiWorkspace.archiveSession(sid('b'))
      expect(openTabsOf(b)).toEqual(['c', 'd', 'e', 'f'])

      await b.uiWorkspace.deleteSession(sid('c'))
      expect(openTabsOf(b)).toEqual(['d', 'e', 'f'])

      b.sessions.list.set(sessionState([
        summary('d', { origin: 'subagent' }), summary('e'), summary('f'),
      ]))
      expect(openTabsOf(b)).toEqual(['e', 'f'])

      b.sessions.list.set(sessionState([summary('f')]))
      expect(openTabsOf(b)).toEqual(['f'])
    })

    it('chooses the neighbor only after applying a whole batch archive and clears main when none remain', async () => {
      const b = readyBench(['a', 'b', 'c', 'd', 'e'])
      b.uiWorkspace.openSession(sid('b'))
      const archivedBatch = [sid('b'), sid('c'), sid('d')]
      b.workspaces.archiveAllSessions.mockImplementationOnce(async () => {
        b.workspaces.list.update(state => ({
          ...state, archivedSessionIds: [...state.archivedSessionIds, ...archivedBatch],
        }))
        return archivedBatch
      })
      const mainRetainCallsBefore = b.sessions.retain.mock.calls.filter(([, o]) => o?.source === 'mainView').length
      await b.uiWorkspace.archiveAllSessions(wid('w'))
      expect(openTabsOf(b)).toEqual(['a', 'e'])
      expect(currentMain(b)).toBe('e')
      // Exactly one main transition for the whole batch (to e), never through archived neighbors.
      expect(b.sessions.retain.mock.calls.filter(([, o]) => o?.source === 'mainView')).toHaveLength(mainRetainCallsBefore + 1)

      const remaining = [sid('a'), sid('e')]
      b.workspaces.archiveAllSessions.mockImplementationOnce(async () => {
        b.workspaces.list.update(state => ({
          ...state, archivedSessionIds: [...state.archivedSessionIds, ...remaining],
        }))
        return remaining
      })
      await b.uiWorkspace.archiveAllSessions(wid('w'))
      expect(openTabsOf(b)).toEqual([])
      expect(currentMain(b)).toBeUndefined()
      expect(b.sessions.retain.mock.calls.filter(([, o]) => o?.source === 'mainView')).toHaveLength(mainRetainCallsBefore + 1)
    })

    it('chooses the left neighbor after a batch removes the active tab and every tab to its right', async () => {
      const b = readyBench(['a', 'b', 'c', 'd'])
      b.uiWorkspace.openSession(sid('c'))
      const archivedBatch = [sid('c'), sid('d')]
      b.workspaces.archiveAllSessions.mockImplementationOnce(async () => {
        b.workspaces.list.update(state => ({
          ...state, archivedSessionIds: [...state.archivedSessionIds, ...archivedBatch],
        }))
        return archivedBatch
      })
      await b.uiWorkspace.archiveAllSessions(wid('w'))
      expect(openTabsOf(b)).toEqual(['a', 'b'])
      expect(currentMain(b)).toBe('b')
    })

    it.each([
      ['invalid JSON', '{broken'],
      ['null', 'null'],
      ['an object', '{"a":1}'],
      ['non-string entries', '["a",1]'],
      ['a bare string', '"abc"'],
    ])('treats stored %s as an empty open list', (_label, raw) => {
      seedTabsStorage(raw)
      const b = bench()
      expect(openTabsOf(b)).toEqual([])
    })

    it('restores a stored array of ids under dsh.sessionTabs.v1 in its stored order once catalogs are ready', async () => {
      seedTabsStorage(JSON.stringify(['second', 'first', 'second']), { sessionId: sid('first') })
      const b = bench({
        sessions: sessionState([summary('first'), summary('second'), summary('third')], 'ready'),
        workspaces: workspaceState([workspace('w', [sid('first'), sid('second'), sid('third')])], []),
      })
      await vi.waitFor(() => { expect(currentMain(b)).toBe('first') })
      expect(openTabsOf(b)).toEqual(['second', 'first'])
    })

    it('neither clears nor rewrites stored tabs until both catalogs are ready, then drops unknown and archived ids', () => {
      const raw = JSON.stringify(['k3', 'ghost', 'k1', 'k2'])
      const backing = seedTabsStorage(raw, { sessionId: sid('k1') })
      const b = bench({
        workspaces: workspaceState([workspace('w', [sid('k1'), sid('k2'), sid('k3')])], [sid('k2')], 'pending'),
        sessions: sessionState([summary('k3'), summary('k1'), summary('k2')], 'pending'),
      })
      expect(openTabsOf(b)).toEqual(['k3', 'ghost', 'k1', 'k2'])
      expect(backing.get(tabsStorageKey)).toBe(raw)

      // Session catalog becomes ready while Workspaces are still pending: still untouched.
      b.sessions.list.set(sessionState([summary('k3'), summary('k1'), summary('k2')], 'ready'))
      expect(openTabsOf(b)).toEqual(['k3', 'ghost', 'k1', 'k2'])
      expect(backing.get(tabsStorageKey)).toBe(raw)

      // Workspace list becomes ready: unknown and archived ids drop, valid order survives.
      b.workspaces.list.set(workspaceState([workspace('w', [sid('k1'), sid('k2'), sid('k3')])], [sid('k2')], 'ready'))
      expect(openTabsOf(b)).toEqual(['k3', 'k1'])
      expect(JSON.parse(backing.get(tabsStorageKey)!)).toEqual(['k3', 'k1'])
    })

    it('keeps the startup blank-session tab added by the ordinary open path', async () => {
      seedTabsStorage(undefined, {})
      const b = bench({
        workspaces: workspaceState([workspace('a', [sid('existing')])]),
        sessions: sessionState([summary('existing')], 'pending'),
      })
      b.sessions.list.set(sessionState([summary('existing')], 'ready'))
      await vi.waitFor(() => { expect(openTabsOf(b)).toEqual([sid('created-a')].map(String)) })
      expect(currentMain(b)).toBe('created-a')
    })

    it('keeps an empty list after closing the last tab only until reload, when startup blank adds its tab', async () => {
      const backing = seedTabsStorage(undefined, {})
      const first = readyBench(['only'])
      first.uiWorkspace.closeTab(sid('only'))
      expect(openTabsOf(first)).toEqual([])
      expect(currentMain(first)).toBeUndefined()
      expect(backing.get(tabsStorageKey)).toBe('[]')
      await first.ctx.fiber.dispose()

      backing.set('dsh.sessions.current', '{}')
      const second = bench({
        workspaces: workspaceState([workspace('w', [sid('old')])]),
        sessions: sessionState([summary('old')], 'pending'),
      })
      expect(openTabsOf(second)).toEqual([])
      second.sessions.list.set(sessionState([summary('old'), summary('created-w', { blank: true })], 'ready'))
      await vi.waitFor(() => { expect(openTabsOf(second)).toContain('created-w') })
      expect(openTabsOf(second)).toEqual(['created-w'])
    })

    /**
     * spec: docs/plans/session-tabs.md (Г2)
     * invariant: startup restoration of the saved main Session, New Session, and
     * reopening an existing tab all pass through the same open path and add or
     * activate the tab without moving existing tabs.
     */
    it('adds or activates the tab for startup restoration and New Session', async () => {
      seedTabsStorage(JSON.stringify(['other']), { sessionId: sid('saved') })
      const b = bench({
        sessions: sessionState([
          summary('saved'), summary('other'), summary('blank', { blank: true, cwd: '/w/w' }),
        ], 'ready'),
        workspaces: workspaceState([workspace('w', [sid('saved'), sid('other'), sid('blank')])]),
      })
      await vi.waitFor(() => { expect(currentMain(b)).toBe('saved') })
      expect(openTabsOf(b)).toEqual(['other', 'saved'])

      b.uiWorkspace.startSession(wid('w'))
      await vi.waitFor(() => { expect(currentMain(b)).toBe('blank') })
      expect(openTabsOf(b)).toEqual(['other', 'saved', 'blank'])

      b.uiWorkspace.startSession(wid('w'))
      await vi.waitFor(() => { expect(currentMain(b)).toBe('blank') })
      expect(openTabsOf(b)).toEqual(['other', 'saved', 'blank'])
    })
  })
})
