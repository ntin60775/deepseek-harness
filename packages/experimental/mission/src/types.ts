/**
 * Wire and record vocabulary shared by the Mission host service, its durable
 * domain, and the Missions page.
 * @module @deepseek-ai/dsh-mission/src/types
 */

import type { Branded } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { MissionExecutorStatus, MissionPhase, MissionTicketStatus } from './phases.ts'

export type { MissionExecutorStatus, MissionPhase, MissionTicketStatus } from './phases.ts'

/** Host-generated identity of one stored Mission. */
export type MissionId = Branded<'MissionId'>

/** One entry of the application registry a Mission was opened against. */
export interface MissionApplication {
  /** Registry name, unique inside one Mission. */
  readonly name: string
  /** Path of the application, absolute or relative to the configured repository. */
  readonly path: string
  /** Agent preset the application's executor Session runs; the mode default when absent. */
  readonly preset?: string | undefined
}

/** Index row of one ticket: identity, owning application, state, and blocker edges. */
export interface MissionTicketIndex {
  /** Ticket file stem inside the unit. */
  readonly id: string
  /** Operator-facing ticket title. */
  readonly title: string
  /** Application name that owns the ticket. */
  readonly application: string
  /** Demo path the ticket must make walkable. */
  readonly demoPath: string
  /** Whether the operator accepted the ticket slice. */
  readonly accepted: boolean
  /** Execution state the page shows. */
  readonly status: MissionTicketStatus
  /** Ticket ids this ticket waits for. */
  readonly blockers: readonly string[]
}

/** Session identities the Mission owns; no Session header points back at the Mission. */
export interface MissionSessionIds {
  /** Architect Session created with the Mission. */
  readonly architect?: SessionId
  /** Lead Session; present after the architect hands the Mission over. */
  readonly lead?: SessionId
}

/** One executor Session the Mission started for an application, with the checkout it owns. */
export interface MissionExecutor {
  /** Registry application the Session works on. */
  readonly application: string
  /** Executor Session identity; present in the Mission record only. */
  readonly session: SessionId
  /** Application branch `mission/<id>/<application>`. */
  readonly branch: string
  /** Absolute checkout directory the Session works in. */
  readonly worktree: string
  /** Commit the checkout started from. */
  readonly baseCommit: string
  /** Start of the executor's clock: worktree allocation, bootstrap, and Session start. */
  readonly startedAt: number
  /** Current executor state; a limit that fired marks it stalled. */
  readonly status: MissionExecutorStatus
}

/** Last bounded assistant line one executor Session produced, as the page shows it. */
export interface MissionExecutorLine {
  /** Executor Session the line belongs to. */
  readonly session: SessionId
  /** Bounded last assistant output; absent when the Session produced none or the read timed out. */
  readonly line?: string
}

/** Return mark the merge conflict path writes so the architect resumes the named application and ticket. */
export interface MissionReturnMark {
  /** Application the conflict was found in. */
  readonly application?: string
  /** Ticket the conflict belongs to. */
  readonly ticket?: string
  /** Human-readable conflict reason recorded on the return. */
  readonly reason?: string
}

/** One row of the Mission list: what the page renders without reading unit files. */
export interface MissionSummary {
  /** Stored identity. */
  readonly id: MissionId
  /** Operator-facing title. */
  readonly title: string
  /** Current workflow phase. */
  readonly phase: MissionPhase
  /** Application names of the registry snapshot, in registry order. */
  readonly applications: readonly string[]
  /** Last write time, milliseconds since the epoch. */
  readonly updatedAt: number
}

/** One application the applicable verdict claims, with the places the change lands in. */
export interface MissionEntryPoint {
  /** Application name from the Mission's registry snapshot. */
  readonly application: string
  /** Concrete entry points of the change: modules, routes, commands, or file paths. */
  readonly entryPoints: string[]
  /** Verifiable result the change must produce. */
  readonly result: string
}

/** Architect verdict recorded once per Mission before any design work starts. */
export type MissionPreflight =
  | {
    /** The task touches the registered applications and has a verifiable result. */
    readonly verdict: 'applicable'
    /** At least one application, each naming entry points and a verifiable result. */
    readonly applications: MissionEntryPoint[]
  }
  | {
    /** The task is not software work this mode can design, or nothing is affected. */
    readonly verdict: 'not_applicable'
    /** Named cause: not software development, no application affected, or no verifiable result. */
    readonly reason: string
  }

/** Everything the mission detail card renders; ticket and spec content stays in the unit files. */
export interface MissionDetail {
  /** Stored identity. */
  readonly id: MissionId
  /** Operator-facing title. */
  readonly title: string
  /** Task text the architect started from. */
  readonly task: string
  /** Current workflow phase. */
  readonly phase: MissionPhase
  /** Registry snapshot of the Mission. */
  readonly applications: readonly MissionApplication[]
  /** Recorded verdict; absent until the architect submits one. */
  readonly preflight?: MissionPreflight
  /** Architect Session identity; absent only when the session was never created. */
  readonly architectSession?: SessionId
  /** Lead Session identity; absent until the architect handed the Mission over. */
  readonly leadSession?: SessionId
  /** Executor Sessions the lead started, in registry order. */
  readonly executors: readonly MissionExecutor[]
  /** Route the Mission record keeps for the architect role; null when it carries none. */
  readonly architectRoute: MissionRoleRoute | null
  /** Route the Mission record keeps for the lead role; null until a lead exists. */
  readonly leadRoute: MissionRoleRoute | null
  /** Ticket slices the lead recorded, in slice order. */
  readonly tickets: readonly MissionTicketIndex[]
  /** Last write time, milliseconds since the epoch. */
  readonly updatedAt: number
}

/** One role route as the page shows it: provider, model, and optional reasoning effort. */
export interface MissionRoleRoute {
  /** LLM provider id. */
  readonly provider: string
  /** Model id inside that provider. */
  readonly model: string
  /** Reasoning effort the route recorded; absent when the model declares no effort tiers. */
  readonly reasoningEffort?: string | undefined
}

/** Body of one route change for the Mission architect Session. */
export interface MissionRouteChangeRequest extends MissionRoleRoute {
  /** Mission whose architect Session takes the new route. */
  readonly id: MissionId
}

/** Body of one ticket acceptance at the slicing card. */
export interface MissionTicketAcceptRequest {
  /** Mission whose slice holds the ticket. */
  readonly id: MissionId
  /** Ticket row the operator accepted. */
  readonly ticket: string
}

/** Result of starting the lead Session for a Mission. */
export interface MissionHandoverResult {
  /** Mission the lead belongs to. */
  readonly id: MissionId
  /** Started lead Session. */
  readonly leadSession: SessionId
  /** Phase the Mission had when the handover was accepted. */
  readonly phase: MissionPhase
}

/** Body of one create call: the task description the architect starts from.
 * Surrounding whitespace of both fields is trimmed before the write.
 */
export interface MissionCreateRequest {
  /** Operator-facing title. */
  readonly title: string
  /** Task text, trimmed before the write. */
  readonly task: string
}
