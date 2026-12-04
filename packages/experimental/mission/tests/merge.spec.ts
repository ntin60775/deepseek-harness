/**
 * Acceptance K7.1 and K7.2 of the Mission mode slice: an executor signals its
 * pass with the tests it ran, the operator accepts or returns every pass, the
 * merge starts only after that acceptance, runs in edge order over the Mission
 * branch, and a conflict records a return mark and moves the Mission back to
 * design.
 *
 * Fixtures are the production Session controller, the production worktree
 * runtime over a real Git repository, and the production sandbox policy.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionDetail, MissionId } from '../src/types.ts'
import type { MissionRecord } from '../src/spec.ts'
import {
  MERGE_CLOSED, MERGE_FOREIGN_SESSION, MERGE_ORDER_CYCLE, MERGE_WRONG_PHASE, MissionMergeError, mergeOrder,
} from '../src/merge.ts'
import {
  READY_EMPTY, READY_FOREIGN_SESSION, READY_INVALID, READY_STALLED, READY_WRONG_PHASE,
} from '../src/ready.ts'
import { missionHarness, git, type MissionHarness, type MissionHarnessOptions } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/**
 * Boot a harness whose cleanup survives a failing test.
 * @param options - harness overrides, such as a different registry.
 * @returns the booted harness.
 */
async function open(options?: MissionHarnessOptions): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

/** One running Mission with both role Sessions, a recorded slice, and started executors. */
interface Executing {
  readonly id: MissionId
  readonly lead: SessionId
  readonly detail: MissionDetail
}

/**
 * Write a Mission through design, the plan gate, handover, slicing, ticket
 * acceptance, and the executor start.
 * @param harness - booted harness.
 * @param tickets - slice to record; defaults to alpha followed by beta.
 * @returns the Mission identity, its lead Session, and the execution detail.
 */
async function executing(
  harness: MissionHarness,
  tickets: readonly { id: string; application: string; blockers?: readonly string[] }[] = [
    { id: '01-alpha', application: 'alpha' },
    { id: '02-beta', application: 'beta', blockers: ['01-alpha'] },
  ],
): Promise<Executing> {
  const applications = [...new Set(tickets.map(ticket => ticket.application))]
  const summary = await harness.service.remoteCreate({
    title: 'Merge mission',
    task: 'Ship both applications and merge them by edge.',
  })
  const created = harness.readRecord(summary.id)
  const architect = created.sessions.architect
  if (architect === undefined) throw new Error('expected the architect Session to be recorded')
  await harness.service.recordPreflight(brandString<SessionId>(architect), {
    verdict: 'applicable',
    applications: applications.map(application => ({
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

/**
 * Commit one file on an executor's application branch through its checkout.
 * @param harness - booted harness.
 * @param detail - execution detail naming the executor rows.
 * @param application - application whose branch takes the commit.
 * @param file - repository-relative file the commit adds.
 * @param content - file content.
 */
async function commitOn(
  detail: MissionDetail,
  application: string,
  file: string,
  content: string,
): Promise<void> {
  const executor = detail.executors.find(row => row.application === application)
  if (executor === undefined) throw new Error(`expected an executor for ${application}`)
  await writeFile(join(executor.worktree, file), content)
  await git(executor.worktree, 'add', file)
  await git(executor.worktree, 'commit', '-m', `${application}: ${file}`)
}

/** Executor row of one application. */
function executorOf(detail: MissionDetail, application: string) {
  const executor = detail.executors.find(row => row.application === application)
  if (executor === undefined) throw new Error(`expected an executor for ${application}`)
  return executor
}

/**
 * Read the user messages a Session received.
 * @param harness - booted harness.
 * @param session - Session whose events are read.
 * @returns the text of every user message, in order.
 */
async function userTexts(harness: MissionHarness, session: SessionId): Promise<string[]> {
  const events = await harness.sessionEvents(session)
  return events
    .filter(event => event.type === 'user/message')
    .map(event => JSON.stringify(event.data))
}

describe('К7.1 executor pass and operator acceptance', () => {
  it('records the pass with tickets, tests, and diff, and refuses the merge before acceptance', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha shipped\n')

    const result = await harness.service.recordReady(alpha.session, ['pnpm exec vitest run tests/alpha.spec.ts — 12 passed'])

    expect(result).toMatchObject({ id: mission.id, application: 'alpha', phase: 'execution', tickets: ['01-alpha'] })
    const recorded = harness.readRecord(mission.id)
    expect(recorded.executors?.map(row => row.status)).toEqual(['ready', 'running'])
    expect(recorded.tickets.map(ticket => ticket.status)).toEqual(['ready', 'pending'])
    const [pass] = recorded.passes ?? []
    expect(pass).toMatchObject({
      application: 'alpha',
      tickets: ['01-alpha'],
      tests: ['pnpm exec vitest run tests/alpha.spec.ts — 12 passed'],
    })
    expect(pass?.diff).toContain('alpha.txt')

    // No acceptance: the merge phase has not started, so the merge cannot run.
    await expect(harness.service.merge(mission.lead))
      .rejects.toMatchObject({ name: 'MissionMergeError', code: MERGE_WRONG_PHASE })
    expect(harness.readRecord(mission.id).phase).toBe('execution')
  }, 120_000)

  it('returns the remark to the executor, then merges after every pass is accepted', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    const beta = executorOf(mission.detail, 'beta')
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha shipped\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta shipped\n')
    await harness.service.recordReady(alpha.session, ['alpha suite — 12 passed'])
    await harness.service.recordReady(beta.session, ['beta suite — 4 passed'])

    // The operator accepts alpha and returns beta with a remark.
    const accepted = await harness.service.remoteReviewPass({
      id: mission.id, application: 'alpha', decision: 'accepted',
    })
    expect(accepted.reviews).toHaveLength(1)
    expect(accepted.reviews[0]).toMatchObject({ application: 'alpha', decision: 'accepted' })
    expect(typeof accepted.reviews[0]?.at).toBe('number')
    expect(accepted.mergeSteps.map(step => step.state)).toEqual(['accepted', 'ready'])
    expect(accepted.phase).toBe('execution')
    // One acceptance is not enough: the merge still waits for beta.
    await expect(harness.service.merge(mission.lead))
      .rejects.toMatchObject({ name: 'MissionMergeError', code: MERGE_WRONG_PHASE })

    const returned = await harness.service.remoteReviewPass({
      id: mission.id, application: 'beta', decision: 'returned', remark: 'Cover the retry path',
    })
    expect(returned.reviews).toContainEqual(expect.objectContaining({
      application: 'beta', decision: 'returned', remark: 'Cover the retry path',
    }))
    expect(returned.mergeSteps.map(step => step.state)).toEqual(['accepted', 'ready'])
    expect(returned.executors.map(row => row.status)).toEqual(['ready', 'running'])
    expect(returned.tickets.map(ticket => ticket.status)).toEqual(['ready', 'running'])
    // The remark reached the executor Session as the operator wrote it.
    expect((await userTexts(harness, beta.session)).some(text => text.includes('Cover the retry path'))).toBe(true)

    // The executor addresses the remark and signals again; the acceptance moves
    // the Mission to the merge phase.
    await commitOn(mission.detail, 'beta', 'beta-retry.txt', 'retry covered\n')
    await harness.service.recordReady(beta.session, ['beta suite — 5 passed'])
    const readyAgain = harness.readRecord(mission.id)
    expect(readyAgain.reviews?.map(row => row.application)).toEqual(['alpha'])
    const merged = await harness.service.remoteReviewPass({
      id: mission.id, application: 'beta', decision: 'accepted',
    })
    expect(merged.phase).toBe('merge')

    const done = await harness.service.merge(mission.lead)

    expect(done.phase).toBe('closed')
    expect(done.mergeSteps.map(step => [step.application, step.state])).toEqual([
      ['alpha', 'merged'],
      ['beta', 'merged'],
    ])
    expect(done.mergeSteps.every(step => step.commit !== undefined)).toBe(true)
    expect(done.tickets.every(ticket => ticket.status === 'merged')).toBe(true)
    // The Mission branch carries both application changes.
    const branch = `mission/${mission.id}`
    expect(await git(harness.repository, 'show', `${branch}:alpha.txt`)).toBe('alpha shipped')
    expect(await git(harness.repository, 'show', `${branch}:beta.txt`)).toBe('beta shipped')
    await expect(harness.service.merge(mission.lead))
      .rejects.toMatchObject({ name: 'MissionMergeError', code: MERGE_CLOSED })
  }, 120_000)

  it('refuses a return without a remark and a review of an unknown pass', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha shipped\n')
    await harness.service.recordReady(alpha.session, ['alpha suite — 12 passed'])

    await expect(harness.service.remoteReviewPass({
      id: mission.id, application: 'alpha', decision: 'returned', remark: '   ',
    })).rejects.toMatchObject({ code: 'mission/review-invalid' })
    await expect(harness.service.remoteReviewPass({
      id: mission.id, application: 'beta', decision: 'accepted',
    })).rejects.toMatchObject({ code: 'mission/pass-not-found' })
  }, 120_000)
})

describe('К7.1 readiness refusals', () => {
  it('refuses a foreign Session, an empty test list, and a branch without change', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')

    await expect(harness.service.recordReady(brandString<SessionId>('mission-foreign'), ['suite — ok']))
      .rejects.toMatchObject({ name: 'MissionReadyError', code: READY_FOREIGN_SESSION })
    await expect(harness.service.recordReady(alpha.session, ['   ']))
      .rejects.toMatchObject({ name: 'MissionReadyError', code: READY_INVALID })
    await expect(harness.service.recordReady(alpha.session, ['suite — ok']))
      .rejects.toMatchObject({ name: 'MissionReadyError', code: READY_EMPTY })
  }, 120_000)

  it('refuses a pass once the merge closed the Mission', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha shipped\n')
    await harness.service.recordReady(alpha.session, ['alpha suite — 12 passed'])
    await expect(harness.service.recordReady(alpha.session, ['alpha suite — 13 passed']))
      .resolves.toMatchObject({ application: 'alpha' })

    // A Mission whose merge already closed keeps no execution to signal.
    const beta = executorOf(mission.detail, 'beta')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta shipped\n')
    await harness.service.recordReady(beta.session, ['beta suite — 4 passed'])
    await harness.service.remoteReviewPass({ id: mission.id, application: 'alpha', decision: 'accepted' })
    await harness.service.remoteReviewPass({ id: mission.id, application: 'beta', decision: 'accepted' })
    await harness.service.merge(mission.lead)
    await expect(harness.service.recordReady(alpha.session, ['alpha suite — 14 passed']))
      .rejects.toMatchObject({ name: 'MissionReadyError', code: READY_WRONG_PHASE })
  }, 180_000)

  it('refuses the pass of a stalled executor while the Mission still executes', async () => {
    // The production step limit stalls the Session after one closed step.
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: base.roles,
        executor: { sandboxMode: 'danger-full-access', maxSteps: 1 },
        validationPool: base.validationPool,
      }),
    })
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    const session = harness.ctx.sessions.get(alpha.session)
    if (session === undefined) throw new Error('expected the executor Session to be live')
    session.append('step/start', { turn: 1, step: 1 })
    session.append('step/end', { turn: 1, step: 1 })
    await expect.poll(() => harness.readRecord(mission.id).executors?.[0]?.status).toBe('stalled')
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha shipped\n')

    await expect(harness.service.recordReady(alpha.session, ['alpha suite — 12 passed']))
      .rejects.toMatchObject({ name: 'MissionReadyError', code: READY_STALLED })
  }, 120_000)
})

describe('К7.2 merge order and conflict', () => {
  it('merges in edge order, not registry order', async () => {
    const harness = await open({
      applications: [{ name: 'admin', path: 'admin' }, { name: 'api', path: 'api' }, { name: 'web', path: 'web' }],
    })
    const mission = await executing(harness, [
      { id: '01-web', application: 'web' },
      { id: '02-api', application: 'api', blockers: ['01-web'] },
      { id: '03-admin', application: 'admin', blockers: ['02-api'] },
    ])
    expect(mission.detail.mergeSteps.map(step => step.application)).toEqual(['web', 'api', 'admin'])

    for (const application of ['web', 'api', 'admin']) {
      await commitOn(mission.detail, application, `${application}.txt`, `${application} shipped\n`)
    }
    for (const application of ['web', 'api', 'admin']) {
      const executor = executorOf(mission.detail, application)
      await harness.service.recordReady(executor.session, [`${application} suite — ok`])
      await harness.service.remoteReviewPass({ id: mission.id, application, decision: 'accepted' })
    }

    const done = await harness.service.merge(mission.lead)

    expect(done.mergeSteps.map(step => [step.step, step.application, step.state])).toEqual([
      [1, 'web', 'merged'],
      [2, 'api', 'merged'],
      [3, 'admin', 'merged'],
    ])
    // The Mission branch history records the same order.
    const log = await git(harness.repository, 'log', '--first-parent', '--format=%s', `mission/${mission.id}`)
    const mergeCommits = log.split('\n').filter(line => line.startsWith('Merge '))
    expect(mergeCommits).toEqual([
      `Merge mission/${mission.id}-admin into mission/${mission.id}`,
      `Merge mission/${mission.id}-api into mission/${mission.id}`,
      `Merge mission/${mission.id}-web into mission/${mission.id}`,
    ])
  }, 180_000)

  it('stops at a conflict, records the return mark, and moves the Mission back to design', async () => {
    const harness = await open()
    const mission = await executing(harness)
    // Both branches rewrite the same line of the tracked file the fixture committed.
    const alpha = executorOf(mission.detail, 'alpha')
    await writeFile(join(alpha.worktree, 'tracked.txt'), 'alpha wins\n')
    await git(alpha.worktree, 'commit', '-am', 'alpha edits the shared file')
    const beta = executorOf(mission.detail, 'beta')
    await writeFile(join(beta.worktree, 'tracked.txt'), 'beta wins\n')
    await git(beta.worktree, 'commit', '-am', 'beta edits the shared file')
    await harness.service.recordReady(alpha.session, ['alpha suite — ok'])
    await harness.service.recordReady(beta.session, ['beta suite — ok'])
    await harness.service.remoteReviewPass({ id: mission.id, application: 'alpha', decision: 'accepted' })
    await harness.service.remoteReviewPass({ id: mission.id, application: 'beta', decision: 'accepted' })
    expect(harness.readRecord(mission.id).phase).toBe('merge')

    const stopped = await harness.service.merge(mission.lead)

    expect(stopped.phase).toBe('design')
    expect(stopped.mergeSteps.map(step => [step.application, step.state])).toEqual([
      ['alpha', 'merged'],
      ['beta', 'conflict'],
    ])
    expect(stopped.marks.application).toBe('beta')
    expect(stopped.marks.ticket).toBe('02-beta')
    expect(stopped.marks.reason).toContain('tracked.txt')
    expect(stopped.tickets.map(ticket => [ticket.application, ticket.status])).toEqual([
      ['alpha', 'ready'],
      ['beta', 'returned'],
    ])
    // The first step landed on the Mission branch; the conflicted one did not.
    expect(await git(harness.repository, 'show', `mission/${mission.id}:tracked.txt`)).toBe('alpha wins')
    // The design phase holds no merge to run again.
    await expect(harness.service.merge(mission.lead))
      .rejects.toMatchObject({ name: 'MissionMergeError', code: MERGE_WRONG_PHASE })
  }, 120_000)

  it('refuses a merge from a Session that owns no Mission, and to an application cycle', async () => {
    const harness = await open()
    await executing(harness)
    await expect(harness.service.merge(brandString<SessionId>('mission-foreign')))
      .rejects.toMatchObject({ name: 'MissionMergeError', code: MERGE_FOREIGN_SESSION })

    // A slice whose tickets cross applications in both directions cannot be
    // ordered: the executor start refuses it before any Session is created.
    const cyclic = await open()
    const summary = await cyclic.service.remoteCreate({ title: 'Cycle mission', task: 'Order the applications.' })
    const architect = cyclic.readRecord(summary.id).sessions.architect
    if (architect === undefined) throw new Error('expected the architect Session to be recorded')
    await cyclic.service.recordPreflight(brandString<SessionId>(architect), {
      verdict: 'applicable',
      applications: [
        { application: 'alpha', entryPoints: ['src/alpha.ts'], result: 'alpha serves' },
        { application: 'beta', entryPoints: ['src/beta.ts'], result: 'beta serves' },
      ],
    })
    await cyclic.service.remoteConfirmDesign(summary.id)
    const { leadSession } = await cyclic.service.handover(brandString<SessionId>(architect))
    await cyclic.service.slice(leadSession, [
      { id: '01-alpha', title: 'Alpha first', application: 'alpha', demoPath: 'probe alpha' },
      { id: '02-alpha', title: 'Alpha later', application: 'alpha', demoPath: 'probe alpha again', blockers: ['01-beta'] },
      { id: '01-beta', title: 'Beta first', application: 'beta', demoPath: 'probe beta', blockers: ['01-alpha'] },
    ])
    for (const ticket of ['01-alpha', '02-alpha', '01-beta']) {
      await cyclic.service.remoteAcceptTicket({ id: summary.id, ticket })
    }
    await expect(cyclic.service.execute(leadSession))
      .rejects.toMatchObject({ name: 'MissionMergeError', code: 'MISSION_MERGE_ORDER_CYCLE' })
    expect(cyclic.readRecord(summary.id).phase).toBe('slicing')
  }, 180_000)
})

describe('mergeOrder', () => {
  /**
   * Minimal record whose meaningful fields are the registry and the ticket edges.
   * @param tickets - ticket index rows with their cross-application blockers.
   * @returns the stored record shape the order reads.
   */
  function record(tickets: { id: string; application: string; blockers: string[] }[]): MissionRecord {
    return {
      title: 'Order',
      task: 'Order',
      phase: 'execution',
      applications: [{ name: 'alpha', path: 'alpha' }, { name: 'beta', path: 'beta' }],
      tickets: tickets.map(ticket => ({
        ...ticket,
        title: ticket.id,
        demoPath: `demo/${ticket.id}`,
        accepted: true,
        status: 'ready',
      })),
      sessions: {},
      applicationBranches: {},
      marks: {},
      createdAt: 0,
      updatedAt: 0,
    }
  }

  it('places blockers before the applications that wait for them', () => {
    expect(mergeOrder(record([
      { id: '02-beta', application: 'beta', blockers: ['01-alpha'] },
      { id: '01-alpha', application: 'alpha', blockers: [] },
    ]))).toEqual(['alpha', 'beta'])
  })

  it('refuses a cycle between applications', () => {
    const cyclic = record([
      { id: '01-alpha', application: 'alpha', blockers: ['01-beta'] },
      { id: '01-beta', application: 'beta', blockers: ['01-alpha'] },
    ])
    let failure: unknown
    try {
      mergeOrder(cyclic)
    } catch (error) {
      failure = error
    }
    expect(failure).toBeInstanceOf(MissionMergeError)
    expect(failure).toMatchObject({ code: MERGE_ORDER_CYCLE })
  })
})
