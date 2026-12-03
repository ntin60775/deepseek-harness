/**
 * Readiness signal of one executor: an executor reports the tests it ran, and
 * the Mission records the pass the operator reviews before the merge.
 * @module @deepseek-ai/dsh-mission/src/ready
 */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** The caller is not the executor Session of any Mission. */
export const READY_FOREIGN_SESSION = 'MISSION_READY_FOREIGN_SESSION'

/** The Mission has not started its executors, or a merge already ran. */
export const READY_WRONG_PHASE = 'MISSION_READY_WRONG_PHASE'

/** The executor spent its limit and is stalled, so it cannot signal a pass. */
export const READY_STALLED = 'MISSION_READY_STALLED'

/** The signal carries no test line, so the pass summary would name no tests. */
export const READY_INVALID = 'MISSION_READY_INVALID'

/** The application branch carries no change over the Mission branch. */
export const READY_EMPTY = 'MISSION_READY_EMPTY'

/** Codes {@link MissionReadyError} carries. */
export type MissionReadyErrorCode =
  | typeof READY_FOREIGN_SESSION
  | typeof READY_WRONG_PHASE
  | typeof READY_STALLED
  | typeof READY_INVALID
  | typeof READY_EMPTY

/** Refusal to record an executor pass; the tool surfaces it as a failed call. */
export class MissionReadyError extends HarnessError {
  /**
   * @param message - actionable explanation for the model.
   * @param code - refusal code from {@link MissionReadyErrorCode}.
   */
  constructor(message: string, code: MissionReadyErrorCode) {
    super(message, code)
    this.name = 'MissionReadyError'
  }
}

/**
 * Trim the reported test lines and drop empty ones.
 * @param tests - test commands and their outcomes as the executor reported them.
 * @returns the non-empty lines, in the reported order.
 * @throws MissionReadyError `MISSION_READY_INVALID` when no line survives, because
 *   the pass summary the operator reviews must name the tests that ran.
 */
export function normalizeTests(tests: readonly string[]): string[] {
  const lines = tests.map(test => test.trim()).filter(test => test !== '')
  if (lines.length === 0) {
    throw new MissionReadyError(
      'mission_ready requires at least one test line: the operator reviews the tests the executor ran',
      READY_INVALID,
    )
  }
  return lines
}
