// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { describe, expect, it, vi } from 'vitest'
import type { ModelCatalog, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionConfigInput } from '@deepseek-ai/dsh-mission'
import type {
  MissionDetail, MissionExecutorLine, MissionId, MissionPassReviewRequest, MissionRouteChangeRequest, MissionSummary,
  MissionTicketAcceptRequest,
} from '@deepseek-ai/dsh-mission/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { apply, inject, MISSION_ROW_KEY } from '../src/client/index.ts'
import { apply as applyNodeHalf } from '../src/index.ts'
import { NS } from '../src/client/locales.ts'
import { MissionIcon } from '../src/client/MissionIcon.tsx'
import { MissionPage, type MissionPageInjected } from '../src/client/MissionPage.tsx'
import { MissionSettings } from '../src/client/MissionSettings.tsx'
import type { MissionSettingsForm } from '../src/client/mission-settings-form.ts'
import { detail as storedDetail, modelCatalog } from './remote-fixtures.client.ts'

/** The generated contribution is a build artifact; the mount boundary is what this face test covers. */
vi.mock('@deepseek-ai/dsh-mission/remote', () => ({ default: { package: '@deepseek-ai/dsh-mission', methods: {} } }))

/** One stored Mission row for the scripted Remote namespace. */
const stored: MissionSummary = {
  id: 'mission-1' as MissionId, title: 'Ship release', phase: 'design', applications: [], updatedAt: 0,
}

/**
 * Declare the two slots this plugin contributes to.
 * @param slots - the test slot registry.
 * @returns the disposer of the root declaration.
 */
function declare(slots: SlotRegistry): () => void {
  return slots.register({
    name: 'root',
    children: {
      'main': { kind: 'keyed', scope: 'root' },
      'sidebar.panellist': { kind: 'list', scope: 'root' },
      'plugins.row.config': { kind: 'keyed', scope: 'root' },
    },
  } as never, () => null)
}

/**
 * Boot the browser plugin over a real slot registry and locale runtime, with a
 * Remote carrier that installs the generated `mission` namespace on mount.
 * @param declareSlots - whether the owning slots are declared before the plugin starts.
 * @returns the mounted plugin and the scripted Remote facts.
 */
async function bench(declareSlots = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.get('slots') as SlotRegistry
  const declaration = declareSlots ? declare(slots) : () => {}
  ctx.provide('locale', new LocaleRuntime(ctx))
  const mounted: unknown[] = []
  const missionApi = {
    list: vi.fn(async (): Promise<RemoteResult<MissionSummary[]>> => ({ ok: true, value: [] })),
    executorLines: vi.fn(async (): Promise<RemoteResult<MissionExecutorLine[]>> => ({ ok: true, value: [] })),
    create: vi.fn(async (): Promise<RemoteResult<MissionSummary>> => ({ ok: true, value: stored })),
    detail: vi.fn(async (id: MissionId): Promise<RemoteResult<MissionDetail>> => ({
      ok: true,
      value: storedDetail(id, {
        phase: 'execution',
        executors: [{
          application: 'core',
          session: 'core-session' as SessionId,
          branch: 'mission/mission-1-core',
          worktree: '/checkouts/mission/mission-1-core',
          baseCommit: 'a'.repeat(40),
          startedAt: 0,
          status: 'running',
        }],
      }),
    })),
    confirmDesign: vi.fn(async (id: MissionId): Promise<RemoteResult<MissionDetail>> => ({
      ok: true, value: storedDetail(id, { phase: 'gates' }),
    })),
    setArchitectRoute: vi.fn(async (request: MissionRouteChangeRequest): Promise<RemoteResult<MissionDetail>> => ({
      ok: true,
      value: storedDetail(request.id, {
        architectRoute: {
          provider: request.provider,
          model: request.model,
          ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
        },
      }),
    })),
    setLeadRoute: vi.fn(async (request: MissionRouteChangeRequest): Promise<RemoteResult<MissionDetail>> => ({
      ok: true,
      value: storedDetail(request.id, {
        leadRoute: {
          provider: request.provider,
          model: request.model,
          ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
        },
      }),
    })),
    acceptTicket: vi.fn(async (request: MissionTicketAcceptRequest): Promise<RemoteResult<MissionDetail>> => ({
      ok: true,
      value: storedDetail(request.id, {
        tickets: [{
          id: request.ticket,
          title: request.ticket,
          application: 'core',
          demoPath: `demo/${request.ticket}.md`,
          accepted: true,
          status: 'pending',
          blockers: [],
        }],
      }),
    })),
    reviewPass: vi.fn(async (request: MissionPassReviewRequest): Promise<RemoteResult<MissionDetail>> => ({
      ok: true,
      value: storedDetail(request.id, {
        reviews: [{ application: request.application, decision: request.decision, at: 2_000 }],
      }),
    })),
    delete: vi.fn(async (): Promise<RemoteResult<void>> => ({ ok: true, value: undefined })),
  }
  const sessionApi = {
    modelCatalog: vi.fn(async (): Promise<RemoteResult<ModelCatalog>> => ({ ok: true, value: modelCatalog })),
  }
  const presetApi = {
    list: vi.fn(async (): Promise<RemoteResult<{ presets: { id: string; isDefault: boolean }[] }>> =>
      ({ ok: true, value: { presets: [{ id: 'standard', isDefault: true }] } })),
  }
  const missionForm = stubConfigForm<MissionConfigInput>()
  const openSession = vi.fn<(session: SessionId) => void>()
  ctx.provide('uiWorkspace', { openSession } as never)
  ctx.provide('remote.session', sessionApi as never)
  ctx.provide('remote.agentPresets', presetApi as never)
  ctx.provide('configForms', {
    get: () => missionForm.scope,
    whileServed: (_namespaces: readonly string[], register: () => () => void) => register(),
  } as never)
  ctx.provide('remote', {
    $mount: async (contribution: unknown) => {
      mounted.push(contribution)
      ctx.provide('remote.mission', missionApi as never)
      return async () => {}
    },
    mission: missionApi,
    session: sessionApi,
    agentPresets: presetApi,
  } as never)

  const fiber = ctx.plugin({ inject: [...inject], apply })
  await fiber.await()
  return { ctx, slots, declaration, fiber, mounted, missionApi, sessionApi, presetApi, missionForm, openSession }
}

describe('Missions browser plugin', () => {
  it('ships an empty node half', () => {
    expect(typeof applyNodeHalf).toBe('function')
    applyNodeHalf()
  })

  it('mounts the mission Remote, then registers the page and its sidebar entry', async () => {
    const browser = await bench()
    expect(inject).toEqual([
      'slots', 'locale', 'remote', 'remote.session', 'remote.agentPresets', 'uiWorkspace', 'configForms',
    ])
    expect(browser.mounted).toEqual([{ package: '@deepseek-ai/dsh-mission', methods: {} }])

    const main = browser.slots.entries('main')[0]
    expect(main?.component).toBe(MissionPage)
    expect(main?.options).toMatchObject({ key: 'missions' })
    expect(main?.locale).toBe(NS)
    const injected = (main?.inject as (() => MissionPageInjected) | undefined)?.()
    if (injected === undefined) throw new Error('The page registration must carry its injected face')
    expect(injected.hooks.missions.getSnapshot()).toEqual({
      status: 'idle',
      missions: [],
      submitting: false,
      detail: { status: 'idle' },
      confirming: false,
      gateFailed: false,
      catalog: { status: 'idle' },
      routes: { architect: { saving: false, failure: null }, lead: { saving: false, failure: null } },
      acceptingTicket: null,
      acceptFailure: null,
      reviewing: null,
      reviewFailure: null,
      executors: { status: 'idle' },
      deleting: null,
      deleteFailure: null,
    })
    const stop = injected.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(browser.missionApi.list).toHaveBeenCalledTimes(1) })
    await injected.onCreate({ title: 'Ship release', task: 'Ship it' })
    expect(browser.missionApi.create).toHaveBeenCalledWith({ title: 'Ship release', task: 'Ship it' })
    await injected.onSelect(stored.id)
    expect(browser.missionApi.detail).toHaveBeenCalledWith(stored.id)
    await vi.waitFor(() => { expect(browser.missionApi.executorLines).toHaveBeenCalledWith(stored.id) })
    await injected.onConfirmDesign(stored.id)
    expect(browser.missionApi.confirmDesign).toHaveBeenCalledWith(stored.id)
    await injected.onLoadCatalog()
    expect(browser.sessionApi.modelCatalog).toHaveBeenCalledTimes(1)
    await injected.onSetArchitectRoute({ id: stored.id, provider: 'deepseek', model: 'deepseek-chat' })
    expect(browser.missionApi.setArchitectRoute).toHaveBeenCalledWith({
      id: stored.id, provider: 'deepseek', model: 'deepseek-chat',
    })
    await injected.onSetLeadRoute({ id: stored.id, provider: 'deepseek', model: 'deepseek-chat' })
    expect(browser.missionApi.setLeadRoute).toHaveBeenCalledWith({
      id: stored.id, provider: 'deepseek', model: 'deepseek-chat',
    })
    await injected.onDelete(stored.id)
    expect(browser.missionApi.delete).toHaveBeenCalledWith(stored.id)
    await injected.onAcceptTicket({ id: stored.id, ticket: 't-1' })
    expect(browser.missionApi.acceptTicket).toHaveBeenCalledWith({ id: stored.id, ticket: 't-1' })
    await injected.onReviewPass({ id: stored.id, application: 'core', decision: 'returned', remark: 'Fix the diff' })
    expect(browser.missionApi.reviewPass).toHaveBeenCalledWith({
      id: stored.id, application: 'core', decision: 'returned', remark: 'Fix the diff',
    })
    injected.onOpenSession('executor-session' as SessionId)
    expect(browser.openSession).toHaveBeenCalledWith('executor-session')
    stop()

    const row = browser.slots.entries('plugins.row.config')[0]
    expect(row?.component).toBe(MissionSettings)
    expect(row?.options).toMatchObject({ key: MISSION_ROW_KEY })
    expect(row?.locale).toBe(NS)
    const rowInjected = (row?.inject as (() => ReturnType<MissionSettingsForm['inject']>) | undefined)?.()
    if (rowInjected === undefined) throw new Error('The row registration must carry its injected face')
    expect(rowInjected.hooks.missionSettings.getSnapshot().available).toBe(false)
    // The row page reads the preset roster through the Remote carrier: one
    // refused read leaves the form naming the refusal, the retry reads again.
    browser.presetApi.list.mockResolvedValueOnce({
      ok: false,
      error: new RemoteError('agent-preset/not-found', 'offline', { agentPreset: 'missing', available: [] }),
    })
    rowInjected.loadPresets()
    await vi.waitFor(() => {
      expect(rowInjected.hooks.missionSettings.getSnapshot().presets.status).toBe('failed')
    })
    rowInjected.loadPresets()
    await vi.waitFor(() => {
      expect(rowInjected.hooks.missionSettings.getSnapshot().presets.ids).toEqual(['standard'])
    })
    expect(browser.presetApi.list).toHaveBeenCalledTimes(2)

    const panel = browser.slots.entries('sidebar.panellist')[0]
    expect(panel?.component).toBe(MissionIcon)
    expect(panel?.options).toMatchObject({ id: 'missions', order: 20 })
    expect(panel?.locale).toBe(NS)
    expect((panel?.options.label as () => string)()).toBe(browser.ctx.locale.bind(NS)('panel'))

    // Both contributions belong to the plugin fiber and leave with it.
    await browser.fiber.dispose()
    expect(browser.slots.entries('main')).toHaveLength(0)
    expect(browser.slots.entries('sidebar.panellist')).toHaveLength(0)
    expect(browser.slots.entries('plugins.row.config')).toHaveLength(0)
    browser.declaration()
    await browser.ctx.fiber.dispose()
  })

  it('waits for the owning slots to be declared before contributing', async () => {
    const browser = await bench(false)
    expect(browser.slots.entries('main')).toHaveLength(0)
    expect(browser.slots.entries('sidebar.panellist')).toHaveLength(0)
    expect(browser.slots.entries('plugins.row.config')).toHaveLength(0)

    const declaration = declare(browser.slots)
    await vi.waitFor(() => {
      expect(browser.slots.entries('main')).toHaveLength(1)
      expect(browser.slots.entries('sidebar.panellist')).toHaveLength(1)
      expect(browser.slots.entries('plugins.row.config')).toHaveLength(1)
    })

    declaration()
    await vi.waitFor(() => {
      expect(browser.slots.entries('main')).toHaveLength(0)
      expect(browser.slots.entries('sidebar.panellist')).toHaveLength(0)
      expect(browser.slots.entries('plugins.row.config')).toHaveLength(0)
    })
    await browser.fiber.dispose()
    await browser.ctx.fiber.dispose()
  })
})
