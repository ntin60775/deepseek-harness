/**
 * Phase, ticket, executor, and merge-step vocabulary of the Mission workflow.
 * @module @deepseek-ai/dsh-mission/src/phases
 */

/** Phases a Mission walks through, in order; `closed` is terminal for an inapplicable or finished task. */
export const MISSION_PHASES = ['design', 'gates', 'slicing', 'execution', 'merge', 'closed'] as const

/** One phase of the Mission workflow. */
export type MissionPhase = typeof MISSION_PHASES[number]

/** Execution states a ticket index row carries; ticket content itself stays in the unit files. */
export const MISSION_TICKET_STATUSES = ['pending', 'running', 'ready', 'merged', 'returned'] as const

/** One ticket index state. */
export type MissionTicketStatus = typeof MISSION_TICKET_STATUSES[number]

/**
 * States the Mission record keeps for one executor Session: `ready` means its
 * pass is recorded and waits for the operator, and `stalled` outlives a Host
 * restart.
 */
export const MISSION_EXECUTOR_STATUSES = ['running', 'stalled', 'ready'] as const

/** One executor Session state. */
export type MissionExecutorStatus = typeof MISSION_EXECUTOR_STATUSES[number]

/** States one edge-ordered merge step carries, from the planned step to the merged or conflicted one. */
export const MISSION_MERGE_STEP_STATES = ['pending', 'ready', 'accepted', 'merged', 'conflict'] as const

/** One merge-step state. */
export type MissionMergeStepState = typeof MISSION_MERGE_STEP_STATES[number]
