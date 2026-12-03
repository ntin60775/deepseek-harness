/**
 * Failures the `mission_execute` tool reports when the lead cannot start the
 * executor Sessions of a sliced Mission.
 * @module @deepseek-ai/dsh-mission/src/execute
 */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** The caller is not the lead Session of any Mission. */
export const EXECUTE_FOREIGN_SESSION = 'MISSION_EXECUTE_FOREIGN_SESSION'

/** The Mission is not in the slicing phase, or the operator has not accepted every ticket. */
export const EXECUTE_WRONG_PHASE = 'MISSION_EXECUTE_WRONG_PHASE'

/** The Mission already started its executors; they start once per slice. */
export const EXECUTE_CLOSED = 'MISSION_EXECUTE_CLOSED'

/** Codes {@link MissionExecuteError} carries. */
export type MissionExecuteErrorCode =
  | typeof EXECUTE_FOREIGN_SESSION
  | typeof EXECUTE_WRONG_PHASE
  | typeof EXECUTE_CLOSED

/** Refusal to start the executor Sessions; the tool surfaces it as a failed call. */
export class MissionExecuteError extends HarnessError {
  /**
   * @param message - actionable explanation for the model.
   * @param code - refusal code from {@link MissionExecuteErrorCode}.
   */
  constructor(message: string, code: MissionExecuteErrorCode) {
    super(message, code)
    this.name = 'MissionExecuteError'
  }
}
