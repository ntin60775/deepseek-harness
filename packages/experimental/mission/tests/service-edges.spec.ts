/**
 * Service-edge acceptance of the Mission mode: the refusal paths the role tools
 * and the page depend on — a slice that is not ready to execute, a pass read
 * outside execution, a review of a missing pass, the bounded executor line, and
 * the configured step limit that stalls an executor. The fixtures are the real
 * Session controller, worktree runtime, and Git repository.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { createMessage } from '@deepseek-ai/dsh-llm'
import type { MissionId } from '../src/types.ts'
import { EXECUTE_WRONG_PHASE } from '../src/execute.ts'
import { git, missionHarness, type MissionHarness, type MissionHarnessOptions } from './harness.ts'
import { commitOn, executingMission, executorOf, stagedMission } from './lifecycle-fixture.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(options?: MissionHarnessOptions): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

/**
 * Append one assistant message to an executor Session as its transcript would.
 * @param harness - booted harness.
 * @param sessionId - executor Session receiving the message.
 * @param content - message content blocks.
 */
function appendAssistant(harness: MissionHarness, sessionId: SessionId, content: Parameters<typeof createMessage>[0]['content']): void {
  const session = harness.ctx.sessions.get(sessionId)
  if (session === undefined) throw new Error(`expected Session ${sessionId} to be live`)
  session.append('assistant/message', {
    stream: [],
    turn: 1,
    step: 1,
    message: createMessage({
      role: 'assistant',
      content,
      source: { kind: 'model', provider: 'fixture', model: 'fixture' },
    }),
  }, { surfaceOp: 'append' })
}

describe('executor start refusals', () => {
  it('refuses a slice whose tickets the operator has not accepted', async () => {
    const harness = await open()
    const mission = await stagedMission(harness, false)

    await expect(harness.service.execute(mission.lead)).rejects.toMatchObject({
      name: 'MissionExecuteError',
      code: EXECUTE_WRONG_PHASE,
    })
    expect(harness.readRecord(mission.id).phase).toBe('slicing')
  }, 120_000)

  it('leaves no Session or checkout behind when an executor Session cannot start', async () => {
    const harness = await open({
      presets: ['alpha-ship'],
      applications: [
        { name: 'alpha', path: 'alpha', preset: 'unlisted' },
        { name: 'beta', path: 'beta' },
      ],
    })
    const mission = await stagedMission(harness)
    const sessionsBefore = harness.liveSessions().length

    await expect(harness.service.execute(mission.lead)).rejects.toMatchObject({ name: 'RemoteError' })

    // The failed start records nothing: the Mission stays in its slice, keeps
    // no executor row, and the branch it created stays for the retry.
    const record = harness.readRecord(mission.id)
    expect(record.phase).toBe('slicing')
    expect(record.executors).toBeUndefined()
    expect(await git(harness.repository, 'branch', '--list', `mission/${mission.id}`)).toContain(`mission/${mission.id}`)
    // The checkout half runs first so a base-tree proof shows it green before
    // the Session-count assertion fails on the leaked fixture Session.
    expect(await git(harness.repository, 'worktree', 'list', '--porcelain')).not.toContain(`mission/${mission.id}-`)
    expect(harness.liveSessions()).toHaveLength(sessionsBefore)
  }, 120_000)
})

describe('executor route refusals', () => {
  it('removes the Session whose executor route cannot be pinned', async () => {
    const harness = await open({ configure: base => ({
      repository: base.repository,
      applications: base.applications,
      roles: {
        architect: base.roles.architect,
        lead: base.roles.lead,
        executor: { provider: 'missing-provider', model: 'missing-model' },
      },
      executor: base.executor,
      validationPool: base.validationPool,
    }) })
    const mission = await stagedMission(harness)

    await expect(harness.service.execute(mission.lead)).rejects.toMatchObject({ name: 'RemoteError' })
    expect(harness.readRecord(mission.id).phase).toBe('slicing')
    expect(harness.readRecord(mission.id).executors).toBeUndefined()
  }, 120_000)
})

describe('pass refusals', () => {
  it('refuses a pass once the Mission left execution', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    for (const application of ['alpha', 'beta']) {
      const executor = executorOf(mission.detail, application)
      await harness.service.recordReady(executor.session, [`${application} suite — ok`])
      await harness.service.remoteReviewPass({ id: mission.id, application, decision: 'accepted' })
    }
    await harness.service.merge(mission.lead)
    const alpha = executorOf(mission.detail, 'alpha')

    const refusal = await harness.service.recordReady(alpha.session, ['alpha suite — ok']).then(
      () => undefined,
      (error: unknown) => error as { name?: string; code?: string },
    )
    expect(refusal?.name).toBe('MissionReadyError')
    expect(refusal?.code).toBe('MISSION_READY_WRONG_PHASE')
  }, 120_000)

  it('refuses a review of an unknown application and of a Mission before execution', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    const alpha = executorOf(mission.detail, 'alpha')
    await harness.service.recordReady(alpha.session, ['alpha suite — ok'])

    await expect(harness.service.remoteReviewPass({
      id: mission.id, application: 'gamma', decision: 'accepted',
    })).rejects.toMatchObject({ name: 'RemoteError', code: 'mission/pass-not-found' })

    const fresh = await stagedMission(harness)
    await expect(harness.service.remoteReviewPass({
      id: fresh.id, application: 'alpha', decision: 'accepted',
    })).rejects.toMatchObject({ name: 'RemoteError', code: 'mission/pass-not-found' })
  }, 120_000)

  it('refuses a returned pass without a remark', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    const alpha = executorOf(mission.detail, 'alpha')
    await harness.service.recordReady(alpha.session, ['alpha suite — ok'])

    await expect(harness.service.remoteReviewPass({
      id: mission.id, application: 'alpha', decision: 'returned', remark: '   ',
    })).rejects.toMatchObject({ name: 'RemoteError', code: 'mission/review-invalid' })
  }, 120_000)
})

describe('executor lines', () => {
  it('reads the bounded last assistant line of every executor', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    const beta = executorOf(mission.detail, 'beta')
    appendAssistant(harness, alpha.session, [
      { type: 'text', text: '  alpha   shipped  ' },
      { type: 'reasoning', text: 'ignored' },
      { type: 'text', text: 'the slice' },
    ])
    appendAssistant(harness, beta.session, [{ type: 'reasoning', text: 'no text yet' }])

    const lines = await harness.service.remoteExecutorLines(mission.id, new AbortController().signal)

    expect(lines).toEqual([
      { session: alpha.session, line: 'alpha shipped the slice' },
      { session: beta.session },
    ])
  }, 120_000)

  it('truncates a long line to the card bound', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    appendAssistant(harness, alpha.session, [{ type: 'text', text: 'я'.repeat(300) }])

    const [line] = await harness.service.remoteExecutorLines(mission.id, new AbortController().signal)

    expect(Array.from(line?.line ?? '')).toHaveLength(241)
    expect(line?.line?.endsWith('…')).toBe(true)
  }, 120_000)

  it('keeps the card of a Session whose state cannot be read', async () => {
    const harness = await open()
    const mission = await executingMission(harness)
    const beta = executorOf(mission.detail, 'beta')
    const persistence = harness.ctx.sessionPersistence as { delete: (id: SessionId) => Promise<boolean> }
    vi.spyOn(persistence, 'delete').mockResolvedValue(true)
    await harness.sessionController.delete({ sessionId: beta.session, stopActivity: true })

    const lines = await harness.service.remoteExecutorLines(mission.id, new AbortController().signal)

    expect(lines.map(entry => entry.session)).toEqual([mission.detail.executors[0]?.session, beta.session])
    expect(lines[1]?.line).toBeUndefined()
  }, 120_000)

  it('refuses to read the lines of a Mission that does not exist', async () => {
    const harness = await open()

    await expect(harness.service.remoteExecutorLines(
      brandString<MissionId>('mission-missing'), new AbortController().signal,
    )).rejects.toMatchObject({ name: 'RemoteError', code: 'mission/not-found' })
  }, 120_000)
})

describe('executor step limit', () => {
  it('stalls an executor that spent its step limit and refuses its pass afterwards', async () => {
    const harness = await open({ configure: base => ({
      repository: base.repository,
      applications: base.applications,
      roles: base.roles,
      executor: { sandboxMode: 'danger-full-access', maxSteps: 1 },
      validationPool: base.validationPool,
    }) })
    const mission = await executingMission(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    const session = harness.ctx.sessions.get(alpha.session)
    if (session === undefined) throw new Error('expected the executor Session to be live')

    session.append('step/end', { turn: 1, step: 1 })

    await expect.poll(() => harness.readRecord(mission.id).executors?.[0]?.status, { timeout: 10_000 })
      .toBe('stalled')
    // The stall cancels the Session and marks it; the pass then has no owner.
    await expect(harness.service.recordReady(alpha.session, ['alpha suite — ok'])).rejects.toMatchObject({
      name: 'MissionReadyError',
    })
  }, 120_000)
})
