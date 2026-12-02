/**
 * Failures the `mission_handover` tool reports when the architect cannot pass
 * the Mission to the lead.
 * @module @deepseek-ai/dsh-mission/src/handover
 */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** The caller is not the architect Session of any Mission. */
export const HANDOVER_FOREIGN_SESSION = 'MISSION_HANDOVER_FOREIGN_SESSION'

/** The design gate has not confirmed the design yet. */
export const HANDOVER_WRONG_PHASE = 'MISSION_HANDOVER_WRONG_PHASE'

/** The lead already ran; a second critic run needs the operator's decision. */
export const HANDOVER_CLOSED = 'MISSION_HANDOVER_CLOSED'

/** The operator decision is present but empty. */
export const HANDOVER_INVALID = 'MISSION_HANDOVER_INVALID'

/** Codes {@link MissionHandoverError} carries. */
export type MissionHandoverErrorCode =
  | typeof HANDOVER_FOREIGN_SESSION
  | typeof HANDOVER_WRONG_PHASE
  | typeof HANDOVER_CLOSED
  | typeof HANDOVER_INVALID

/** Refusal to hand the Mission over to the lead; the tool surfaces it as a failed call. */
export class MissionHandoverError extends HarnessError {
  /**
   * @param message - actionable explanation for the model.
   * @param code - refusal code from {@link MissionHandoverErrorCode}.
   */
  constructor(message: string, code: MissionHandoverErrorCode) {
    super(message, code)
    this.name = 'MissionHandoverError'
  }
}

/**
 * Normalize the operator decision a second critic run requires.
 * @param value - decision text the tool received, if any.
 * @returns the trimmed decision, or undefined when the tool supplied none.
 * @throws MissionHandoverError with {@link HANDOVER_INVALID} when the text is blank.
 */
export function validateOperatorDecision(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const decision = value.trim()
  if (decision === '') {
    throw new MissionHandoverError(
      'the operator decision for a second critic run must not be empty; omit it for the first run',
      HANDOVER_INVALID,
    )
  }
  return decision
}
