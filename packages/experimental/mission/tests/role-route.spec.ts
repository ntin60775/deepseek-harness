/**
 * Ticket 10 — the architect route the card shows is the pin stored on the
 * Mission record, the operator can change it through the controller, an
 * unavailable route is refused without touching the pin, a role pin never
 * changes the deployment default, and a new Mission still starts from the mode
 * config.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { missionRecordSchema, type MissionRecord } from '../src/spec.ts'
import type { MissionConfigValues } from '../src/config.ts'
import type { MissionId, MissionPreflight } from '../src/types.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

/** Default configured architect route the fixture pins on every new architect Session. */
const CONFIG_ROUTE = {
  provider: 'test-provider',
  model: 'architect',
  reasoningEffort: 'high',
} as const

/** Registered route used to prove a changed pin wins over the config. */
const CHANGED_ROUTE = {
  provider: 'test-provider',
  model: 'lead',
  reasoningEffort: 'high',
} as const

/** Verdict recorded concurrently with a route change. */
const APPLICABLE: MissionPreflight = {
  verdict: 'applicable',
  applications: [{
    application: 'alpha',
    entryPoints: ['src/index.ts'],
    result: 'the alpha host service records the verdict',
  }],
}

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(configure?: (base: MissionConfigValues) => MissionConfigValues): Promise<MissionHarness> {
  const harness = await missionHarness(configure === undefined ? {} : { configure })
  active.push(harness)
  return harness
}

/** Create one Mission and return its identity and architect Session. */
async function createMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; architect: SessionId }> {
  const summary = await harness.service.remoteCreate({ title: 'Route mission', task: 'Choose the architect route.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
  return { id: summary.id, architect: brandString<SessionId>(architect) }
}

/** A schema-valid record with the given write time and overrides. */
function seededRecord(updatedAt: number, overrides: Partial<MissionRecord> = {}): MissionRecord {
  return {
    title: 'Seeded mission',
    task: 'Seeded task',
    phase: 'design',
    applications: [],
    tickets: [],
    sessions: {},
    applicationBranches: {},
    marks: {},
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  }
}

/** Seed one record through the durable domain. */
async function seedRecord(harness: MissionHarness, id: MissionId, record: MissionRecord): Promise<void> {
  const domain = harness.ctx.storageDomain.get('mission')
  if (domain === undefined) throw new Error('mission domain is not open')
  await domain.table('missions').put(id, record)
}

/** Every durable model selection of the architect Session, in log order. */
async function selections(
  harness: MissionHarness,
  architect: SessionId,
): Promise<readonly { provider: string; model: string; reasoningEffort?: string }[]> {
  const events = await harness.sessionEvents(architect)
  return events.flatMap(event => event.type === 'model/selection' ? [event.data] : [])
}

describe('К10.1 architect route is visible on the Mission card', () => {
  it('reports the configured route right after creation', async () => {
    const harness = await open()
    const { id } = await createMission(harness)

    const detail = await harness.service.remoteDetail(id)

    // Expected value written out by hand from the fixture configuration.
    expect(detail.architectRoute).toEqual({
      provider: 'test-provider',
      model: 'architect',
      reasoningEffort: 'high',
    })
    expect(detail.architectRoute).toEqual(harness.config.roles.architect)
  })

  it('keeps the Mission pin when the Session selector changes the running model', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    expect(await harness.service.remoteDetail(id)).toMatchObject({ architectRoute: CONFIG_ROUTE })

    await harness.sessionController.selectModel({ sessionId: architect, ...CHANGED_ROUTE })

    // The card shows the Mission's pin, not a selection made through the Session's own selector.
    const detail = await harness.service.remoteDetail(id)
    expect(detail.architectRoute).toEqual(CONFIG_ROUTE)
    expect((await selections(harness, architect)).at(-1)).toEqual(CHANGED_ROUTE)
    expect(harness.config.roles.architect).toEqual(CONFIG_ROUTE)
  })

  it('reports a null route for a record without a stored pin even when its Session is pinned', async () => {
    const harness = await open()
    const created = await harness.ctx.agents.create({
      sessionId: brandString<SessionId>('session-unpinned'),
      meta: { cwd: harness.repository },
    })
    await harness.sessionController.selectModel({ sessionId: created.agent.id, ...CHANGED_ROUTE })
    const id = brandString<MissionId>('mission-unpinned')
    await seedRecord(harness, id, seededRecord(1_000, {
      sessions: { architect: created.agent.id },
    }))

    const detail = await harness.service.remoteDetail(id)

    expect(detail.architectRoute).toBeNull()
    expect(harness.config.roles.architect).toEqual(CONFIG_ROUTE)
  })

  it('reports a stored pin on a legacy record without an architect Session', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-legacy-pin')
    const storedRoute = { provider: 'test-provider', model: 'executor' }
    await seedRecord(harness, id, seededRecord(1_000, { architectRoute: storedRoute }))

    const detail = await harness.service.remoteDetail(id)

    expect(detail.architectRoute).toEqual(storedRoute)
    expect(detail.architectSession).toBeUndefined()
  })
})

describe('К10.2 operator changes the architect route', () => {
  it('appends exactly one model/selection and returns the new route', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    expect(await selections(harness, architect)).toEqual([CONFIG_ROUTE])

    const detail = await harness.service.remoteSetArchitectRoute({ id, ...CHANGED_ROUTE })

    expect(detail.architectRoute).toEqual(CHANGED_ROUTE)
    expect(detail.architectRoute).not.toEqual(harness.config.roles.architect)
    const events = await harness.sessionEvents(architect)
    const recorded = events.filter(event => event.type === 'model/selection')
    expect(recorded).toHaveLength(2)
    expect(recorded.at(-1)).toMatchObject({ type: 'model/selection', data: CHANGED_ROUTE })
    // The Mission record keeps the pin the card shows.
    expect(harness.readRecord(id).architectRoute).toEqual(CHANGED_ROUTE)
  })

  it('restores the deployment default selection after pinning the Mission route', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    const defaults = harness.ctx.agentDefaultModel
    let deployed = defaults.currentSelection()
    const save = vi.spyOn(defaults, 'saveSelection').mockImplementation(async (next) => {
      deployed = { ...next }
    })
    vi.spyOn(defaults, 'currentSelection').mockImplementation(() => ({ ...deployed }))
    const before = defaults.currentSelection()

    const detail = await harness.service.remoteSetArchitectRoute({ id, ...CHANGED_ROUTE })

    expect(detail.architectRoute).toEqual(CHANGED_ROUTE)
    expect(defaults.currentSelection()).toEqual(before)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenNthCalledWith(1, CHANGED_ROUTE)
    expect(save).toHaveBeenLastCalledWith(before)
    // The Session's own route did change: the controller call is not skipped.
    expect((await selections(harness, architect)).at(-1)).toEqual(CHANGED_ROUTE)
  })

  it('keeps the Mission pin when the deployment default cannot be restored', async () => {
    const harness = await open()
    const { id } = await createMission(harness)
    let calls = 0
    vi.spyOn(harness.ctx.agentDefaultModel, 'saveSelection').mockImplementation(async () => {
      calls += 1
      if (calls === 2) throw new Error('profile write offline')
    })
    const warn = vi.spyOn(harness.ctx.logger, 'warn')

    const detail = await harness.service.remoteSetArchitectRoute({ id, ...CHANGED_ROUTE })

    expect(detail.architectRoute).toEqual(CHANGED_ROUTE)
    expect(harness.readRecord(id).architectRoute).toEqual(CHANGED_ROUTE)
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('restored default model selection failed: profile write offline'),
    )
  })

  it('records a route without a reasoning effort when the model has no effort tiers', async () => {
    const harness = await open()
    const { id } = await createMission(harness)

    const detail = await harness.service.remoteSetArchitectRoute({
      id,
      provider: 'test-provider',
      model: 'default-model',
    })

    expect(detail.architectRoute).toEqual({ provider: 'test-provider', model: 'default-model' })
    const route = detail.architectRoute
    if (route === null) throw new Error('expected a stored route')
    expect(Object.hasOwn(route, 'reasoningEffort')).toBe(false)
    expect(harness.readRecord(id).architectRoute).toEqual({ provider: 'test-provider', model: 'default-model' })
  })
})

describe('К10.2 concurrent record writes', () => {
  it('keeps a verdict recorded before the route write lands', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    const select = harness.sessionController.selectModel.bind(harness.sessionController)
    let release!: () => void
    const paused = new Promise<void>((resolve) => { release = resolve })
    vi.spyOn(harness.sessionController, 'selectModel').mockImplementation(async (request) => {
      await paused
      return select(request)
    })

    const route = harness.service.remoteSetArchitectRoute({ id, ...CHANGED_ROUTE })
    await harness.service.recordPreflight(architect, APPLICABLE)
    release()
    const detail = await route

    const record = harness.readRecord(id)
    expect(record.preflight).toEqual(APPLICABLE)
    expect(record.architectRoute).toEqual(CHANGED_ROUTE)
    expect(record.phase).toBe('design')
    expect(detail.preflight).toEqual(APPLICABLE)
    expect(detail.architectRoute).toEqual(CHANGED_ROUTE)
  })
})

describe('К10.3 an unavailable route is refused', () => {
  it('rejects an unknown model, keeps the previous pin, and reports the controller code', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    const before = await harness.sessionEvents(architect)

    const failure = await harness.service.remoteSetArchitectRoute({
      id,
      provider: 'test-provider',
      model: 'missing-model',
      reasoningEffort: 'high',
    }).then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({
      name: 'RemoteError',
      code: 'session/model-unavailable',
      details: { provider: 'test-provider', model: 'missing-model' },
    })
    expect(String(failure)).toContain('Select an available model before sending a message.')
    expect((await harness.sessionEvents(architect)).length).toBe(before.length)
    expect((await harness.service.remoteDetail(id)).architectRoute).toEqual(CONFIG_ROUTE)
  })

  it('rejects an unsupported reasoning effort, keeps the previous pin, and reports the controller code', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    const before = await harness.sessionEvents(architect)

    const failure = await harness.service.remoteSetArchitectRoute({
      id,
      provider: 'test-provider',
      model: 'lead',
      reasoningEffort: 'ultra',
    }).then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({
      name: 'RemoteError',
      code: 'session/model-unavailable',
      details: { provider: 'test-provider', model: 'lead' },
    })
    expect(String(failure)).toContain('does not support reasoning effort "ultra"')
    expect((await harness.sessionEvents(architect)).length).toBe(before.length)
    expect((await harness.service.remoteDetail(id)).architectRoute).toEqual(CONFIG_ROUTE)
  })
})

describe('К10.4 a route change is scoped to one Mission', () => {
  it('starts a new Mission on the config route after another Mission changed its own', async () => {
    const harness = await open()
    const first = await createMission(harness)
    await harness.service.remoteSetArchitectRoute({ id: first.id, ...CHANGED_ROUTE })

    const second = await createMission(harness)

    expect((await harness.service.remoteDetail(first.id)).architectRoute).toEqual(CHANGED_ROUTE)
    expect((await harness.service.remoteDetail(second.id)).architectRoute).toEqual(CONFIG_ROUTE)
    expect(harness.config.roles.architect).toEqual(CONFIG_ROUTE)
    expect(await selections(harness, second.architect)).toEqual([CONFIG_ROUTE])
  })
})

describe('architect route refusals', () => {
  it('rejects an unknown Mission identity with mission/not-found', async () => {
    const harness = await open()
    const missing = brandString<MissionId>('mission-unknown')

    await expect(harness.service.remoteSetArchitectRoute({
      id: missing,
      provider: 'test-provider',
      model: 'lead',
      reasoningEffort: 'high',
    })).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/not-found',
      details: { missionId: missing },
    })
  })

  it('rejects a change for a stored record without an architect Session', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-no-architect')
    await seedRecord(harness, id, seededRecord(1_000))

    await expect(harness.service.remoteSetArchitectRoute({
      id,
      provider: 'test-provider',
      model: 'lead',
      reasoningEffort: 'high',
    })).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/architect-unavailable',
      details: { missionId: id },
    })
  })

  it('reports a null route and stored facts when the architect Session cannot be resolved', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-cold-architect')
    const architect = brandString<SessionId>('session-missing')
    await seedRecord(harness, id, missionRecordSchema.parse(seededRecord(1_000, {
      sessions: { architect },
    })))

    const detail = await harness.service.remoteDetail(id)

    expect(detail.architectRoute).toBeNull()
    // Stored facts stay readable when the Session is cold.
    expect(detail.phase).toBe('design')
    expect(detail.architectSession).toBe(architect)
  })

  it('reports a null route for detail of a record without an architect Session', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-no-architect-detail')
    await seedRecord(harness, id, seededRecord(1_000))

    const detail = await harness.service.remoteDetail(id)

    expect(detail.architectSession).toBeUndefined()
    expect(detail.architectRoute).toBeNull()
  })
})
