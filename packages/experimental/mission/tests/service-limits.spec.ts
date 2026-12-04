/**
 * Acceptance K6.3 and K14 at the service edge: the configured duration limit
 * stalls an executor that outlived it, a Session that owns no executor records
 * no pass, and the merge guard refuses a Mission that is already merging, holds
 * no branch, or already merged a step. The clocks are fake so the wall-clock
 * limit fires deterministically; everything else is the production stack.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionId } from '../src/types.ts'
import type { MissionRecord } from '../src/spec.ts'
import { READY_FOREIGN_SESSION } from '../src/ready.ts'
import { missionRecordSchema } from '../src/spec.ts'
import { missionHarness, type MissionHarness } from './harness.ts'
import { acceptBothPasses, commitOn, executingMission } from './lifecycle-fixture.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
  vi.useRealTimers()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(options: Parameters<typeof missionHarness>[0] = {}): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

/**
 * Rewrite one stored record through the durable table.
 * @param harness - booted harness.
 * @param id - Mission whose record is rewritten.
 * @param change - current record to the record the reader should see.
 * @returns the stored record after the write.
 */
async function rewrite(
  harness: MissionHarness,
  id: MissionId,
  change: (record: MissionRecord) => MissionRecord,
): Promise<MissionRecord> {
  const domain = harness.ctx.storageDomain.get('mission')
  if (domain === undefined) throw new Error('expected the mission domain to be open')
  const updated = await domain.table('missions').update(id, current => change(missionRecordSchema.parse(current)))
  return missionRecordSchema.parse(updated)
}

describe('executor duration limit', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  }, 120_000)

  it('stalls an executor that outlived the configured minutes', async () => {
    const harness = await open({ configure: base => ({
      repository: base.repository,
      applications: base.applications,
      roles: base.roles,
      executor: { sandboxMode: 'danger-full-access', maxMinutes: 1 },
      validationPool: base.validationPool,
    }) })
    const mission = await executingMission(harness)

    await vi.advanceTimersByTimeAsync(61_000)

    await expect.poll(() => harness.readRecord(mission.id).executors?.[0]?.status, { timeout: 10_000 })
      .toBe('stalled')
    expect(harness.readRecord(mission.id).phase).toBe('execution')
  }, 120_000)
})

describe('executor lifetime', () => {
  it('releases an armed duration timer when the service goes away', async () => {
    const harness = await missionHarness({ configure: base => ({
      repository: base.repository,
      applications: base.applications,
      roles: base.roles,
      executor: { sandboxMode: 'danger-full-access', maxMinutes: 30 },
      validationPool: base.validationPool,
    }) })
    await executingMission(harness)

    await harness.dispose()
  }, 120_000)
})

describe('pass ownership', () => {
  it('refuses a pass from a Session that owns no executor', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    const architect = harness.readRecord(mission.id).sessions.architect
    if (architect === undefined) throw new Error('expected the architect Session to be recorded')

    await expect(harness.service.recordReady(brandString<SessionId>(architect), ['alpha suite — ok']))
      .rejects.toMatchObject({ code: READY_FOREIGN_SESSION })
  }, 120_000)
})

describe('review during the merge phase', () => {
  it('returns a pass back to execution when the operator rejects it during the merge', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBothPasses(harness, mission)
    expect(harness.readRecord(mission.id).phase).toBe('merge')

    const returned = await harness.service.remoteReviewPass({
      id: mission.id, application: 'beta', decision: 'returned', remark: 'cover the return path',
    })

    expect(returned.phase).toBe('execution')
  }, 120_000)
})

describe('merge guards', () => {
  it('refuses a Mission that records no Mission branch', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBothPasses(harness, mission)
    await rewrite(harness, mission.id, current => ({ ...current, branch: undefined }))

    await expect(harness.service.merge(mission.lead)).rejects.toMatchObject({
      name: 'MissionMergeError',
      code: 'MISSION_MERGE_NOT_READY',
    })
  }, 120_000)

  it('skips a step the record already merged', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBothPasses(harness, mission)
    await rewrite(harness, mission.id, current => ({
      ...current,
      mergeSteps: (current.mergeSteps ?? []).map((step, index) => index === 0 ? { ...step, state: 'merged' } : step),
    }))

    const merged = await harness.service.merge(mission.lead)

    expect(merged.mergeSteps.map(step => step.state)).toEqual(['merged', 'merged'])
  }, 120_000)

  it('refuses a second merge while the first one still runs', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBothPasses(harness, mission)

    // The first call claims the merge before its first Git command, so a second
    // call issued while it runs is refused rather than merging the same steps.
    const merging = harness.service.merge(mission.lead)
    // One microtask turn lets the first call claim the merge before its first
    // Git command; the second call then runs against the claimed record.
    await Promise.resolve()
    await Promise.resolve()
    const refusal = await harness.service.merge(mission.lead).then(() => undefined, (error: unknown) => error)

    expect(refusal).toMatchObject({ name: 'MissionMergeError', code: 'MISSION_MERGE_BUSY' })
    expect((await merging).phase).toBe('closed')
  }, 120_000)
})
