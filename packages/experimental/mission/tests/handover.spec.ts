/**
 * Ticket 03 — design gates: the architect prompt requires the `logika` gate
 * artifact, the accepted handover starts one lead Session on the configured
 * lead route with the three critic routes and the gate-record instructions, and
 * a second critic run starts only on the operator's recorded decision.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import {
  HANDOVER_CLOSED, HANDOVER_FOREIGN_SESSION, HANDOVER_INVALID, HANDOVER_WRONG_PHASE,
} from '../src/handover.ts'
import { architectPrompt } from '../src/prompt.ts'
import type { MissionConfigValues } from '../src/config.ts'
import type { MissionApplication, MissionId, MissionPreflight } from '../src/types.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

/** Registry the direct prompt test renders. */
const APPLICATIONS: readonly MissionApplication[] = [
  { name: 'alpha', path: '/repo/alpha' },
  { name: 'beta', path: '/repo/beta', preset: 'ship' },
]

/** One applicable verdict naming the alpha application. */
const APPLICABLE: MissionPreflight = {
  verdict: 'applicable',
  applications: [{
    application: 'alpha',
    entryPoints: ['src/index.ts'],
    result: 'the alpha host service records the design gate',
  }],
}

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(configure?: (base: MissionConfigValues) => MissionConfigValues): Promise<MissionHarness> {
  const harness = await missionHarness(configure === undefined ? {} : { configure })
  active.push(harness)
  return harness
}

/** Create one Mission, record an applicable verdict, and confirm the plan gate. */
async function createGatedMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; architect: SessionId }> {
  const summary = await harness.service.remoteCreate({ title: 'Design gate mission', task: 'Run the design gates.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
  const architectId = brandString<SessionId>(architect)
  await harness.service.recordPreflight(architectId, APPLICABLE)
  await harness.service.remoteConfirmDesign(summary.id)
  return { id: summary.id, architect: architectId }
}

/** Live Agent of one Session, narrowed from the optional lookup. */
function agentOf(harness: MissionHarness, sessionId: SessionId): Agent {
  const agent = harness.ctx.agents.get(sessionId)
  if (agent === undefined) throw new Error(`expected Session ${sessionId} to be live`)
  return agent
}

/** Text of the first user message one role Session received. */
async function firstPrompt(harness: MissionHarness, sessionId: SessionId): Promise<string> {
  const events = await harness.sessionEvents(sessionId)
  const message = events.find((event: SessionEvent) => event.type === 'user/message')
  if (message === undefined || message.type !== 'user/message') throw new Error('expected a user message')
  return message.data.content.map(part => part.type === 'text' ? part.text : '').join('\n')
}

/** Occurrences of one exact substring. */
function countOf(text: string, needle: string): number {
  return text.split(needle).length - 1
}

/** Run one tool call through the shared pipeline. */
async function callTool(
  harness: MissionHarness,
  args: unknown,
  agent?: Agent,
): Promise<ToolExecutionResult> {
  return executeToolFixture(harness.ctx, {
    signal: new AbortController().signal,
    callId: brandString<ToolCallId>(`call-${Math.random()}`),
    name: 'mission_handover',
    arguments: args,
    ...agent === undefined ? {} : { agent },
  })
}

describe('К3.1 architect prompt requires the logika gate artifact', () => {
  it('names the logika skill, the logic spec path, and its four sections', () => {
    const prompt = architectPrompt('Add the design gate.', APPLICATIONS)

    expect(prompt).toContain('logika')
    expect(prompt).toContain('tickets/<slug>/00-logic-spec.md')
    expect(prompt).toContain('run')
    expect(prompt).toContain('findings')
    expect(prompt).toContain('triage')
    expect(prompt).toContain('verdict')
    expect(prompt).toContain('mission_handover')
    expect(prompt).toContain('operatorDecision')
  })
})

describe('К3.2 handover starts one lead Session on the configured route', () => {
  it('pins the lead route, delivers the critic routes, and stores the lead Session', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    expect(harness.liveSessions()).toHaveLength(1)

    const result = await harness.service.handover(architect)

    expect(result).toMatchObject({ id, phase: 'gates' })
    const sessions = harness.liveSessions()
    expect(sessions).toHaveLength(2)
    expect(sessions.filter(session => session.id === result.leadSession)).toHaveLength(1)
    const lead = harness.ctx.sessions.get(result.leadSession)
    if (lead === undefined) throw new Error('expected the lead Session to be live')
    expect(lead.header.cwd).toBe(harness.repository)

    const selections = (await harness.sessionEvents(result.leadSession))
      .filter(event => event.type === 'model/selection')
    expect(selections).toHaveLength(1)
    expect(selections[0]?.data).toEqual({
      provider: 'test-provider',
      model: 'lead',
      reasoningEffort: 'high',
    })
    expect(selections[0]?.data).toEqual(harness.config.roles.lead)

    const prompt = await firstPrompt(harness, result.leadSession)
    for (const route of harness.config.validationPool) {
      const rendered = `${route.provider}/${route.model} (${route.reasoningEffort})`
      expect(countOf(prompt, rendered)).toBe(1)
    }
    expect(prompt).toContain('The `critic` skill writes the consilium records to `tickets/<slug>/00-consilium/*`')
    expect(prompt).toContain('you write the gate record `tickets/<slug>/00-projection-report.md` yourself')
    expect(prompt).toContain('critic')

    const record = harness.readRecord(id)
    expect(record.sessions.lead).toBe(result.leadSession)
    expect(record.phase).toBe('gates')
    expect(record.criticDecision).toBeUndefined()
  })

  it('renders a critic route without a reasoning effort', async () => {
    const harness = await open(base => ({
      repository: base.repository,
      applications: base.applications,
      roles: base.roles,
      executor: base.executor,
      validationPool: [
        { provider: 'test-provider', model: 'validation-1' },
        { provider: 'test-provider', model: 'validation-2', reasoningEffort: 'high' },
        { provider: 'test-provider', model: 'validation-3', reasoningEffort: 'high' },
      ],
    }))
    const { architect } = await createGatedMission(harness)

    const result = await harness.service.handover(architect)

    const prompt = await firstPrompt(harness, result.leadSession)
    expect(countOf(prompt, '- test-provider/validation-1\n')).toBe(1)
    expect(prompt).not.toContain('test-provider/validation-1 (')
  })
})

describe('К3.3 a second critic run needs the operator decision', () => {
  it('refuses a second handover without a decision and keeps the lead Session', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    const first = await harness.service.handover(architect)

    const failure = await harness.service.handover(architect).then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({ code: HANDOVER_CLOSED })
    expect(harness.liveSessions()).toHaveLength(2)
    expect(harness.readRecord(id).sessions.lead).toBe(first.leadSession)
  })

  it('starts a second lead Session and records the operator decision', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    const first = await harness.service.handover(architect)

    const second = await harness.service.handover(architect, '  approve a second critic run  ')

    expect(second.leadSession).not.toBe(first.leadSession)
    expect(harness.liveSessions()).toHaveLength(3)
    const record = harness.readRecord(id)
    expect(record.sessions.lead).toBe(second.leadSession)
    expect(record.criticDecision).toBe('approve a second critic run')
    const prompt = await firstPrompt(harness, second.leadSession)
    expect(prompt).toContain('# Operator decision for a second run')
    expect(prompt).toContain('approve a second critic run')
  })
})

describe('Mission handover refusals', () => {
  it('rejects a Session that is not the Mission architect', async () => {
    const harness = await open()
    await createGatedMission(harness)

    const failure = await harness.service.handover(brandString<SessionId>('session-foreign'))
      .then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({ code: HANDOVER_FOREIGN_SESSION })
    expect(harness.liveSessions()).toHaveLength(1)
  })

  it('rejects a handover before the plan gate confirmed the design', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'Design mission', task: 'Wait for the gate.' })
    const architect = harness.readRecord(summary.id).sessions.architect
    if (architect === undefined) throw new Error('expected an architect Session')

    const failure = await harness.service.handover(brandString<SessionId>(architect))
      .then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({ code: HANDOVER_WRONG_PHASE })
    expect(harness.liveSessions()).toHaveLength(1)
    expect(harness.readRecord(summary.id).sessions.lead).toBeUndefined()
  })

  it('rejects a blank operator decision before starting any Session', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)

    const failure = await harness.service.handover(architect, '   ')
      .then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({ code: HANDOVER_INVALID })
    expect(harness.liveSessions()).toHaveLength(1)
    expect(harness.readRecord(id).sessions.lead).toBeUndefined()
  })

  it('reports a failed lead Session creation as mission/session-failed without a record write', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    vi.spyOn(harness.sessionController, 'create').mockRejectedValueOnce(new Error('lead store offline'))

    await expect(harness.service.handover(architect)).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/session-failed',
      details: { reason: 'lead store offline' },
    })
    expect(harness.readRecord(id).sessions.lead).toBeUndefined()
    expect(harness.liveSessions()).toHaveLength(1)
  })

  it('removes the started lead Session when the prompt flush is not acknowledged', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    vi.spyOn(harness.ctx.sessions, 'flush').mockResolvedValueOnce(false)
    const remove = vi.spyOn(harness.sessionController, 'delete')

    const failure = await harness.service.handover(architect)
      .then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ name: 'RemoteError', code: 'mission/session-failed' })
    expect(String(failure)).toContain('did not acknowledge the durable flush')

    const [deletion] = remove.mock.calls
    const leadSession = deletion?.[0]?.sessionId
    if (leadSession === undefined) throw new Error('expected the failed lead Session to be deleted')
    expect(harness.ctx.sessions.get(leadSession)).toBeUndefined()
    expect(harness.liveSessions().map(session => session.id)).not.toContain(leadSession)
    expect(harness.liveSessions()).toHaveLength(1)
    expect(harness.readRecord(id).sessions.lead).toBeUndefined()
  })

  it('reports a lead Session that could not be removed after the failed flush', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    vi.spyOn(harness.ctx.sessions, 'flush').mockResolvedValueOnce(false)
    vi.spyOn(harness.sessionController, 'delete').mockRejectedValueOnce(new Error('session is locked'))
    const warn = vi.spyOn(harness.ctx.logger, 'warn')

    const failure = await harness.service.handover(architect)
      .then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({ name: 'RemoteError', code: 'mission/session-failed' })
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('could not be removed: session is locked'),
    )
    expect(harness.liveSessions()).toHaveLength(2)
    expect(harness.readRecord(id).sessions.lead).toBeUndefined()
  })

  it('refuses an operator decision on the first handover without starting a Session', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)

    const failure = await harness.service.handover(architect, 'start the second run')
      .then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({ code: HANDOVER_INVALID })
    expect(String(failure)).toContain('the first handover takes no operator decision')
    expect(harness.liveSessions()).toHaveLength(1)
    const record = harness.readRecord(id)
    expect(record.sessions.lead).toBeUndefined()
    expect(record.criticDecision).toBeUndefined()
  })
})

describe('Mission handover record write failure', () => {
  it('removes the started lead Session when the record write fails', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    const remove = vi.spyOn(harness.sessionController, 'delete')
    harness.pool.failNextWrites = 1

    const failure = await harness.service.handover(architect)
      .then(() => undefined, (error: unknown) => error)

    expect(String(failure)).toContain('injected write failure')
    const [deletion] = remove.mock.calls
    const leadSession = deletion?.[0]?.sessionId
    if (leadSession === undefined) throw new Error('expected the unrecorded lead Session to be deleted')
    expect(harness.ctx.sessions.get(leadSession)).toBeUndefined()
    expect(harness.liveSessions().map(session => session.id)).not.toContain(leadSession)
    expect(harness.liveSessions()).toHaveLength(1)
    expect(harness.readRecord(id).sessions.lead).toBeUndefined()
  })

  it('reports a lead Session that could not be removed after the failed record write', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    vi.spyOn(harness.sessionController, 'delete').mockRejectedValueOnce(new Error('session is locked'))
    const warn = vi.spyOn(harness.ctx.logger, 'warn')
    harness.pool.failNextWrites = 1

    const failure = await harness.service.handover(architect)
      .then(() => undefined, (error: unknown) => error)

    expect(String(failure)).toContain('injected write failure')
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('could not be removed: session is locked'),
    )
    expect(harness.liveSessions()).toHaveLength(2)
    expect(harness.readRecord(id).sessions.lead).toBeUndefined()
  })
})

describe('mission_handover tool', () => {
  it('releases both mission tools when the service fiber is disposed', async () => {
    const harness = await open()
    const tools = harness.ctx.tools
    expect(tools.get('mission_preflight')).toBeDefined()
    expect(tools.get('mission_handover')).toBeDefined()

    await harness.ctx.fiber.dispose()

    expect(() => tools.get('mission_preflight')).toThrow(/tool registry is unavailable/i)
    expect(() => tools.get('mission_handover')).toThrow(/tool registry is unavailable/i)
  })

  it('registers the tool and reports the started lead Session', async () => {
    const harness = await open()
    const { id, architect } = await createGatedMission(harness)
    const definition = harness.ctx.tools.get('mission_handover')
    if (definition === undefined) throw new Error('expected the Mission service to register mission_handover')

    const result = await callTool(harness, {}, agentOf(harness, architect))

    expect(result.isError).toBe(false)
    const value = result.value as { missionId: string; leadSession: string; phase: string }
    expect(value).toMatchObject({ missionId: id, phase: 'gates' })
    expect(harness.readRecord(id).sessions.lead).toBe(value.leadSession)
    expect(definition.presentCall?.({})).toMatchObject({ card: 'generic', title: 'Handover: start lead' })
    expect(definition.presentCall?.({ operatorDecision: 'go' }))
      .toMatchObject({ title: 'Handover: second critic run' })
  })

  it('returns an error result when no Agent owns the call', async () => {
    const harness = await open()

    const result = await callTool(harness, {})

    expect(result.isError).toBe(true)
    expect(result.isError ? result.error.info?.code : undefined).toBe('TOOL_CONTEXT_UNAVAILABLE')
  })
})
