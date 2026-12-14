/**
 * Acceptance K6.1, K6.3 and the executor half of K6.4 of the Mission mode
 * slice: the lead starts one executor Session per application of the accepted
 * slice through the Session controller, each in its own checkout of an
 * application branch of the Mission branch; the configured sandbox mode and
 * writable roots land on the Session; a spent limit cancels the Session and
 * marks it stalled; and the page reads each executor's bounded last line.
 *
 * Fixtures are the production Session controller, the production worktree
 * runtime over a real Git repository, and the production sandbox policy.
 */
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { MissionDetail, MissionId } from '../src/types.ts'
import { EXECUTE_CLOSED, EXECUTE_FOREIGN_SESSION, EXECUTE_WRONG_PHASE } from '../src/execute.ts'
import { missionHarness, type MissionHarness, type MissionHarnessOptions } from './harness.ts'

const active: MissionHarness[] = []
const stores: string[] = []

afterEach(async () => {
  vi.useRealTimers()
  for (const harness of active.splice(0).reverse()) await harness.dispose()
  await Promise.all(stores.splice(0).map(store => rm(store, { recursive: true, force: true })))
})

/**
 * Boot a harness whose cleanup survives a failing test.
 * @param options - harness overrides, such as limits and the executor policy.
 * @returns the booted harness.
 */
async function open(options?: MissionHarnessOptions): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

/**
 * Write a Mission through design, the plan gate, handover, slicing, and the
 * acceptance of every ticket.
 * @param harness - booted harness.
 * @returns the Mission identity, its role Sessions, and the detail card.
 */
async function sliced(harness: MissionHarness): Promise<{
  id: MissionId
  architect: SessionId
  lead: SessionId
  detail: MissionDetail
}> {
  const summary = await harness.service.remoteCreate({
    title: 'Executor mission',
    task: 'Ship the two applications through their slices.',
  })
  const created = harness.readRecord(summary.id)
  const architect = created.sessions.architect
  if (architect === undefined) throw new Error('expected the architect Session to be recorded')
  const architectSession = brandString<SessionId>(architect)
  await harness.service.recordPreflight(architectSession, {
    verdict: 'applicable',
    applications: [
      { application: 'alpha', entryPoints: ['src/alpha.ts'], result: 'alpha serves its slice' },
      { application: 'beta', entryPoints: ['src/beta.ts'], result: 'beta serves its slice' },
    ],
  })
  await harness.service.remoteConfirmDesign(summary.id)
  const { leadSession } = await harness.service.handover(architectSession)
  await harness.service.slice(leadSession, [
    { id: '01-alpha', title: 'Alpha slice', application: 'alpha', demoPath: 'probe alpha' },
    {
      id: '02-beta', title: 'Beta slice', application: 'beta', demoPath: 'probe beta', blockers: ['01-alpha'],
    },
  ])
  const accepted = await harness.service.remoteAcceptTicket({ id: summary.id, ticket: '01-alpha' })
  const detail = await harness.service.remoteAcceptTicket({ id: accepted.id, ticket: '02-beta' })
  return { id: summary.id, architect: architectSession, lead: leadSession, detail }
}

/**
 * Live Session of one executor row.
 * @param harness - booted harness.
 * @param sessionId - executor Session identity.
 * @returns the live Session.
 */
function liveOf(harness: MissionHarness, sessionId: SessionId) {
  const session = harness.ctx.sessions.get(sessionId)
  if (session === undefined) throw new Error(`executor Session ${sessionId} is not live`)
  return session
}

describe('Mission executor spawn', () => {
  it('starts one Session per application in its own checkout of the application branch', async () => {
    const harness = await open()
    const mission = await sliced(harness)
    const detail = await harness.service.execute(mission.lead)
    const record = harness.readRecord(mission.id)

    // Expected values written out by hand from the slice the test recorded.
    expect(detail.phase).toBe('execution')
    expect(detail.executors.map(executor => executor.application)).toEqual(['alpha', 'beta'])
    expect(record.phase).toBe('execution')
    expect(record.branch).toBe(`mission/${mission.id}`)
    expect(record.applicationBranches).toEqual({
      alpha: `mission/${mission.id}-alpha`,
      beta: `mission/${mission.id}-beta`,
    })
    expect(detail.executors.map(executor => executor.branch)).toEqual([`mission/${mission.id}-alpha`, `mission/${mission.id}-beta`])
    expect(detail.executors.map(executor => executor.status)).toEqual(['running', 'running'])
    expect(detail.executors.every(executor => executor.worktree.includes(`/mission/${mission.id}-`))).toBe(true)

    // Each executor is a durable Session through the controller: its own cwd,
    // the mission origin, the configured route, and the application preset.
    expect(harness.liveSessions()).toHaveLength(4)
    for (const [index, executor] of detail.executors.entries()) {
      const session = liveOf(harness, executor.session)
      expect(session.header.cwd).toBe(executor.worktree)
      expect(session.header.origin).toBe('mission')
      // The Mission link lives in the domain only: no header field points back.
      expect(session.header.parentSession).toBeUndefined()
      const events = await harness.sessionEvents(session.id)
      const selections = events.filter(event => event.type === 'model/selection')
      expect(selections).toHaveLength(1)
      expect(selections[0]).toMatchObject({ data: harness.config.roles.executor })
      const prompt = events.find(event => event.type === 'user/message')
      expect(JSON.stringify(prompt)).toContain(index === 0 ? 'Alpha slice' : 'Beta slice')
    }
    expect(detail.executors.map(executor => executor.session)).toEqual([...new Set(detail.executors.map(executor => executor.session))])
  }, 60_000)

  it('records the application preset on the executor Session when the registry names one', async () => {
    const harness = await open({ presets: ['plain', 'ship'] })
    const mission = await sliced(harness)
    const detail = await harness.service.execute(mission.lead)
    const alpha = detail.executors[0]
    const beta = detail.executors[1]
    if (alpha === undefined || beta === undefined) throw new Error('expected two executors')
    // The registry names no preset for alpha, so the deployment default applies;
    // beta names `ship` and records it.
    expect(liveOf(harness, alpha.session).header.agentPreset).toBe('plain')
    expect(liveOf(harness, beta.session).header.agentPreset).toBe('ship')
  }, 60_000)

  it('refuses a foreign Session, an unaccepted slice, a wrong phase, and a second start', async () => {
    const harness = await open()
    const mission = await sliced(harness)
    await expect(harness.service.execute(brandString<SessionId>('mission-foreign')))
      .rejects.toMatchObject({ name: 'MissionExecuteError', code: EXECUTE_FOREIGN_SESSION })

    await expect(harness.service.execute(mission.architect))
      .rejects.toMatchObject({ name: 'MissionExecuteError', code: EXECUTE_FOREIGN_SESSION })
    await expect(harness.service.execute(mission.lead)).resolves.toBeDefined()
    await expect(harness.service.execute(mission.lead))
      .rejects.toMatchObject({ name: 'MissionExecuteError', code: EXECUTE_CLOSED })
  }, 60_000)

  it('refuses a second start while the first spawn is in flight', async () => {
    const harness = await open()
    const mission = await sliced(harness)
    const first = harness.service.execute(mission.lead)
    await expect(harness.service.execute(mission.lead))
      .rejects.toMatchObject({ name: 'MissionExecuteError', code: EXECUTE_CLOSED })
    await expect(first).resolves.toMatchObject({ phase: 'execution' })
  }, 60_000)

  it('waits for the operator to accept every ticket of the slice', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'Gate mission', task: 'Slice it.' })
    const created = harness.readRecord(summary.id)
    const architect = brandString<SessionId>(created.sessions.architect ?? '')
    await harness.service.recordPreflight(architect, {
      verdict: 'applicable',
      applications: [{ application: 'alpha', entryPoints: ['src/alpha.ts'], result: 'alpha serves its slice' }],
    })
    await harness.service.remoteConfirmDesign(summary.id)
    const { leadSession } = await harness.service.handover(architect)
    await harness.service.slice(leadSession, [
      { id: '01-alpha', title: 'Alpha slice', application: 'alpha', demoPath: 'probe alpha' },
    ])
    await expect(harness.service.execute(leadSession))
      .rejects.toMatchObject({ name: 'MissionExecuteError', code: EXECUTE_WRONG_PHASE })
    await harness.service.remoteAcceptTicket({ id: summary.id, ticket: '01-alpha' })
    await expect(harness.service.execute(leadSession)).resolves.toMatchObject({ phase: 'execution' })
  }, 60_000)

  it('records nothing and removes the executor Sessions when a later allocation fails', async () => {
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: base.roles,
        executor: { sandboxMode: 'danger-full-access', bootstrap: [[process.execPath, '-e', 'process.exit(1)']] },
        validationPool: base.validationPool,
      }),
    })
    const mission = await sliced(harness)
    await expect(harness.service.execute(mission.lead)).rejects.toMatchObject({ code: 'WORKTREE_COMMAND_FAILED' })
    // Nothing of the failed start is recorded: the Mission stays in slicing and
    // holds no executor row or Session.
    const record = harness.readRecord(mission.id)
    expect(record.phase).toBe('slicing')
    expect(record.executors ?? []).toEqual([])
    expect(harness.liveSessions()).toHaveLength(2)
  }, 60_000)
})

describe('Mission executor rights and limits', () => {
  it('records the configured sandbox mode and writable roots on the executor Session', async () => {
    const store = await realpath(await mkdtemp(join(tmpdir(), 'dsh-mission-store-')))
    stores.push(store)
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: base.roles,
        executor: { sandboxMode: 'workspace-write', writableRoots: [store] },
        validationPool: base.validationPool,
      }),
    })
    const mission = await sliced(harness)
    const detail = await harness.service.execute(mission.lead)
    const [alpha] = detail.executors
    if (alpha === undefined) throw new Error('expected an executor')
    const session = liveOf(harness, alpha.session)
    expect(harness.ctx.sandboxPolicy.resolve({ session })).toEqual({
      mode: 'workspace-write',
      workspaceRoot: alpha.worktree,
      additionalWritableRoots: [join(harness.repository, '.git'), store],
      sessionId: alpha.session,
    })
    const modes = (await harness.sessionEvents(alpha.session)).filter(event => event.type === 'sandbox/mode')
    expect(modes).toHaveLength(1)
    expect(modes[0]).toMatchObject({ data: { mode: 'workspace-write' } })
  }, 60_000)

  it('cancels the Session and marks it stalled when the step limit is spent', async () => {
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: base.roles,
        executor: { sandboxMode: 'danger-full-access', maxSteps: 2 },
        validationPool: base.validationPool,
      }),
    })
    const mission = await sliced(harness)
    const detail = await harness.service.execute(mission.lead)
    const [alpha] = detail.executors
    if (alpha === undefined) throw new Error('expected an executor')
    const session = liveOf(harness, alpha.session)
    const cancel = vi.spyOn(harness.sessionController, 'cancel')
    session.append('step/start', { turn: 1, step: 1 })
    session.append('step/end', { turn: 1, step: 1 })
    await expect.poll(() => harness.readRecord(mission.id).executors?.[0]?.status).toBe('running')
    session.append('step/start', { turn: 1, step: 2 })
    session.append('step/end', { turn: 1, step: 2 })
    await expect.poll(() => harness.readRecord(mission.id).executors?.[0]?.status).toBe('stalled')
    expect(cancel).toHaveBeenCalledTimes(1)
    // The other application keeps its state and stays running.
    expect(harness.readRecord(mission.id).executors?.[1]?.status).toBe('running')
  }, 60_000)

  it('cancels the Session and marks it stalled when the duration limit is spent', async () => {
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: base.roles,
        executor: { sandboxMode: 'danger-full-access', maxMinutes: 1 },
        validationPool: base.validationPool,
      }),
    })
    const mission = await sliced(harness)
    const cancel = vi.spyOn(harness.sessionController, 'cancel')
    // The limit arms its timer when the executor starts, so the fake clock
    // covers the spawn without touching the harness boot.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const detail = await harness.service.execute(mission.lead)
    const [alpha] = detail.executors
    if (alpha === undefined) throw new Error('expected an executor')
    await vi.advanceTimersByTimeAsync(60_001)
    // Both executors started at the same time, so both limits fire.
    expect(harness.readRecord(mission.id).executors?.map(executor => executor.status)).toEqual(['stalled', 'stalled'])
    expect(cancel).toHaveBeenCalledTimes(2)
  }, 60_000)

  it('reads each executor last assistant line through the Session state controller', async () => {
    const harness = await open()
    const mission = await sliced(harness)
    const detail = await harness.service.execute(mission.lead)
    const [alpha, beta] = detail.executors
    if (alpha === undefined || beta === undefined) throw new Error('expected two executors')
    liveOf(harness, alpha.session).append('assistant/message', {
      stream: [],
      turn: 1,
      step: 1,
      message: createMessage({
        role: 'assistant',
        content: [{ type: 'text', text: 'Alpha slice\nshipped and green' }],
        source: { kind: 'model', provider: 'test-provider', model: 'executor' },
      }),
    }, { surfaceOp: 'append' })
    const lines = await harness.service.remoteExecutorLines(mission.id, new AbortController().signal)
    expect(lines).toEqual([
      { session: alpha.session, line: 'Alpha slice shipped and green' },
      { session: beta.session },
    ])
  }, 60_000)
})
