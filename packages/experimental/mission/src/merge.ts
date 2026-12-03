/**
 * Merge rule of the Mission: applications merge into the Mission branch in the
 * order of their cross-application edges, a conflict stops the merge and
 * returns the Mission to design, and the operator's acceptance gates the start.
 * @module @deepseek-ai/dsh-mission/src/merge
 */

import { HarnessError } from '@deepseek-ai/dsh-error'
import type { MissionRecord } from './spec.ts'

/** The caller is not the lead Session of any Mission. */
export const MERGE_FOREIGN_SESSION = 'MISSION_MERGE_FOREIGN_SESSION'

/** The operator has not accepted every pass, so the merge may not start. */
export const MERGE_UNAPPROVED = 'MISSION_MERGE_UNAPPROVED'

/** The Mission is not in the merge phase. */
export const MERGE_WRONG_PHASE = 'MISSION_MERGE_WRONG_PHASE'

/** The Mission already closed its merge. */
export const MERGE_CLOSED = 'MISSION_MERGE_CLOSED'

/** The Mission holds no merge step to run, or no recorded Mission branch. */
export const MERGE_NOT_READY = 'MISSION_MERGE_NOT_READY'

/** The cross-application edges do not order the applications. */
export const MERGE_ORDER_CYCLE = 'MISSION_MERGE_ORDER_CYCLE'

/** Another merge of the same Mission is still running. */
export const MERGE_BUSY = 'MISSION_MERGE_BUSY'

/** Git refused a plumbing command the merge runs. */
export const MERGE_COMMAND_FAILED = 'MISSION_MERGE_COMMAND_FAILED'

/** Codes {@link MissionMergeError} carries. */
export type MissionMergeErrorCode =
  | typeof MERGE_FOREIGN_SESSION
  | typeof MERGE_UNAPPROVED
  | typeof MERGE_WRONG_PHASE
  | typeof MERGE_CLOSED
  | typeof MERGE_NOT_READY
  | typeof MERGE_BUSY
  | typeof MERGE_ORDER_CYCLE
  | typeof MERGE_COMMAND_FAILED

/** Refusal or failure of the Mission merge; the tool surfaces it as a failed call. */
export class MissionMergeError extends HarnessError {
  /**
   * @param message - actionable explanation for the model.
   * @param code - refusal code from {@link MissionMergeErrorCode}.
   */
  constructor(message: string, code: MissionMergeErrorCode) {
    super(message, code)
    this.name = 'MissionMergeError'
  }
}

/**
 * Order the applications owning tickets by their cross-application edges.
 * Tickets inside one application run sequentially, so only a blocker in another
 * application becomes an application edge. Ties keep the application registry
 * order, which makes the merge plan reproducible.
 * @param record - stored Mission with its ticket index.
 * @returns application names in merge order, first the applications nothing blocks.
 * @throws MissionMergeError `MISSION_MERGE_ORDER_CYCLE` when the edges do not order them.
 */
export function mergeOrder(record: MissionRecord): string[] {
  const applications = record.applications
    .map(application => application.name)
    .filter(name => record.tickets.some(ticket => ticket.application === name))
  const owner = new Map(record.tickets.map(ticket => [ticket.id, ticket.application]))
  const dependsOn = new Map<string, Set<string>>(applications.map(name => [name, new Set<string>()]))
  for (const ticket of record.tickets) {
    for (const blocker of ticket.blockers) {
      const blocking = owner.get(blocker)
      if (blocking === undefined || blocking === ticket.application) continue
      dependsOn.get(ticket.application)?.add(blocking)
    }
  }
  const order: string[] = []
  const placed = new Set<string>()
  while (order.length < applications.length) {
    const next = applications.find((name) => {
      if (placed.has(name)) return false
      const dependencies = dependsOn.get(name)
      return dependencies !== undefined && [...dependencies].every(dependency => placed.has(dependency))
    })
    if (next === undefined) {
      throw new MissionMergeError(
        `mission edges do not order the applications: ${applications.filter(name => !placed.has(name)).join(', ')} wait for each other`,
        MERGE_ORDER_CYCLE,
      )
    }
    order.push(next)
    placed.add(next)
  }
  return order
}

/**
 * Check that the merge may start: every executor recorded a pass and the
 * operator accepted each of them.
 * @param record - stored Mission in the merge phase.
 * @returns nothing; the merge proceeds.
 * @throws MissionMergeError `MISSION_MERGE_NOT_READY` without a recorded step, and
 *   `MISSION_MERGE_UNAPPROVED` while a pass is missing or not accepted.
 */
export function assertMergeAccepted(record: MissionRecord): void {
  const steps = record.mergeSteps ?? []
  if (steps.length === 0) {
    throw new MissionMergeError('mission has no merge step to run; the executors start first', MERGE_NOT_READY)
  }
  const pending = steps.filter(step => step.state !== 'accepted' && step.state !== 'merged')
  if (pending.length > 0) {
    throw new MissionMergeError(
      `mission waits for the operator to accept every pass; ${pending.map(step => step.application).join(', ')} is not accepted`,
      MERGE_UNAPPROVED,
    )
  }
}
