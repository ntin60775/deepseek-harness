/**
 * Acceptance K8.1 and K8.2 of the Mission mode slice: a restarted Host starts
 * no executor and keeps the recorded stall, and deleting a Mission archives its
 * executor Sessions, releases their checkouts, keeps the branches, and drops
 * the record.
 *
 * Fixtures are the production Session controller, the production worktree
 * runtime over a real Git repository, and the production sandbox policy.
 */
import { stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionDetail, MissionId } from '../src/types.ts'
import type { MissionRecord } from '../src/spec.ts'
import { missionHarness, git, type MissionHarness, type MissionHarnessOptions } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/**
 * Boot a harness whose cleanup survives a failing test.
 * @param options - harness overrides, such as a different registry or executor limits.
 * @returns the booted harness.
 */
async function open(options?: MissionHarnessOptions): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

/** One executing Mission with both role Sessions, a slice, and started executors. */
interface Executing {
  readonly id: MissionId
  readonly lead: SessionId
  readonly detail: MissionDetail
}

/**
 * Write a Mission through design, the plan gate, handover, slicing, ticket
 * acceptance, and the executor start.
 * @param harness - booted harness.
 * @returns the Mission identity, its lead Session, and the execution detail.
 */
async function executing(harness: MissionHarness): Promise<Executing> {
  const summary = await harness.service.remoteCreate({
    title: 'Lifecycle mission',
    task: 'Ship both applications and let the Mission be deleted.',
  })
  const created = harness.readRecord(summary.id)
  const architect = created.sessions.architect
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
  await harness.service.slice(leadSession, [
    { id: '01-alpha', title: 'alpha slice', application: 'alpha', demoPath: 'probe 01-alpha' },
    { id: '02-beta', title: 'beta slice', application: 'beta', demoPath: 'probe 02-beta', blockers: ['01-alpha'] },
  ])
  for (const ticket of ['01-alpha', '02-beta']) {
    await harness.service.remoteAcceptTicket({ id: summary.id, ticket })
  }
  const detail = await harness.service.execute(leadSession)
  return { id: summary.id, lead: leadSession, detail }
}

/**
 * Whether a path is gone.
 * @param path - directory to inspect.
 * @returns `true` when the path names nothing.
 */
async function missing(path: string): Promise<boolean> {
  return stat(path).then(() => false, () => true)
}

/** Record of one Mission whose executors are expected to exist. */
function executorRows(record: MissionRecord) {
  const executors = record.executors ?? []
  if (executors.length === 0) throw new Error('expected the Mission to record executor rows')
  return executors
}

describe('К8.1 Host restart', () => {
  it('starts no executor and keeps the stall after the Host restarts', async () => {
    const first = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: base.roles,
        executor: { sandboxMode: 'danger-full-access', maxSteps: 1 },
        validationPool: base.validationPool,
      }),
    })
    const mission = await executing(first)
    const [alpha] = mission.detail.executors
    if (alpha === undefined) throw new Error('expected an executor')
    const session = first.ctx.sessions.get(alpha.session)
    if (session === undefined) throw new Error('expected the executor Session to be live')
    session.append('step/end', { turn: 1, step: 1 })
    await expect.poll(() => first.readRecord(mission.id).executors?.[0]?.status).toBe('stalled')
    const stored = first.readRecord(mission.id)
    await first.ctx.fiber.dispose()

    const second = await missionHarness({ backend: first.backend, repository: first.repository })
    active.push(second)
    const detail = await second.service.remoteDetail(mission.id)

    // The recorded stall is what the page shows: a restarted Host neither
    // resumes the executor nor clears the mark.
    expect(detail.executors.map(executor => executor.status)).toEqual(['stalled', 'running'])
    expect(second.readRecord(mission.id)).toEqual(stored)
    expect(second.liveSessions()).toEqual([])
    expect(second.archivedSessions()).toEqual([])
  }, 60_000)
})

describe('К8.2 Mission deletion', () => {
  it('archives the executors, releases their checkouts, keeps the branches, and drops the record', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const record = harness.readRecord(mission.id)
    const executors = executorRows(record)
    if (record.branch === undefined) throw new Error('expected the Mission branch to be recorded')

    await harness.service.remoteDelete(mission.id)

    await expect(harness.service.remoteList()).resolves.toEqual([])
    await expect(harness.service.remoteDetail(mission.id)).rejects.toMatchObject({ code: 'mission/not-found' })
    for (const executor of executors) expect(await missing(executor.worktree)).toBe(true)
    for (const branch of [...executors.map(executor => executor.branch), record.branch]) {
      expect(await git(harness.repository, 'branch', '--list', branch)).not.toBe('')
    }
    // Only the executors are archived: the architect and the lead stay in the
    // ordinary Session list, and the archived Sessions keep their logs.
    expect(harness.archivedSessions()).toEqual(executors.map(executor => executor.session))
    const architect = record.sessions.architect
    if (architect === undefined) throw new Error('expected the architect Session to be recorded')
    expect(harness.ctx.sessions.get(brandString<SessionId>(architect))).toBeDefined()
    expect(harness.ctx.sessions.get(mission.lead)).toBeDefined()
    for (const executor of executors) {
      expect(harness.ctx.sessions.get(brandString<SessionId>(executor.session))).toBeDefined()
    }
  }, 60_000)

  it('keeps a checkout that holds uncommitted work and still drops the record', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const [alpha] = executorRows(harness.readRecord(mission.id))
    if (alpha === undefined) throw new Error('expected an executor')
    await writeFile(join(alpha.worktree, 'untracked.txt'), 'local work\n')

    await harness.service.remoteDelete(mission.id)

    expect(await missing(alpha.worktree)).toBe(false)
    await expect(harness.service.remoteList()).resolves.toEqual([])
  }, 60_000)

  it('drops a Mission that never started an executor without archiving anything', async () => {
    const harness = await open()
    const created = await harness.service.remoteCreate({ title: 'Design only', task: 'Never execute this Mission.' })

    await harness.service.remoteDelete(created.id)

    await expect(harness.service.remoteList()).resolves.toEqual([])
    expect(harness.archivedSessions()).toEqual([])
  }, 60_000)

  it('refuses an identity no Mission carries', async () => {
    const harness = await open()

    await expect(harness.service.remoteDelete('mission-missing' as MissionId))
      .rejects.toMatchObject({ code: 'mission/not-found' })
  }, 60_000)
})
