/**
 * Ticket 04 — slicing: the lead records one vertical ticket slice per
 * application with demo paths and cross-application blockers, the operator
 * accepts each ticket, the prompt names the unit checks and the commit-before-
 * executors rule, and every invalid slice is refused with a stable code.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import {
  SLICE_CLOSED, SLICE_FOREIGN_SESSION, SLICE_INVALID, SLICE_WRONG_PHASE, type SliceTicketInput,
} from '../src/slice.ts'
import { leadPrompt } from '../src/prompt.ts'
import type { MissionId, MissionPreflight } from '../src/types.ts'
import type { MissionRecord } from '../src/spec.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

/** One applicable verdict naming both registered applications. */
const APPLICABLE: MissionPreflight = {
  verdict: 'applicable',
  applications: [
    { application: 'alpha', entryPoints: ['src/alpha.ts'], result: 'alpha serves the slice' },
    { application: 'beta', entryPoints: ['src/beta.ts'], result: 'beta serves the slice' },
  ],
}

/** One valid cross-application slice in submission order. */
const SLICE: readonly SliceTicketInput[] = [
  {
    id: '01-alpha',
    title: 'Alpha domain',
    application: 'alpha',
    demoPath: 'create an alpha record',
  },
  {
    id: '02-beta',
    title: 'Beta page',
    application: 'beta',
    demoPath: 'open the beta page',
    blockers: ['01-alpha'],
  },
]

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

/** Create a Mission, confirm the design gate, and start its lead. */
async function createLeadMission(
  harness: MissionHarness,
): Promise<{ id: MissionId; architect: SessionId; lead: SessionId }> {
  const summary = await harness.service.remoteCreate({ title: 'Slice mission', task: 'Slice the design.' })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the created Mission to own an architect Session')
  const architectId = brandString<SessionId>(architect)
  await harness.service.recordPreflight(architectId, APPLICABLE)
  await harness.service.remoteConfirmDesign(summary.id)
  const handover = await harness.service.handover(architectId)
  return { id: summary.id, architect: architectId, lead: handover.leadSession }
}

/** A schema-valid record with the given write time and overrides. */
function seededRecord(updatedAt: number, overrides: Partial<MissionRecord> = {}): MissionRecord {
  return {
    title: 'Seeded mission',
    task: 'Seeded task',
    phase: 'design',
    applications: [],
    tickets: [],
    sessions: {},
    applicationBranches: {},
    marks: {},
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  }
}

/** Seed one record through the durable domain. */
async function seedRecord(harness: MissionHarness, id: MissionId, record: MissionRecord): Promise<void> {
  const domain = harness.ctx.storageDomain.get('mission')
  if (domain === undefined) throw new Error('mission domain is not open')
  await domain.table('missions').put(id, record)
}

/** Live Agent of one Session, narrowed from the optional lookup. */
function agentOf(harness: MissionHarness, sessionId: SessionId): Agent {
  const agent = harness.ctx.agents.get(sessionId)
  if (agent === undefined) throw new Error(`expected Session ${sessionId} to be live`)
  return agent
}

/** Run the slice tool through the shared pipeline. */
async function callTool(
  harness: MissionHarness,
  args: unknown,
  agent?: Agent,
): Promise<ToolExecutionResult> {
  return executeToolFixture(harness.ctx, {
    signal: new AbortController().signal,
    callId: brandString<ToolCallId>(`call-${Math.random()}`),
    name: 'mission_slice',
    arguments: args,
    ...agent === undefined ? {} : { agent },
  })
}

/** Run one slice and return its rejection. */
async function sliceRejection(
  harness: MissionHarness,
  lead: SessionId,
  tickets: readonly SliceTicketInput[],
): Promise<{ code?: string; message?: string }> {
  return harness.service.slice(lead, tickets).then(() => ({}), (error: unknown) => error as { code?: string; message?: string })
}

describe('К4.1 slicing records the operator-accepted ticket rows', () => {
  it('stores the slice in submitted order with demo paths and blockers', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)

    const detail = await harness.service.slice(lead, SLICE)

    expect(detail.phase).toBe('slicing')
    expect(detail.tickets).toEqual([
      {
        id: '01-alpha',
        title: 'Alpha domain',
        application: 'alpha',
        demoPath: 'create an alpha record',
        accepted: false,
        status: 'pending',
        blockers: [],
      },
      {
        id: '02-beta',
        title: 'Beta page',
        application: 'beta',
        demoPath: 'open the beta page',
        accepted: false,
        status: 'pending',
        blockers: ['01-alpha'],
      },
    ])
    const record = harness.readRecord(id)
    expect(record.phase).toBe('slicing')
    expect(record.tickets).toEqual(detail.tickets)
  })

  it('accepts one ticket, leaves the others pending, and repeats idempotently', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)
    await harness.service.slice(lead, SLICE)

    const accepted = await harness.service.remoteAcceptTicket({ id, ticket: '02-beta' })

    expect(accepted.tickets.map(ticket => [ticket.id, ticket.accepted])).toEqual([
      ['01-alpha', false],
      ['02-beta', true],
    ])
    const stored = harness.readRecord(id).tickets
    expect(stored.map(ticket => ticket.accepted)).toEqual([false, true])

    const again = await harness.service.remoteAcceptTicket({ id, ticket: '02-beta' })
    expect(again.tickets.map(ticket => ticket.accepted)).toEqual([false, true])
    expect(again.tickets).toEqual(accepted.tickets)
  })
})

describe('К4.2–К4.4 lead prompt names the unit checks and commit rule', () => {
  it('names the slice tool, per-application rule, both artifacts, and the commit before executors', () => {
    const prompt = leadPrompt('Slice the design.', [], [])

    expect(prompt).toContain('mission_slice')
    expect(prompt).toContain('Tickets inside one application run sequentially')
    expect(prompt).toContain('blockers` naming tickets in other applications')
    expect(prompt).toContain('tickets/<slug>/00-obligations.md')
    expect(prompt).toContain('tickets/<slug>/00-logic-report.md')
    expect(prompt).toContain('validate_criteria.py --check')
    expect(prompt).toContain('logika')
    expect(prompt).toContain('committed to the mission branch')
    expect(prompt).toContain('operator accepts every ticket')
  })
})

describe('mission_slice tool', () => {
  it('records the slice through the pipeline and reports the ticket count', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)
    const definition = harness.ctx.tools.get('mission_slice')
    if (definition === undefined) throw new Error('expected the Mission service to register mission_slice')

    const result = await callTool(harness, { tickets: SLICE }, agentOf(harness, lead))

    expect(result.isError).toBe(false)
    expect(result.value).toMatchObject({ missionId: id, phase: 'slicing', tickets: 2 })
    expect(harness.readRecord(id).tickets).toHaveLength(2)
    expect(definition.presentCall?.({ tickets: SLICE }))
      .toMatchObject({ card: 'generic', title: 'Slice: 2 ticket(s)' })
  })

  it('returns an error result when no Agent owns the call', async () => {
    const harness = await open()

    const result = await callTool(harness, { tickets: SLICE })

    expect(result.isError).toBe(true)
    expect(result.isError ? result.error.info?.code : undefined).toBe('TOOL_CONTEXT_UNAVAILABLE')
  })

  it('releases the slice tool when the service fiber is disposed', async () => {
    const harness = await open()
    const tools = harness.ctx.tools
    expect(tools.get('mission_slice')).toBeDefined()

    await harness.ctx.fiber.dispose()

    expect(() => tools.get('mission_slice')).toThrow(/tool registry is unavailable/i)
  })
})

describe('Mission slice refusals', () => {
  it('rejects a Session that is not the Mission lead', async () => {
    const harness = await open()
    await createLeadMission(harness)

    const rejection = await sliceRejection(harness, brandString<SessionId>('session-foreign'), SLICE)

    expect(rejection.code).toBe(SLICE_FOREIGN_SESSION)
  })

  it('rejects a slice recorded before the critic gate', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-design-phase')
    await seedRecord(harness, id, seededRecord(1_000, {
      phase: 'design',
      sessions: { lead: brandString<SessionId>('session-seeded-lead') },
    }))

    const rejection = await sliceRejection(harness, brandString<SessionId>('session-seeded-lead'), SLICE)

    expect(rejection.code).toBe(SLICE_WRONG_PHASE)
  })

  it('rejects a second slice when one is already recorded', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-already-sliced')
    const ticket = {
      id: '01-alpha', title: 'Alpha', application: 'alpha', demoPath: 'probe alpha',
      accepted: false, status: 'pending' as const, blockers: [],
    }
    await seedRecord(harness, id, seededRecord(1_000, {
      phase: 'gates',
      tickets: [ticket],
      sessions: { lead: brandString<SessionId>('session-seeded-lead-2') },
    }))

    const rejection = await sliceRejection(harness, brandString<SessionId>('session-seeded-lead-2'), SLICE)

    expect(rejection.code).toBe(SLICE_CLOSED)
  })

  const INVALID_CASES: readonly { name: string; tickets: readonly SliceTicketInput[]; message: string }[] = [
    { name: 'an empty slice', tickets: [], message: 'at least one ticket' },
    {
      name: 'a duplicated ticket id',
      tickets: [
        { id: '01', title: 'A', application: 'alpha', demoPath: 'a' },
        { id: '01', title: 'B', application: 'beta', demoPath: 'b' },
      ],
      message: 'appears twice',
    },
    {
      name: 'an application outside the registry',
      tickets: [{ id: '01', title: 'A', application: 'gamma', demoPath: 'a' }],
      message: 'is not in the Mission registry',
    },
    {
      name: 'an unknown blocker',
      tickets: [{ id: '01', title: 'A', application: 'alpha', demoPath: 'a', blockers: ['99'] }],
      message: 'waits for unknown ticket',
    },
    {
      name: 'a self blocker',
      tickets: [{ id: '01', title: 'A', application: 'alpha', demoPath: 'a', blockers: ['01'] }],
      message: 'waits for itself',
    },
    {
      name: 'a blocker inside the same application',
      tickets: [
        { id: '01', title: 'A', application: 'alpha', demoPath: 'a' },
        { id: '02', title: 'B', application: 'alpha', demoPath: 'b', blockers: ['01'] },
      ],
      message: 'same application',
    },
    {
      name: 'a two-ticket blocker cycle',
      tickets: [
        { id: '01', title: 'A', application: 'alpha', demoPath: 'a', blockers: ['02'] },
        { id: '02', title: 'B', application: 'beta', demoPath: 'b', blockers: ['01'] },
      ],
      message: 'blocker cycle',
    },
    {
      name: 'a blank ticket title',
      tickets: [{ id: '01', title: '   ', application: 'alpha', demoPath: 'a' }],
      message: 'non-empty id, title, and demo path',
    },
    {
      name: 'a blank demo path',
      tickets: [{ id: '01', title: 'A', application: 'alpha', demoPath: '\t ' }],
      message: 'non-empty id, title, and demo path',
    },
  ]

  for (const invalid of INVALID_CASES) {
    it(`rejects ${invalid.name} with MISSION_SLICE_INVALID`, async () => {
      const harness = await open()
      const { id, lead } = await createLeadMission(harness)

      const rejection = await sliceRejection(harness, lead, invalid.tickets)

      expect(rejection.code).toBe(SLICE_INVALID)
      expect(rejection.message).toContain(invalid.message)
      const record = harness.readRecord(id)
      expect(record.phase).toBe('gates')
      expect(record.tickets).toEqual([])
    })
  }

  it('rejects acceptance of an unknown ticket and an unknown Mission', async () => {
    const harness = await open()
    const { id, lead } = await createLeadMission(harness)
    await harness.service.slice(lead, SLICE)

    await expect(harness.service.remoteAcceptTicket({ id, ticket: '99-missing' })).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/ticket-not-found',
      details: { missionId: id, ticket: '99-missing' },
    })
    await expect(harness.service.remoteAcceptTicket({
      id: brandString<MissionId>('mission-unknown'),
      ticket: '01-alpha',
    })).rejects.toMatchObject({
      name: 'RemoteError',
      code: 'mission/not-found',
    })
  })
})
