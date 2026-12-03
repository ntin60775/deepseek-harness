/**
 * Acceptance K2.2/K2.3 at the tool boundary: the model-facing `mission_preflight` tool through the real tool pipeline: a
 * valid applicable call records the verdict, a foreign Session and an invalid
 * payload come back as error results carrying stable refusal codes, and the
 * tool refuses to run without an owning Agent.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import { preflightFromArgs } from '../src/index.ts'
import type { MissionId } from '../src/index.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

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

/** Create one Mission and return its identity and architect Agent. */
async function createMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; agent: Agent }> {
  const summary = await harness.service.remoteCreate({ title: 'Tool mission', task: 'Record a preflight verdict.' })
  const sessionId = harness.readRecord(summary.id).sessions.architect
  if (sessionId === undefined) throw new Error('expected the created Mission to own an architect Session')
  const agent = harness.ctx.agents.get(brandString<SessionId>(sessionId))
  if (agent === undefined) throw new Error('expected the architect Agent to be live')
  return { id: summary.id, agent }
}

/** Arguments of one valid applicable verdict. */
const APPLICABLE_ARGS = {
  verdict: 'applicable',
  applications: [{
    application: 'alpha',
    entryPoints: ['src/tool.ts'],
    result: 'the mission_preflight tool records the verdict',
  }],
}

/** Run one tool call through the shared pipeline. */
async function call(
  harness: MissionHarness,
  argumentsValue: unknown,
  agent?: Agent,
): Promise<ToolExecutionResult> {
  return executeToolFixture(harness.ctx, {
    signal: new AbortController().signal,
    callId: brandString<ToolCallId>(`call-${Math.random()}`),
    name: 'mission_preflight',
    arguments: argumentsValue,
    ...agent === undefined ? {} : { agent },
  })
}

/** The stable refusal code a failed tool result carries. */
function refusalCode(result: ToolExecutionResult): string | undefined {
  return result.isError ? result.error.info?.code : undefined
}

describe('mission_preflight registration', () => {
  it('registers the verdict tool under its model-facing name', async () => {
    const harness = await open()
    const definition = harness.ctx.tools.get('mission_preflight')
    if (definition === undefined) throw new Error('expected the Mission service to register mission_preflight')
    expect(definition.name).toBe('mission_preflight')
    expect(definition.description).toContain('Record the preflight verdict')
  })

  it('presents the verdict as a generic preflight card', async () => {
    const harness = await open()
    const definition = harness.ctx.tools.get('mission_preflight')
    if (definition === undefined) throw new Error('expected the Mission service to register mission_preflight')

    expect(definition.presentCall?.(APPLICABLE_ARGS)).toEqual({
      card: 'generic',
      title: 'Preflight: applicable',
      kind: 'other',
      rawInput: APPLICABLE_ARGS,
    })
  })
})

describe('mission_preflight execution', () => {
  it('records an applicable verdict and reports the mission, verdict, and phase', async () => {
    const harness = await open()
    const { id, agent } = await createMission(harness)

    const result = await call(harness, APPLICABLE_ARGS, agent)

    expect(result.isError).toBe(false)
    expect(result.value).toEqual({ missionId: id, verdict: 'applicable', phase: 'design' })
    expect(harness.readRecord(id).preflight).toEqual({
      verdict: 'applicable',
      applications: [{
        application: 'alpha',
        entryPoints: ['src/tool.ts'],
        result: 'the mission_preflight tool records the verdict',
      }],
    })
    const [block] = result.content
    if (block?.type !== 'text') throw new Error('expected a text tool result')
    expect(block.text).toContain(id)
    expect(block.text).toContain('design')
  })

  it('records a not-applicable verdict and reports the design phase', async () => {
    const harness = await open()
    const { id, agent } = await createMission(harness)

    const result = await call(harness, {
      verdict: 'not_applicable',
      reason: '  the task is not software development ',
    }, agent)

    expect(result.isError).toBe(false)
    expect(result.value).toEqual({ missionId: id, verdict: 'not_applicable', phase: 'design' })
    const record = harness.readRecord(id)
    expect(record.phase).toBe('design')
    expect(record.preflight).toEqual({
      verdict: 'not_applicable',
      reason: 'the task is not software development',
    })
  })

  it('returns an error result naming MISSION_PREFLIGHT_FOREIGN_SESSION for another Agent', async () => {
    const harness = await open()
    const { id } = await createMission(harness)
    const foreign = await harness.ctx.agents.create({
      sessionId: brandString<SessionId>('session-foreign'),
      meta: { cwd: harness.repository },
    })

    const result = await call(harness, APPLICABLE_ARGS, foreign.agent)

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('MISSION_PREFLIGHT_FOREIGN_SESSION')
    expect(harness.readRecord(id).preflight).toBeUndefined()
  })

  it('returns an error result naming MISSION_PREFLIGHT_INVALID for an invalid payload', async () => {
    const harness = await open()
    const { id, agent } = await createMission(harness)

    const result = await call(harness, { verdict: 'applicable', applications: [] }, agent)

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('MISSION_PREFLIGHT_INVALID')
    expect(harness.readRecord(id).preflight).toBeUndefined()
  })

  it('returns an error result when no Agent owns the call', async () => {
    const harness = await open()

    const result = await call(harness, APPLICABLE_ARGS)

    expect(result.isError).toBe(true)
    expect(refusalCode(result)).toBe('TOOL_CONTEXT_UNAVAILABLE')
  })
})

describe('preflightFromArgs', () => {
  it('defaults an omitted reason to an empty string', () => {
    expect(preflightFromArgs({ verdict: 'not_applicable' })).toEqual({
      verdict: 'not_applicable',
      reason: '',
    })
  })

  it('defaults omitted applications to an empty list', () => {
    expect(preflightFromArgs({ verdict: 'applicable' })).toEqual({
      verdict: 'applicable',
      applications: [],
    })
  })

  it('copies the applicable applications and their entry points', () => {
    const entryPoints = ['src/tool.ts']
    const applications = [{ application: 'alpha', entryPoints, result: 'alpha records verdicts' }]

    const verdict = preflightFromArgs({ verdict: 'applicable', applications })

    expect(verdict).toEqual({
      verdict: 'applicable',
      applications: [{ application: 'alpha', entryPoints: ['src/tool.ts'], result: 'alpha records verdicts' }],
    })
    if (verdict.verdict !== 'applicable') throw new Error('expected an applicable verdict')
    const [entry] = verdict.applications
    expect(entry?.entryPoints).not.toBe(entryPoints)
    expect(entry?.entryPoints).toEqual(entryPoints)
  })
})

describe('mission_ready and mission_merge tools', () => {
  /** Run one named tool call through the shared pipeline. */
  async function callNamed(
    harness: MissionHarness,
    name: string,
    argumentsValue: unknown,
    agent?: Agent,
  ): Promise<ToolExecutionResult> {
    return executeToolFixture(harness.ctx, {
      signal: new AbortController().signal,
      callId: brandString<ToolCallId>(`call-${Math.random()}`),
      name,
      arguments: argumentsValue,
      ...agent === undefined ? {} : { agent },
    })
  }

  it('registers the readiness signal and the merge under their model-facing names', async () => {
    const harness = await open()

    expect(harness.ctx.tools.get('mission_ready')?.description).toContain('Record the pass of this executor')
    expect(harness.ctx.tools.get('mission_merge')?.description).toContain('Merge the accepted application branches')
    expect(harness.ctx.tools.get('mission_ready')?.presentCall?.({ tests: ['suite — ok'] }))
      .toMatchObject({ card: 'generic', title: 'Ready: 1 test line(s)' })
    expect(harness.ctx.tools.get('mission_merge')?.presentCall?.({}))
      .toMatchObject({ card: 'generic', title: 'Merge: applications by edge order' })
  })

  it('refuses both calls when no Agent owns them', async () => {
    const harness = await open()

    const ready = await callNamed(harness, 'mission_ready', { tests: ['suite — ok'] })
    const merge = await callNamed(harness, 'mission_merge', {})

    expect(ready.isError).toBe(true)
    expect(ready.isError ? ready.error.info?.code : undefined).toBe('TOOL_CONTEXT_UNAVAILABLE')
    expect(merge.isError).toBe(true)
    expect(merge.isError ? merge.error.info?.code : undefined).toBe('TOOL_CONTEXT_UNAVAILABLE')
  })
})
