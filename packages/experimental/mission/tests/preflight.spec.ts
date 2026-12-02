/**
 * Acceptance K2.2/K2.3: the architect's preflight verdict is validated against
 * the Mission registry and stored once; it never moves the Mission by itself.
 * The operator's single plan gate confirms an applicable verdict into `gates`
 * and closes a not-applicable Mission with its stored reason.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import {
  MissionPreflightError, type MissionId, type MissionPreflight,
} from '../src/index.ts'
import type { MissionRecord } from '../src/index.ts'
import { missionHarness, type MissionHarness } from './harness.ts'
import { MemoryMediaPool, type MemoryMedium } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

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

/** A medium holding one version-1 record already past the design phase. */
function gatePhaseMedium(): MemoryMediaPool {
  const record: Omit<MissionRecord, 'preflight'> = {
    title: 'Already gated',
    task: 'Design the gated application',
    phase: 'gates',
    applications: [{ name: 'alpha', path: '/legacy/alpha' }],
    tickets: [],
    sessions: { architect: brandString<SessionId>('mission-architect'), executors: [] },
    applicationBranches: {},
    marks: {},
    createdAt: 1_000,
    updatedAt: 1_000,
  }
  const medium: MemoryMedium = { tables: new Map([['missions', new Map([['mission-gated', record]])]]), global: null }
  const pool = new MemoryMediaPool()
  pool.media.set('mission', medium)
  pool.versions.set('mission', 1)
  return pool
}

/** Create one Mission and return its identity and architect Session. */
async function createMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; architect: SessionId }> {
  const summary = await harness.service.remoteCreate({ title: 'Preflight mission', task: 'Add a preflight verdict.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
  return { id: summary.id, architect: brandString<SessionId>(architect) }
}

/** Run one verdict and return its rejection. */
async function rejectionOf(
  harness: MissionHarness,
  architect: SessionId,
  preflight: MissionPreflight,
): Promise<MissionPreflightError> {
  try {
    await harness.service.recordPreflight(architect, preflight)
  } catch (error) {
    if (error instanceof MissionPreflightError) return error
    throw error
  }
  throw new Error('expected recordPreflight to reject the verdict')
}

/** One applicable verdict naming the alpha application explicitly. */
const APPLICABLE: MissionPreflight = {
  verdict: 'applicable',
  applications: [{
    application: 'alpha',
    entryPoints: ['src/index.ts', 'src/preflight.ts'],
    result: 'the alpha host service records the verdict before design',
  }],
}

describe('Mission preflight applicable verdict', () => {
  it('stores the verdict and keeps the Mission in the design phase', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)

    const summary = await harness.service.recordPreflight(architect, APPLICABLE)

    expect(summary).toMatchObject({ id, phase: 'design' })
    const record = harness.readRecord(id)
    expect(record.phase).toBe('design')
    expect(record.preflight).toEqual({
      verdict: 'applicable',
      applications: [{
        application: 'alpha',
        entryPoints: ['src/index.ts', 'src/preflight.ts'],
        result: 'the alpha host service records the verdict before design',
      }],
    })
    expect(record.sessions).toEqual({ architect, executors: [] })
    expect(record.tickets).toEqual([])
  })

  it('trims the application, entry points, and result before storing', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)

    await harness.service.recordPreflight(architect, {
      verdict: 'applicable',
      applications: [{
        application: '  alpha ',
        entryPoints: [' ', ' src/index.ts '],
        result: ' alpha builds ',
      }],
    })

    expect(harness.readRecord(id).preflight).toEqual({
      verdict: 'applicable',
      applications: [{
        application: 'alpha',
        entryPoints: ['src/index.ts'],
        result: 'alpha builds',
      }],
    })
  })
})

describe('Mission preflight not-applicable verdict', () => {
  it('stores the reason in design and closes only at the operator gate', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)

    const summary = await harness.service.recordPreflight(architect, {
      verdict: 'not_applicable',
      reason: '  the task is not software development  ',
    })

    expect(summary).toMatchObject({ id, phase: 'design' })
    const recorded = harness.readRecord(id)
    expect(recorded.phase).toBe('design')
    expect(recorded.preflight).toEqual({
      verdict: 'not_applicable',
      reason: 'the task is not software development',
    })
    expect(recorded.sessions.executors).toEqual([])
    expect(recorded.tickets).toEqual([])

    const detail = await harness.service.remoteConfirmDesign(id)

    expect(detail.phase).toBe('closed')
    expect(detail.preflight).toEqual({
      verdict: 'not_applicable',
      reason: 'the task is not software development',
    })
    const closed = harness.readRecord(id)
    expect(closed.phase).toBe('closed')
    expect(closed.sessions.executors).toEqual([])
    expect(closed.tickets).toEqual([])
    expect(closed.sessions).toEqual({ architect, executors: [] })
  })
})

describe('Mission preflight refusal', () => {
  it('rejects a Session that does not exist on any Mission', async () => {
    const harness = await open()
    const { id } = await createMission(harness)

    const rejection = await rejectionOf(
      harness,
      brandString<SessionId>('session-not-on-any-mission'),
      APPLICABLE,
    )

    expect(rejection.code).toBe('MISSION_PREFLIGHT_FOREIGN_SESSION')
    expect(harness.readRecord(id).preflight).toBeUndefined()
  })

  it('rejects a second verdict once the applicable verdict is recorded', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    await harness.service.recordPreflight(architect, APPLICABLE)

    const rejection = await rejectionOf(harness, architect, {
      verdict: 'not_applicable',
      reason: 'a late change of mind',
    })

    expect(rejection.code).toBe('MISSION_PREFLIGHT_CLOSED')
    expect(harness.readRecord(id).preflight).toEqual(APPLICABLE)
  })

  it('rejects a second verdict after a not-applicable verdict while still in design', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    await harness.service.recordPreflight(architect, {
      verdict: 'not_applicable',
      reason: 'nothing to design',
    })

    const rejection = await rejectionOf(harness, architect, APPLICABLE)

    expect(rejection.code).toBe('MISSION_PREFLIGHT_CLOSED')
    expect(harness.readRecord(id).preflight).toEqual({
      verdict: 'not_applicable',
      reason: 'nothing to design',
    })
  })

  it('rejects a verdict for a stored record that already left the design phase', async () => {
    const harness = await missionHarness({ pool: gatePhaseMedium() })
    active.push(harness)

    const rejection = await rejectionOf(harness, brandString<SessionId>('mission-architect'), APPLICABLE)

    expect(rejection.code).toBe('MISSION_PREFLIGHT_CLOSED')
    expect(rejection.message).toContain('phase "gates"')
  })

  it('rejects a verdict after the Mission left the design phase', async () => {
    const harness = await open()
    const { id, architect } = await createMission(harness)
    await harness.service.recordPreflight(architect, APPLICABLE)
    await harness.service.remoteConfirmDesign(id)

    const rejection = await rejectionOf(harness, architect, APPLICABLE)

    expect(rejection.code).toBe('MISSION_PREFLIGHT_CLOSED')
    expect(harness.readRecord(id).phase).toBe('gates')
  })
})

interface InvalidCase {
  readonly name: string
  readonly preflight: MissionPreflight
}

const INVALID_CASES: readonly InvalidCase[] = [
  {
    name: 'an applicable verdict with no applications',
    preflight: { verdict: 'applicable', applications: [] },
  },
  {
    name: 'an application outside the registry',
    preflight: {
      verdict: 'applicable',
      applications: [{ application: 'gamma', entryPoints: ['src/index.ts'], result: 'gamma builds' }],
    },
  },
  {
    name: 'an application claimed twice',
    preflight: {
      verdict: 'applicable',
      applications: [
        { application: 'alpha', entryPoints: ['src/index.ts'], result: 'alpha builds' },
        { application: 'alpha', entryPoints: ['src/preflight.ts'], result: 'alpha records verdicts' },
      ],
    },
  },
  {
    name: 'an application with no entry point',
    preflight: {
      verdict: 'applicable',
      applications: [{ application: 'alpha', entryPoints: [], result: 'alpha builds' }],
    },
  },
  {
    name: 'an application with only blank entry points',
    preflight: {
      verdict: 'applicable',
      applications: [{ application: 'alpha', entryPoints: ['  '], result: 'alpha builds' }],
    },
  },
  {
    name: 'an application with a blank result',
    preflight: {
      verdict: 'applicable',
      applications: [{ application: 'alpha', entryPoints: ['src/index.ts'], result: '   ' }],
    },
  },
  {
    name: 'a not-applicable verdict with a blank reason',
    preflight: { verdict: 'not_applicable', reason: '   ' },
  },
]

describe('Mission preflight validation', () => {
  for (const invalid of INVALID_CASES) {
    it(`rejects ${invalid.name} with MISSION_PREFLIGHT_INVALID`, async () => {
      const harness = await open()
      const { id, architect } = await createMission(harness)

      const rejection = await rejectionOf(harness, architect, invalid.preflight)

      expect(rejection).toBeInstanceOf(MissionPreflightError)
      expect(rejection.code).toBe('MISSION_PREFLIGHT_INVALID')
      const record = harness.readRecord(id)
      expect(record.phase).toBe('design')
      expect(record.preflight).toBeUndefined()
    })
  }
})
