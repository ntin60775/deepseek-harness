/**
 * Model-facing mission tools: the architect's preflight verdict and handover,
 * and the lead's slice and executor start.
 * @module @deepseek-ai/dsh-mission/src/tool
 */

import type { SessionId } from '@deepseek-ai/dsh-session'
import { ToolContextUnavailableError, defineTool } from '@deepseek-ai/dsh-tools'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { SliceTicketInput } from './slice.ts'
import type { MissionDetail, MissionHandoverResult, MissionPreflight, MissionSummary } from './types.ts'
import { EXECUTE_TOOL_NAME, HANDOVER_TOOL_NAME, PREFLIGHT_TOOL_NAME, SLICE_TOOL_NAME } from './prompt.ts'

/** Model-facing description of the verdict tool. */
const DESCRIPTION = [
  'Record the preflight verdict for this mission before any design work.',
  'applicable: name at least one registered application, its concrete entry points, and the verifiable result.',
  'not_applicable: give the reason — not software development, no registered application affected, or no verifiable result.',
  'Call this tool exactly once per mission.',
].join(' ')

/** Tool arguments as the model supplies them. */
interface PreflightArgs {
  readonly verdict: 'applicable' | 'not_applicable'
  readonly applications?: readonly {
    readonly application: string
    readonly entryPoints: readonly string[]
    readonly result: string
  }[]
  readonly reason?: string
}

/**
 * Convert validated tool arguments into the stored verdict shape.
 * @param args - tool arguments after schema validation.
 * @returns the verdict the service validates and stores.
 */
export function preflightFromArgs(args: PreflightArgs): MissionPreflight {
  if (args.verdict === 'not_applicable') {
    return { verdict: 'not_applicable', reason: args.reason ?? '' }
  }
  return {
    verdict: 'applicable',
    applications: (args.applications ?? []).map(entry => ({
      application: entry.application,
      entryPoints: [...entry.entryPoints],
      result: entry.result,
    })),
  }
}

/** Service face the tool calls; kept narrow so the tool owns no domain logic. */
export interface PreflightRecorder {
  /**
   * Store one verdict submitted by the given architect Session.
   * @param sessionId - identity of the calling architect Session.
   * @param preflight - verdict to validate and store.
   * @returns the Mission row after the write.
   */
  recordPreflight(sessionId: SessionId, preflight: MissionPreflight): Promise<MissionSummary>
}

/**
 * Build the verdict tool bound to one Mission service.
 * @param recorder - service that owns verdict validation and persistence.
 * @returns the registry-ready tool definition.
 */
export function missionPreflightTool(recorder: PreflightRecorder): ToolDefinition {
  return defineTool({
    name: PREFLIGHT_TOOL_NAME,
    description: DESCRIPTION,
    parameters: {
      verdict: {
        type: 'string',
        required: true,
        enum: ['applicable', 'not_applicable'],
        description: 'applicable when the task touches the registry; not_applicable otherwise.',
      },
      applications: {
        type: 'array',
        description: 'Registered applications the applicable verdict claims, with entry points and the verifiable result.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            application: { type: 'string', required: true, description: 'Application name from the registry.' },
            entryPoints: {
              type: 'array',
              required: true,
              description: 'Concrete places the change lands in: files, modules, routes, or commands.',
              items: { type: 'string' },
            },
            result: { type: 'string', required: true, description: 'Verifiable result the change must produce.' },
          },
        },
      },
      reason: {
        type: 'string',
        description: 'Required for not_applicable: not software development, no application affected, or no verifiable result.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          missionId: { type: 'string', required: true },
          verdict: { type: 'string', required: true, enum: ['applicable', 'not_applicable'] },
          phase: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Recorded the "${value.verdict}" preflight verdict for mission ${value.missionId}; the mission is in phase "${value.phase}".`,
      }],
    },
    async execute(args, exec) {
      const sessionId = exec.agent?.session.id
      if (sessionId === undefined) {
        throw new ToolContextUnavailableError('mission_preflight requires an owning architect session')
      }
      const summary = await recorder.recordPreflight(sessionId, preflightFromArgs(args))
      return { missionId: summary.id, verdict: args.verdict, phase: summary.phase }
    },
    presentCall: args => ({
      card: 'generic',
      title: `Preflight: ${args.verdict}`,
      kind: 'other',
      rawInput: args,
    }),
  })
}

/** Model-facing description of the handover tool. */
const HANDOVER_DESCRIPTION = [
  'Start the lead of this mission after the operator confirmed the design at the plan gate.',
  'Call it once per design iteration: the lead runs the critic gate and writes the gate report.',
  'A second run after a conflict return needs the operator decision as operatorDecision.',
].join(' ')

/** Handover arguments as the model supplies them. */
interface HandoverArgs {
  readonly operatorDecision?: string
}

/** Service face the handover tool calls; kept narrow so the tool owns no orchestration. */
export interface HandoverRecorder {
  /**
   * Start the lead Session for the Mission whose architect Session is calling.
   * @param sessionId - identity of the calling architect Session.
   * @param operatorDecision - recorded operator decision, when a second run is authorized.
   * @returns the started lead Session and the Mission row.
   */
  handover(sessionId: SessionId, operatorDecision?: string): Promise<MissionHandoverResult>
}

/**
 * Build the handover tool bound to one Mission service.
 * @param recorder - service that owns the lead Session spawn and the gate guard.
 * @returns the registry-ready tool definition.
 */
export function missionHandoverTool(recorder: HandoverRecorder): ToolDefinition {
  return defineTool({
    name: HANDOVER_TOOL_NAME,
    description: HANDOVER_DESCRIPTION,
    parameters: {
      operatorDecision: {
        type: 'string',
        description: 'Only for a second critic run: the operator decision recorded in the gate report.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          missionId: { type: 'string', required: true },
          leadSession: { type: 'string', required: true },
          phase: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Started the lead Session ${value.leadSession} for mission ${value.missionId}; the mission is in phase "${value.phase}".`,
      }],
    },
    async execute(args: HandoverArgs, exec) {
      const sessionId = exec.agent?.session.id
      if (sessionId === undefined) {
        throw new ToolContextUnavailableError('mission_handover requires an owning architect session')
      }
      const result = await recorder.handover(sessionId, args.operatorDecision)
      return { missionId: result.id, leadSession: result.leadSession, phase: result.phase }
    },
    presentCall: args => ({
      card: 'generic',
      title: args.operatorDecision === undefined ? 'Handover: start lead' : 'Handover: second critic run',
      kind: 'other',
      rawInput: args,
    }),
  })
}

/** Model-facing description of the slice tool. */
const SLICE_DESCRIPTION = [
  'Record the ticket slice of this mission after the critic gate is green.',
  'Each ticket names its application, a demo path, and the tickets in other applications it waits for.',
  'Call it exactly once; the operator accepts every ticket in the app afterwards.',
].join(' ')

/** Slice arguments as the model supplies them. */
interface SliceArgs {
  readonly tickets: readonly SliceTicketInput[]
}

/** Service face the slice tool calls; kept narrow so the tool owns no validation. */
export interface SliceRecorder {
  /**
   * Record the slice submitted by the given lead Session.
   * @param sessionId - identity of the calling lead Session.
   * @param tickets - ticket slices the lead submitted.
   * @returns the detail card with the recorded slice.
   */
  slice(sessionId: SessionId, tickets: readonly SliceTicketInput[]): Promise<MissionDetail>
}

/**
 * Build the slice tool bound to one Mission service.
 * @param recorder - service that owns slice validation and persistence.
 * @returns the registry-ready tool definition.
 */
export function missionSliceTool(recorder: SliceRecorder): ToolDefinition {
  return defineTool({
    name: SLICE_TOOL_NAME,
    description: SLICE_DESCRIPTION,
    parameters: {
      tickets: {
        type: 'array',
        required: true,
        description: 'Vertical ticket slices, one per application, in dependency order.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', required: true, description: 'Ticket file stem inside the unit.' },
            title: { type: 'string', required: true, description: 'Operator-facing ticket title.' },
            application: { type: 'string', required: true, description: 'Registered application the ticket belongs to.' },
            demoPath: { type: 'string', required: true, description: 'Demo path the ticket must make walkable.' },
            blockers: {
              type: 'array',
              description: 'Ticket ids this ticket waits for.',
              items: { type: 'string' },
            },
          },
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          missionId: { type: 'string', required: true },
          phase: { type: 'string', required: true },
          tickets: { type: 'number', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Recorded ${value.tickets} ticket slice(s) for mission ${value.missionId}; the mission is in phase "${value.phase}".`,
      }],
    },
    async execute(args: SliceArgs, exec) {
      const sessionId = exec.agent?.session.id
      if (sessionId === undefined) {
        throw new ToolContextUnavailableError('mission_slice requires an owning lead session')
      }
      const detail = await recorder.slice(sessionId, args.tickets)
      return { missionId: detail.id, phase: detail.phase, tickets: detail.tickets.length }
    },
    presentCall: args => ({
      card: 'generic',
      title: `Slice: ${args.tickets.length} ticket(s)`,
      kind: 'other',
      rawInput: args,
    }),
  })
}

/** Model-facing description of the executor tool. */
const EXECUTE_DESCRIPTION = [
  'Start the executor of this mission: one Session per application of the recorded slice, each in its own checkout.',
  'Call it once, after the operator accepted every ticket of the slice.',
  'Every executor works its tickets in order and reaches the mission through its own Session.',
].join(' ')

/** Service face the executor tool calls; kept narrow so the tool owns no orchestration. */
export interface ExecuteRecorder {
  /**
   * Start one executor Session per application for the Mission of the calling lead Session.
   * @param sessionId - identity of the calling lead Session.
   * @returns the detail card with the recorded executors.
   */
  execute(sessionId: SessionId): Promise<MissionDetail>
}

/**
 * Build the executor tool bound to one Mission service.
 * @param recorder - service that owns the worktree allocation, Session spawn, and the slice guard.
 * @returns the registry-ready tool definition.
 */
export function missionExecuteTool(recorder: ExecuteRecorder): ToolDefinition {
  return defineTool({
    name: EXECUTE_TOOL_NAME,
    description: EXECUTE_DESCRIPTION,
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          missionId: { type: 'string', required: true },
          phase: { type: 'string', required: true },
          executors: { type: 'number', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Started ${value.executors} executor Session(s) for mission ${value.missionId}; the mission is in phase "${value.phase}".`,
      }],
    },
    async execute(_args, exec) {
      const sessionId = exec.agent?.session.id
      if (sessionId === undefined) {
        throw new ToolContextUnavailableError('mission_execute requires an owning lead session')
      }
      const detail = await recorder.execute(sessionId)
      return { missionId: detail.id, phase: detail.phase, executors: detail.executors.length }
    },
    presentCall: () => ({
      card: 'generic',
      title: 'Execute: start executors',
      kind: 'other',
      rawInput: {},
    }),
  })
}
