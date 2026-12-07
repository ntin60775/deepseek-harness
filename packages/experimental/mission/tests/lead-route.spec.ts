/**
 * Ticket 11 — the lead route is projected from the Mission record, the
 * operator can change it through the lead Session's controller, an
 * unavailable route is refused without touching the pin, a role pin never
 * changes the deployment default, and a new Mission starts its lead from the
 * mode config.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { missionRecordSchema, type MissionRecord } from '../src/spec.ts'
import type { MissionConfigValues } from '../src/config.ts'
import type { MissionId, MissionPreflight } from '../src/types.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

/** Configured lead route the fixture pins on every lead Session. */
const CONFIG_ROUTE = {
  provider: 'test-provider',
  model: 'lead',
  reasoningEffort: 'high',
} as const

/** Registered route used to prove a changed pin wins over the config. */
const CHANGED_ROUTE = {
  provider: 'test-provider',
  model: 'executor',
  reasoningEffort: 'high',
} as const

/** One applicable verdict naming the alpha application. */
const APPLICABLE: MissionPreflight = {
  verdict: 'applicable',
  applications: [{
    application: 'alpha',
    entryPoints: ['src/index.ts'],
    result: 'the alpha host service records the lead route',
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

/** Create one Mission, record the verdict, confirm the gate, and start its lead. */
async function createLeadMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; architect: SessionId; lead: SessionId }> {
  const summary = await harness.service.remoteCreate({ title: 'Lead route mission', task: 'Show the lead route.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
  const architectId = brandString<SessionId>(architect)
  await harness.service.recordPreflight(architectId, APPLICABLE)
  await harness.service.remoteConfirmDesign(summary.id)
  const handover = await harness.service.handover(architectId)
  return { id: summary.id, architect: architectId, lead: handover.leadSession }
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
async function seedRecord(
  harness: MissionHarness,
  id: MissionId,
  record: MissionRecord,
): Promise<void> {
  const domain = harness.ctx.storageDomain.get('mission')
  if (domain === undefined) throw new Error('mission domain is not open')
  await domain.table('missions').put(id, missionRecordSchema.parse(record))
}

/** Every durable model selection of one Session, in log order. */
async function selections(
  harness: MissionHarness,
  sessionId: SessionId,
): Promise<readonly { provider: string; model: string; reasoningEffort?: string }[]> {
  const events = await harness.sessionEvents(sessionId)
  return events.flatMap(event => event.type === 'model/selection' ? [event.data] : [])
}

describe('К11.1 lead route is visible on the Mission card', () => {
  it('reports the configured lead route and the lead Session after handover', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)

    const detail = await harness.service.remoteDetail(id)

    // Expected value written out by hand from the fixture configuration.
    expect(detail.leadRoute).toEqual({
      provider: 'test-provider',
      model: 'lead',
      reasoningEffort: 'high',
    })
    expect(detail.leadRoute).toEqual(harness.config.roles.lead)
    expect(detail.leadSession).toBe(lead)
    expect(harness.readRecord(id).leadRoute).toEqual(harness.config.roles.lead)
  })

  it('reports a null lead route and no lead Session key before a lead exists', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'No lead', task: 'Wait for the gate.' })

    const detail = await harness.service.remoteDetail(summary.id)

    expect(detail.leadRoute).toBeNull()
    expect('leadSession' in detail).toBe(false)
    expect(detail.architectRoute).toEqual(harness.config.roles.architect)
  })

  it('round-trips a stored lead route on a legacy record without a lead Session', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-legacy-lead-route')
    const stored = { provider: 'test-provider', model: 'executor' }
    await seedRecord(harness, id, seededRecord(1_000, { leadRoute: stored }))

    const detail = await harness.service.remoteDetail(id)

    expect(detail.leadRoute).toEqual(stored)
    expect('leadSession' in detail).toBe(false)
  })
})

describe('К11.2 operator changes the lead route', () => {
  it('appends exactly one model/selection to the lead Session and returns the new route', async () => {
    const harness = await open()
    const { id, architect, lead } = await createLeadMission(harness)
    const architectSelectionsBefore = await selections(harness, architect)

    const detail = await harness.service.remoteSetLeadRoute({ id, ...CHANGED_ROUTE })

    expect(detail.leadRoute).toEqual(CHANGED_ROUTE)
    expect(detail.leadRoute).not.toEqual(harness.config.roles.lead)
    const leadSelections = await selections(harness, lead)
    expect(leadSelections).toHaveLength(2)
    expect(leadSelections.at(-1)).toEqual(CHANGED_ROUTE)
    expect(await selections(harness, architect)).toEqual(architectSelectionsBefore)
    expect(harness.readRecord(id).leadRoute).toEqual(CHANGED_ROUTE)
  })

  it('records a route without a reasoning effort when the model has no effort tiers', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)

    const detail = await harness.service.remoteSetLeadRoute({
      id,
      provider: 'test-provider',
      model: 'default-model',
    })

    expect(detail.leadRoute).toEqual({ provider: 'test-provider', model: 'default-model' })
    const route = detail.leadRoute
    if (route === null) throw new Error('expected a stored lead route')
    expect(Object.hasOwn(route, 'reasoningEffort')).toBe(false)
    const saved = (await selections(harness, lead)).at(-1)
    if (saved === undefined) throw new Error('expected a lead selection')
    expect(Object.hasOwn(saved, 'reasoningEffort')).toBe(false)
    expect(harness.readRecord(id).leadRoute).toEqual({ provider: 'test-provider', model: 'default-model' })
  })
})

describe('К11.3 an unavailable lead route is refused', () => {
  it('rejects an unknown model, keeps the previous pin, and reports the controller code', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)
    const before = await harness.sessionEvents(lead)

    const failure = await harness.service.remoteSetLeadRoute({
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
    expect((await harness.sessionEvents(lead)).length).toBe(before.length)
    expect(harness.readRecord(id).leadRoute).toEqual(CONFIG_ROUTE)
    expect((await harness.service.remoteDetail(id)).leadRoute).toEqual(CONFIG_ROUTE)
  })

  it('rejects an unsupported reasoning effort and keeps the previous pin', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)
    const before = await harness.sessionEvents(lead)

    const failure = await harness.service.remoteSetLeadRoute({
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
    expect((await harness.sessionEvents(lead)).length).toBe(before.length)
    expect(harness.readRecord(id).leadRoute).toEqual(CONFIG_ROUTE)
  })

  it('rejects a change for a Mission without a lead Session', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'No lead', task: 'Wait for the gate.' })

    await expect(harness.service.remoteSetLeadRoute({
      id: summary.id,
      provider: 'test-provider',
      model: 'lead',
      reasoningEffort: 'high',
    })).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/lead-unavailable',
      details: { missionId: summary.id },
    })
  })

  it('rejects an unknown Mission identity with mission/not-found', async () => {
    const harness = await open()
    const missing = brandString<MissionId>('mission-unknown')

    await expect(harness.service.remoteSetLeadRoute({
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
})

describe('К11.4 a lead route change is scoped to one Mission', () => {
  it('starts a new Mission lead from the config route and restores the deployment default', async () => {
    const harness = await open()
    const first = await createLeadMission(harness)
    const defaults = harness.ctx.agentDefaultModel
    let deployed = defaults.currentSelection()
    const save = vi.spyOn(defaults, 'saveSelection').mockImplementation(async (next) => {
      deployed = { ...next }
    })
    vi.spyOn(defaults, 'currentSelection').mockImplementation(() => ({ ...deployed }))
    const before = defaults.currentSelection()

    await harness.service.remoteSetLeadRoute({ id: first.id, ...CHANGED_ROUTE })

    expect(defaults.currentSelection()).toEqual(before)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith(before)

    const second = await createLeadMission(harness)

    expect((await harness.service.remoteDetail(first.id)).leadRoute).toEqual(CHANGED_ROUTE)
    expect((await harness.service.remoteDetail(second.id)).leadRoute).toEqual(CONFIG_ROUTE)
    expect(harness.config.roles.lead).toEqual(CONFIG_ROUTE)
    expect(await selections(harness, second.lead)).toEqual([CONFIG_ROUTE])
  })
})
