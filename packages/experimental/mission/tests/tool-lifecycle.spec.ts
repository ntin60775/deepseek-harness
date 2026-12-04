/**
 * Acceptance K6.1 and K7.1/K7.2 at the tool boundary: the model-facing
 * `mission_execute`, `mission_ready`, and `mission_merge` tools through the real
 * tool pipeline, with the production Session controller, worktree runtime, and
 * Git. A call from the owning role records the effect; a call without an owning
 * Agent comes back as the stable tool-context refusal.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import type { MissionDetail, MissionId } from '../src/index.ts'
import { missionHarness, git, type MissionHarness } from './harness.ts'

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

/** A Mission at the point where the lead may start its executors. */
interface Staged {
  readonly id: MissionId
  readonly lead: SessionId
}

/** One running Mission with both role Sessions, an accepted slice, and executors. */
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
  const summary = await harness.service.remoteCreate({
    title: 'Tool mission',
    task: 'Ship both applications through the model-facing tools.',
  })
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
 * Stage a Mission and start its executors through the service.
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

/** Live Agent of one Session. */
function agentOf(harness: MissionHarness, session: SessionId): Agent {
  const agent = harness.ctx.agents.get(session)
  if (agent === undefined) throw new Error(`expected Session ${session} to own a live Agent`)
  return agent
}

/** Run one tool call through the shared pipeline. */
async function call(
  harness: MissionHarness,
  name: string,
  agent?: Agent,
  argumentsValue: Record<string, unknown> = {},
): Promise<ToolExecutionResult> {
  return executeToolFixture(harness.ctx, {
    signal: new AbortController().signal,
    callId: brandString<ToolCallId>(`call-${Math.random()}`),
    name,
    arguments: argumentsValue,
    ...agent === undefined ? {} : { agent },
  })
}

/** The stable refusal code a failed tool result carries. */
function refusalCode(result: ToolExecutionResult): string | undefined {
  return result.isError ? result.error.info?.code : undefined
}

/** Model-visible text of one settled tool result. */
function textOf(result: ToolExecutionResult): string {
  const [block] = result.content
  if (block?.type !== 'text') throw new Error('expected a text tool result')
  return block.text
}

describe('mission_execute execution', () => {
  it('starts one executor per application from the lead Session', async () => {
    const harness = await open()
    const mission = await staged(harness)

    const result = await call(harness, 'mission_execute', agentOf(harness, mission.lead))

    expect(result.isError).toBe(false)
    expect(textOf(result)).toContain('Started 2 executor Session(s)')
    expect(harness.readRecord(mission.id).phase).toBe('execution')
    const definition = harness.ctx.tools.get('mission_execute')
    expect(definition?.presentCall?.({})).toMatchObject({ title: 'Execute: start executors' })
  }, 120_000)

  it('refuses a second start once the executors already ran', async () => {
    const harness = await open()
    const mission = await executing(harness)

    const result = await call(harness, 'mission_execute', agentOf(harness, mission.lead))

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('MISSION_EXECUTE_CLOSED')
  }, 120_000)

  it('refuses a call without an owning Agent', async () => {
    const harness = await open()
    await staged(harness)

    const result = await call(harness, 'mission_execute')

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('TOOL_CONTEXT_UNAVAILABLE')
  }, 120_000)
})

describe('mission_ready execution', () => {
  it('records the pass of the calling executor and reports the ready tickets', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    const alpha = executorOf(mission.detail, 'alpha')

    const result = await call(harness, 'mission_ready', agentOf(harness, alpha.session),
      { tests: ['alpha suite — 12 passed'] })

    expect(result.isError).toBe(false)
    expect(textOf(result)).toContain('application "alpha"')
    expect(harness.readRecord(mission.id).passes?.map(pass => pass.application)).toEqual(['alpha'])
    const definition = harness.ctx.tools.get('mission_ready')
    expect(definition?.presentCall?.({ tests: ['alpha suite — 12 passed'] })).toMatchObject({
      title: 'Ready: 1 test line(s)',
    })
  }, 120_000)

  it('refuses a call without an owning Agent', async () => {
    const harness = await open()
    await executing(harness)

    const result = await call(harness, 'mission_ready', undefined, { tests: ['alpha suite — 12 passed'] })

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('TOOL_CONTEXT_UNAVAILABLE')
  }, 120_000)
})

describe('mission_merge execution', () => {
  it('merges the accepted branches in edge order and reports the closed Mission', async () => {
    const harness = await open()
    const mission = await executing(harness)
    await commitOn(mission.detail, 'alpha', 'alpha.txt', 'alpha ships\n')
    await commitOn(mission.detail, 'beta', 'beta.txt', 'beta ships\n')
    await acceptBoth(harness, mission)

    const result = await call(harness, 'mission_merge', agentOf(harness, mission.lead))

    expect(result.isError).toBe(false)
    expect(textOf(result)).toContain('Merged 2 application branch(es)')
    expect(harness.readRecord(mission.id).phase).toBe('closed')
    const definition = harness.ctx.tools.get('mission_merge')
    expect(definition?.presentCall?.({})).toMatchObject({ title: 'Merge: applications by edge order' })
  }, 120_000)

  it('reports the application a conflict stopped the merge at', async () => {
    const harness = await open()
    const mission = await executing(harness)
    const alpha = executorOf(mission.detail, 'alpha')
    await writeFile(join(alpha.worktree, 'tracked.txt'), 'alpha wins\n')
    await git(alpha.worktree, 'commit', '-am', 'alpha edits the shared file')
    const beta = executorOf(mission.detail, 'beta')
    await writeFile(join(beta.worktree, 'tracked.txt'), 'beta wins\n')
    await git(beta.worktree, 'commit', '-am', 'beta edits the shared file')
    await acceptBoth(harness, mission)

    const result = await call(harness, 'mission_merge', agentOf(harness, mission.lead))

    expect(result.isError).toBe(false)
    const text = textOf(result)
    expect(text).toContain('stopped at application "beta"')
    expect(text).toContain('tracked.txt')
    expect(harness.readRecord(mission.id).phase).toBe('design')
  }, 120_000)

  it('refuses a call without an owning Agent', async () => {
    const harness = await open()
    await executing(harness)

    const result = await call(harness, 'mission_merge')

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('TOOL_CONTEXT_UNAVAILABLE')
  }, 120_000)
})
