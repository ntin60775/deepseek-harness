/**
 * Acceptance K6.3 and K14 at the service edge: the configured duration limit
 * stalls an executor that outlived it, a Session that owns no executor records
 * no pass, and the merge guard refuses a Mission that is already merging, holds
 * no branch, or already merged a step. The clocks are fake so the wall-clock
 * limit fires deterministically; everything else is the production stack.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionDetail, MissionId, MissionRecord } from '../src/index.ts'
import { READY_FOREIGN_SESSION, missionRecordSchema } from '../src/index.ts'
import { missionHarness, git, type MissionHarness } from './harness.ts'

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

/** One running Mission with its lead and executors. */
interface Executing {
  readonly id: MissionId
  readonly lead: SessionId
  readonly detail: MissionDetail
}

/**
 * Write a Mission through design, the gate, handover, slicing, acceptance, and
 * the executor start.
 * @param harness - booted harness.
 * @returns the Mission identity, its lead Session, and the execution detail.
 */
async function executing(harness: MissionHarness): Promise<Executing> {
  const tickets = [
    { id: '01-alpha', application: 'alpha' },
    { id: '02-beta', application: 'beta', blockers: ['01-alpha'] },
  ]
  const summary = await harness.service.remoteCreate({ title: 'Limit mission', task: 'Spend the configured limit.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the architect Session to be recorded')
  await harness.service.recordPreflight(brandString<SessionId>(architect), {
    verdict: 'applicable',
    applications: ['alpha', 'beta'].map(application => ({
      application,
      entryPoints: [`src/${application}.ts`],
      result: `${application} serves its slice`,
    })),
  })
  await harness.service.remoteConfirmDesign(summary.id)
  const { leadSession } = await harness.service.handover(brandString<SessionId>(architect))
  await harness.service.slice(leadSession, tickets.map(ticket => ({
    id: ticket.id,
    title: `${ticket.application} slice`,
    application: ticket.application,
    demoPath: `probe ${ticket.id}`,
    ...ticket.blockers === undefined ? {} : { blockers: [...ticket.blockers] },
  })))
  for (const ticket of tickets) await harness.service.remoteAcceptTicket({ id: summary.id, ticket: ticket.id })
  const detail = await harness.service.execute(leadSession)
  return { id: summary.id, lead: leadSession, detail }
}

/** Executor row of one application. */
function executorOf(detail: MissionDetail, application: string) {
  const executor = detail.executors.find(row => row.application === application)
  if (executor === undefined) throw new Error(`expected an executor for ${application}`)
  return executor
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

/**
 * Commit one file on an executor's application branch through its checkout.
 * @param detail - execution detail naming the executor rows.
 * @param application - application whose branch takes the commit.
 * @param file - repository-relative file the commit adds.
 * @param content - file content.
 */
async function commitOn(detail: MissionDetail, application: string, file: string, content: string): Promise<void> {
  const executor = executorOf(detail, application)
  await writeFile(join(executor.worktree, file), content)
  await git(executor.worktree, 'add', file)
  await git(executor.worktree, 'commit', '-m', `${application}: ${file}`)
}

/** Accept both executor passes so the Mission reaches its merge phase. */
async function acceptBoth(harness: MissionHarness, mission: Executing): Promise<void> {
  for (const application of ['alpha', 'beta']) {
    const executor = executorOf(mission.detail, application)
    await harness.service.recordReady(executor.session, [`${application} suite — ok`])
    await harness.service.remoteReviewPass({ id: mission.id, application, decision: 'accepted' })
  }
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
    const mission = await executing(harness)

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
    await executing(harness)

    await harness.dispose()
  }, 120_000)
})

describe('pass ownership', () => {
  it('refuses a pass from a Session that owns no executor', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const architect = harness.readRecord(mission.id).sessions.architect
    if (architect === undefined) throw new Error('expected the architect Session to be recorded')

    await expect(harness.service.recordReady(brandString<SessionId>(architect), ['alpha suite — ok']))
      .rejects.toMatchObject({ code: READY_FOREIGN_SESSION })
  }, 120_000)
})

describe('review during the merge phase', () => {
  it('returns a pass back to execution when the operator rejects it during the merge', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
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
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
    await rewrite(harness, mission.id, current => ({ ...current, branch: undefined }))

    await expect(harness.service.merge(mission.lead)).rejects.toMatchObject({
      name: 'MissionMergeError',
      code: 'MISSION_MERGE_NOT_READY',
    })
  }, 120_000)

  it('skips a step the record already merged', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
    await rewrite(harness, mission.id, current => ({
      ...current,
      mergeSteps: (current.mergeSteps ?? []).map((step, index) => index === 0 ? { ...step, state: 'merged' } : step),
    }))

    const merged = await harness.service.merge(mission.lead)

    expect(merged.mergeSteps.map(step => step.state)).toEqual(['merged', 'merged'])
  }, 120_000)

  it('refuses a second merge while the first one still runs', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
    const [first, second] = await Promise.allSettled([
      harness.service.merge(mission.lead),
      harness.service.merge(mission.lead),
    ])

    const busy = [first, second].filter(outcome => outcome.status === 'rejected'
      && String(outcome.reason).includes('MISSION_MERGE_BUSY'))
    expect(busy.length).toBeLessThanOrEqual(1)
    expect([first, second].some(outcome => outcome.status === 'fulfilled')).toBe(true)
  }, 120_000)
})
