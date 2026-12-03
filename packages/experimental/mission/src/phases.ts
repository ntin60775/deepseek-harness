/**
 * Phase and ticket-state vocabulary of the Mission workflow.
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

/** States the Mission record keeps for one executor Session; `stalled` outlives a Host restart. */
export const MISSION_EXECUTOR_STATUSES = ['running', 'stalled'] as const

/** One executor Session state. */
export type MissionExecutorStatus = typeof MISSION_EXECUTOR_STATUSES[number]
