/**
 * Model-facing `mission_preflight` tool: the architect's one way to record the
 * verdict that decides whether the Mission proceeds or closes.
 * @module @deepseek-ai/dsh-mission/src/tool
 */

import { ToolContextUnavailableError, defineTool } from '@deepseek-ai/dsh-tools'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { MissionPreflight, MissionSummary } from './types.ts'
import { PREFLIGHT_TOOL_NAME } from './prompt.ts'

/** Refusal code for a caller that does not own an architect Session. */
export const PREFLIGHT_FOREIGN_SESSION = 'MISSION_PREFLIGHT_FOREIGN_SESSION'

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
  recordPreflight(sessionId: string, preflight: MissionPreflight): Promise<MissionSummary>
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
