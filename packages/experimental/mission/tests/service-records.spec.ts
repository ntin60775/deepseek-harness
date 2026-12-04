/**
 * Acceptance K1–K7 on the records the page can still read: a Mission stored
 * before the merge plan or the branch existed, and the refusal paths of the
 * execute, ready, review, merge, and line reads. Records are rewritten through
 * the durable table so each case holds the persisted state the reader must
 * handle, and the ordinary fixtures keep the real Session controller, worktree
 * runtime, and Git.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionDetail, MissionId, MissionRecord } from '../src/index.ts'
import {
  MERGE_CLOSED, MERGE_NOT_READY, MERGE_UNAPPROVED, assertMergeAccepted, mergeOrder, missionRecordSchema,
} from '../src/index.ts'
import { missionHarness, git, type MissionHarness } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/**
 * Run a synchronous guard and return what it threw.
 * @param guard - call expected to throw.
 * @returns the thrown value as the error the caller asserts on.
 */
function catchSync(guard: () => void): unknown {
  try {
    guard()
  } catch (error: unknown) {
    return error
  }
  throw new Error('expected the guard to throw')
}

/** Boot a harness whose cleanup survives a failing test. */
async function open(): Promise<MissionHarness> {
  const harness = await missionHarness()
  active.push(harness)
  return harness
}

/** A Mission at the point where the lead may start its executors. */
interface Staged {
  readonly id: MissionId
  readonly lead: SessionId
}

/** One running Mission with both role Sessions and its executors. */
interface Executing extends Staged {
  readonly detail: MissionDetail
}

/**
 * Write a Mission through design, the plan gate, handover, slicing, and ticket
 * acceptance.
 * @param harness - booted harness.
 * @returns the Mission identity and its lead Session.
 */
async function staged(harness: MissionHarness): Promise<Staged> {
  const tickets = [
    { id: '01-alpha', application: 'alpha' },
    { id: '02-beta', application: 'beta', blockers: ['01-alpha'] },
  ]
  const summary = await harness.service.remoteCreate({ title: 'Legacy mission', task: 'Read an older record.' })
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
  return { id: summary.id, lead: brandString<SessionId>(leadSession) }
}

/**
 * Stage a Mission and start its executors.
 * @param harness - booted harness.
 * @returns the Mission identity, its lead Session, and the execution detail.
 */
async function executing(harness: MissionHarness): Promise<Executing> {
  const mission = await staged(harness)
  const detail = await harness.service.execute(mission.lead)
  return { ...mission, detail }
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

describe('records written before a field existed', () => {
  it('derives the merge plan of a record that carries none when a pass is recorded', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await rewrite(harness, mission.id, current => ({ ...current, mergeSteps: undefined }))
    const alpha = executorOf(mission.detail, 'alpha')

    await harness.service.recordReady(alpha.session, ['alpha suite — ok'])

    expect(harness.readRecord(mission.id).mergeSteps?.map(step => [step.application, step.state, step.branch])).toEqual([
      ['alpha', 'ready', `mission/${mission.id}-alpha`],
      ['beta', 'pending', `mission/${mission.id}-beta`],
    ])
  }, 120_000)

  it('refuses a pass of a legacy record that carries no branch', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await rewrite(harness, mission.id, current => ({ ...current, mergeSteps: undefined, branch: undefined }))
    const alpha = executorOf(mission.detail, 'alpha')

    await expect(harness.service.recordReady(alpha.session, ['alpha suite — ok'])).rejects.toMatchObject({
      name: 'MissionReadyError',
      code: 'MISSION_READY_WRONG_PHASE',
    })
  }, 120_000)
})

describe('execute refusals', () => {
  it('refuses a Mission outside the slicing phase', async () => {
    const harness = await open()
    const mission = await staged(harness)
    await rewrite(harness, mission.id, current => ({ ...current, phase: 'design' }))

    await expect(harness.service.execute(mission.lead)).rejects.toMatchObject({
      name: 'MissionExecuteError',
      code: 'MISSION_EXECUTE_WRONG_PHASE',
    })
  }, 120_000)

  it('refuses a slice that holds no ticket', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'No slice', task: 'Nothing to execute.' })
    const architect = harness.readRecord(summary.id).sessions.architect
    if (architect === undefined) throw new Error('expected the architect Session to be recorded')
    await harness.service.recordPreflight(brandString<SessionId>(architect), {
      verdict: 'applicable',
      applications: [{ application: 'alpha', entryPoints: ['src/alpha.ts'], result: 'alpha ships' }],
    })
    await harness.service.remoteConfirmDesign(summary.id)
    const { leadSession } = await harness.service.handover(brandString<SessionId>(architect))

    await expect(harness.service.execute(leadSession)).rejects.toMatchObject({
      name: 'MissionExecuteError',
      code: 'MISSION_EXECUTE_WRONG_PHASE',
    })
  }, 120_000)
})

describe('execute refusals on a record without a ticket', () => {
  it('refuses a slicing Mission whose ticket index is empty', async () => {
    const harness = await open()
    const mission = await staged(harness)
    await rewrite(harness, mission.id, current => ({ ...current, tickets: [] }))

    await expect(harness.service.execute(mission.lead)).rejects.toMatchObject({
      name: 'MissionExecuteError',
      code: 'MISSION_EXECUTE_WRONG_PHASE',
    })
  }, 120_000)
})

describe('pass and review refusals', () => {
  it('refuses a pass of a Mission that records no Mission branch', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    await rewrite(harness, mission.id, current => ({ ...current, branch: undefined }))

    await expect(harness.service.recordReady(alpha.session, ['alpha suite — ok'])).rejects.toMatchObject({
      name: 'MissionReadyError',
      code: 'MISSION_READY_WRONG_PHASE',
    })
  }, 120_000)

  it('refuses a review outside the execution and merge phases', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    const alpha = executorOf(mission.detail, 'alpha')
    await harness.service.recordReady(alpha.session, ['alpha suite — ok'])
    await rewrite(harness, mission.id, current => ({ ...current, phase: 'design' }))

    await expect(harness.service.remoteReviewPass({
      id: mission.id, application: 'alpha', decision: 'accepted',
    })).rejects.toMatchObject({ name: 'RemoteError', code: 'mission/review-invalid' })
  }, 120_000)

  it('returns the pass remark to the executor and accepts a later pass', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    const alpha = executorOf(mission.detail, 'alpha')
    await harness.service.recordReady(alpha.session, ['alpha suite — ok'])

    const returned = await harness.service.remoteReviewPass({
      id: mission.id, application: 'alpha', decision: 'returned', remark: 'cover the refusal path',
    })

    expect(returned.reviews?.[0]).toMatchObject({ application: 'alpha', decision: 'returned' })
    const texts = (await harness.sessionEvents(alpha.session))
      .filter(event => event.type === 'user/message')
      .map(event => JSON.stringify(event.data))
    expect(texts.some(text => text.includes('cover the refusal path'))).toBe(true)

    await harness.service.recordReady(alpha.session, ['alpha suite — 13 passed'])
    const accepted = await harness.service.remoteReviewPass({
      id: mission.id, application: 'alpha', decision: 'accepted',
    })
    expect(accepted.reviews?.filter(review => review.application === 'alpha').at(-1)?.decision).toBe('accepted')
  }, 120_000)
})

describe('merge refusals', () => {
  it('refuses a merge of a record that carries no merge step', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
    await rewrite(harness, mission.id, current => ({ ...current, mergeSteps: undefined }))

    await expect(harness.service.merge(mission.lead)).rejects.toMatchObject({
      name: 'MissionMergeError',
      code: MERGE_NOT_READY,
    })
  }, 120_000)

  it('refuses a merge before every pass is accepted', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
    await rewrite(harness, mission.id, current => ({
      ...current,
      mergeSteps: (current.mergeSteps ?? []).map((step, index) => index === 0 ? { ...step, state: 'pending' } : step),
    }))

    await expect(harness.service.merge(mission.lead)).rejects.toMatchObject({
      name: 'MissionMergeError',
      code: 'MISSION_MERGE_UNAPPROVED',
    })
  }, 120_000)

  it('refuses a second merge of a closed Mission', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)
    await harness.service.merge(mission.lead)

    await expect(harness.service.merge(mission.lead)).rejects.toMatchObject({
      name: 'MissionMergeError',
      code: MERGE_CLOSED,
    })
  }, 120_000)
})

describe('executor line reads', () => {
  it('reports no line when the last record is not an assistant message', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    const session = harness.ctx.sessions.get(alpha.session)
    if (session === undefined) throw new Error('expected the executor Session to be live')
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'a human line' }],
      source: { kind: 'user' },
    }), { surfaceOp: 'append' })

    const [line] = await harness.service.remoteExecutorLines(mission.id, new AbortController().signal)

    expect(line?.line).toBeUndefined()
  }, 120_000)
})

describe('line reads of a Mission with no executor', () => {
  it('reports no line before the executors start', async () => {
    const harness = await open()
    const mission = await staged(harness)

    expect(await harness.service.remoteExecutorLines(mission.id, new AbortController().signal)).toEqual([])
  }, 120_000)
})

describe('record helpers', () => {
  it('orders applications around self and unknown blockers', async () => {
    const harness = await open()
    const mission = await staged(harness)
    const record = harness.readRecord(mission.id)

    const ordered = mergeOrder({
      ...record,
      tickets: record.tickets.map((ticket, index) => ({
        ...ticket,
        blockers: index === 0 ? [ticket.id, 'missing'] : [],
      })),
    })

    expect(ordered).toEqual(['alpha', 'beta'])
  }, 120_000)

  it('refuses a merge plan without steps and one with a pending step', async () => {
    const harness = await open()
    const mission = await staged(harness)
    const record = harness.readRecord(mission.id)

    expect(catchSync(() => { assertMergeAccepted({ ...record, mergeSteps: [] }) }))
      .toMatchObject({ code: MERGE_NOT_READY })
    expect(catchSync(() => {
      assertMergeAccepted({
        ...record,
        mergeSteps: [{ step: 1, application: 'alpha', branch: 'b', state: 'pending' }],
      })
    })).toMatchObject({ code: MERGE_UNAPPROVED })
  }, 120_000)

  it('reports a missing Mission for the line read', async () => {
    const harness = await open()

    await expect(harness.service.remoteExecutorLines(
      brandString<MissionId>('mission-absent'), new AbortController().signal,
    )).rejects.toMatchObject({ code: 'mission/not-found' })
  }, 120_000)
})
