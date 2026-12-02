/**
 * Operator plan gate: only an applicable verdict on a design-phase Mission
 * reaches `gates`, a not-applicable verdict closes the Mission with its
 * reason, and the detail card carries everything the operator decides with;
 * unknown identities stay not-found.
 */
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionId, MissionPreflight } from '../src/index.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(): Promise<MissionHarness> {
  const harness = await missionHarness()
  active.push(harness)
  return harness
}

/** Create one Mission and return its identity and architect Session. */
async function createMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; architect: SessionId }> {
  const summary = await harness.service.remoteCreate({ title: 'Gate mission', task: 'Add a design gate.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
  return { id: summary.id, architect: brandString<SessionId>(architect) }
}

/** One applicable verdict naming the alpha application. */
const APPLICABLE: MissionPreflight = {
  verdict: 'applicable',
  applications: [{
    application: 'alpha',
    entryPoints: ['src/gate.ts'],
    result: 'the design gate moves the Mission to gates',
  }],
}

describe('Mission design gate confirmation', () => {
  it('moves an applicable design to gates and reports the complete detail card', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    await harness.service.recordPreflight(architect, APPLICABLE)

    const detail = await harness.service.remoteConfirmDesign(id)

    expect(detail).toMatchObject({
      id,
      title: 'Gate mission',
      task: 'Add a design gate.',
      phase: 'gates',
      applications: [
        { name: 'alpha', path: resolve(harness.repository, 'alpha') },
        { name: 'beta', path: resolve(harness.repository, 'beta'), preset: 'ship' },
      ],
      preflight: APPLICABLE,
      architectSession: architect,
    })
    expect(detail.updatedAt).toBeGreaterThan(0)
    expect(harness.readRecord(id).phase).toBe('gates')
  })

  it('refuses confirmation before any verdict with reason no-verdict', async () => {
    const harness = await open()
    const { id } = await createMission(harness)

    await expect(harness.service.remoteConfirmDesign(id)).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/gate-invalid',
      details: { reason: 'no-verdict' },
    })
    expect(harness.readRecord(id).phase).toBe('design')
  })

  it('closes a not-applicable Mission at the operator gate with its reason preserved', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    await harness.service.recordPreflight(architect, {
      verdict: 'not_applicable',
      reason: 'nothing to design',
    })
    expect(harness.readRecord(id).phase).toBe('design')

    const detail = await harness.service.remoteConfirmDesign(id)

    expect(detail.phase).toBe('closed')
    expect(detail.preflight).toEqual({ verdict: 'not_applicable', reason: 'nothing to design' })
    const record = harness.readRecord(id)
    expect(record.phase).toBe('closed')
    expect(record.sessions.executors).toEqual([])
    expect(record.tickets).toEqual([])
  })

  it('refuses a second confirmation with reason wrong-phase', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    await harness.service.recordPreflight(architect, APPLICABLE)
    await harness.service.remoteConfirmDesign(id)

    await expect(harness.service.remoteConfirmDesign(id)).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/gate-invalid',
      details: { reason: 'wrong-phase' },
    })
    expect(harness.readRecord(id).phase).toBe('gates')
  })
})

describe('Mission detail', () => {
  it('reports the task, registry, verdict, and architect Session', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)

    const before = await harness.service.remoteDetail(id)
    expect(before).toMatchObject({
      id,
      title: 'Gate mission',
      task: 'Add a design gate.',
      phase: 'design',
      applications: [
        { name: 'alpha', path: resolve(harness.repository, 'alpha') },
        { name: 'beta', path: resolve(harness.repository, 'beta'), preset: 'ship' },
      ],
      architectSession: architect,
    })
    expect(before.updatedAt).toBeGreaterThan(0)
    expect(before.preflight).toBeUndefined()

    await harness.service.recordPreflight(architect, APPLICABLE)
    const after = await harness.service.remoteDetail(id)
    expect(after.preflight).toEqual(APPLICABLE)
    expect(after.task).toBe('Add a design gate.')
    expect(after.architectSession).toBe(architect)
  })

  it('rejects an unknown identity with mission/not-found for both reads', async () => {
    const harness = await open()
    const missing = brandString<MissionId>('mission-unknown')

    await expect(harness.service.remoteDetail(missing)).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/not-found',
      details: { missionId: missing },
    })
    await expect(harness.service.remoteConfirmDesign(missing)).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/not-found',
      details: { missionId: missing },
    })
  })
})
