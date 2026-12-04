/**
 * Invariant guard for the Mission domain generation: stored version-1 and
 * version-2 records still open and list under the version-3 domain, and a
 * record written by the current generation survives a reopen on the same medium.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionId, MissionPreflight } from '../src/types.ts'
import { missionDomain, type MissionRecord } from '../src/spec.ts'
import {
  MemoryMediaPool, type MemoryMedium,
} from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(pool: MemoryMediaPool): Promise<MissionHarness> {
  const harness = await missionHarness({ pool })
  active.push(harness)
  return harness
}

/**
 * A medium holding one stored Mission record at the given domain version.
 * @param version - stored domain generation.
 * @param extras - fields the generation carried, such as a preflight verdict.
 * @returns the medium the next Mission service opens.
 */
function storedMedium(version: number, extras: Partial<MissionRecord> = {}): MemoryMediaPool {
  const record: MissionRecord = {
    title: 'Legacy mission',
    task: 'Design the legacy application',
    phase: 'design',
    applications: [{ name: 'alpha', path: '/legacy/alpha' }],
    tickets: [],
    sessions: {},
    applicationBranches: {},
    marks: {},
    createdAt: 1_000,
    updatedAt: 1_000,
    ...extras,
  }
  const medium: MemoryMedium = {
    tables: new Map([['missions', new Map([[`mission-v${version}`, record]])]]),
    global: null,
  }
  const pool = new MemoryMediaPool()
  pool.media.set('mission', medium)
  pool.versions.set('mission', version)
  return pool
}

describe('Mission domain version 3 compatibility', () => {
  it('opens and lists a stored version-1 record under the version-3 domain', async () => {
    expect(missionDomain.version).toBe(3)
    expect(missionDomain.compatibleVersions).toEqual([1, 2])
    const harness = await open(storedMedium(1))

    await expect(harness.service.remoteList()).resolves.toEqual([{
      id: 'mission-v1',
      title: 'Legacy mission',
      phase: 'design',
      applications: ['alpha'],
      updatedAt: 1_000,
    }])

    const detail = await harness.service.remoteDetail(brandString<MissionId>('mission-v1'))
    expect(detail).toMatchObject({
      id: 'mission-v1',
      title: 'Legacy mission',
      task: 'Design the legacy application',
      phase: 'design',
      applications: [{ name: 'alpha', path: '/legacy/alpha' }],
      architectRoute: null,
      updatedAt: 1_000,
    })
    expect(detail.preflight).toBeUndefined()
    expect(detail.architectSession).toBeUndefined()
  })

  it('opens a stored version-2 record that carries a preflight verdict', async () => {
    const verdict: MissionPreflight = {
      verdict: 'not_applicable',
      reason: 'no registered application is affected',
    }
    const harness = await open(storedMedium(2, { preflight: verdict }))

    const detail = await harness.service.remoteDetail(brandString<MissionId>('mission-v2'))

    expect(detail.preflight).toEqual(verdict)
    expect(detail.passes).toEqual([])
    expect(detail.reviews).toEqual([])
    expect(detail.mergeSteps).toEqual([])
    expect(detail.marks).toEqual({})
  })

  it('round-trips a current record through a reopen on the same medium', async () => {
    const pool = new MemoryMediaPool()
    const first = await open(pool)
    const summary = await first.service.remoteCreate({
      title: 'Durable verdict',
      task: 'Survive a verdict round-trip',
    })
    const architect = first.readRecord(summary.id).sessions.architect
    if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
    const verdict: MissionPreflight = {
      verdict: 'applicable',
      applications: [{
        application: 'beta',
        entryPoints: ['src/main.ts'],
        result: 'beta ships the change',
      }],
    }
    await first.service.recordPreflight(brandString<SessionId>(architect), verdict)
    expect(pool.versions.get('mission')).toBe(3)
    await first.ctx.fiber.dispose()

    const second = await missionHarness({ pool })
    active.push(second)
    const stored = second.readRecord(summary.id)
    expect(stored.preflight).toEqual({
      verdict: 'applicable',
      applications: [{
        application: 'beta',
        entryPoints: ['src/main.ts'],
        result: 'beta ships the change',
      }],
    })
    expect(stored.phase).toBe('design')
    expect(stored.sessions.architect).toBe(architect)
    // The record carries the route written at creation; a cold Session does not change the card.
    const detail = await second.service.remoteDetail(summary.id)
    expect(detail.preflight).toEqual(verdict)
    expect(detail.architectSession).toBe(architect)
    expect(detail.architectRoute).toEqual({
      provider: 'test-provider',
      model: 'architect',
      reasoningEffort: 'high',
    })
  })
})
