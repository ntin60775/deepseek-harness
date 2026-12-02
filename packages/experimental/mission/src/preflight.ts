/**
 * Preflight verdict validation: the architect's verdict must name the registry
 * applications it claims, their entry points, and either a verifiable result or
 * one of the named not-applicable reasons.
 * @module @deepseek-ai/dsh-mission/src/preflight
 */

import { HarnessError } from '@deepseek-ai/dsh-error'
import type { MissionApplication, MissionEntryPoint, MissionPreflight } from './types.ts'

/** Refusal codes the preflight path reports to the architect. */
export const PREFLIGHT_INVALID = 'MISSION_PREFLIGHT_INVALID'
/** Refusal code for a verdict submitted outside the design phase. */
export const PREFLIGHT_CLOSED = 'MISSION_PREFLIGHT_CLOSED'
/** Refusal code for a caller that does not own an architect Session. */
export const PREFLIGHT_FOREIGN_SESSION = 'MISSION_PREFLIGHT_FOREIGN_SESSION'

/** Refusal codes the preflight path reports. */
export type MissionPreflightErrorCode = typeof PREFLIGHT_INVALID | typeof PREFLIGHT_CLOSED | typeof PREFLIGHT_FOREIGN_SESSION

/** Rejection of a verdict that does not satisfy the Mission contract. */
export class MissionPreflightError extends HarnessError {
  /**
   * @param message - complete description naming the rejected value.
   * @param code - stable refusal code the tool result carries.
   */
  constructor(message: string, code: MissionPreflightErrorCode = PREFLIGHT_INVALID) {
    super(message, code)
  }
}

/**
 * Check one verdict against the Mission's registry snapshot.
 * @param applications - registry the Mission was opened against.
 * @param preflight - verdict submitted by the architect.
 * @returns the verdict with trimmed text, ready to store.
 * @throws MissionPreflightError naming the rule the verdict broke.
 */
export function validatePreflight(
  applications: readonly MissionApplication[],
  preflight: MissionPreflight,
): MissionPreflight {
  if (preflight.verdict === 'not_applicable') {
    const reason = preflight.reason.trim()
    if (reason === '') {
      throw new MissionPreflightError('a not-applicable verdict must carry a reason')
    }
    return { verdict: 'not_applicable', reason }
  }
  if (preflight.applications.length === 0) {
    throw new MissionPreflightError('an applicable verdict must name at least one registered application')
  }
  const registry = new Set(applications.map(application => application.name))
  const claimed = new Set<string>()
  const entryPoints: MissionEntryPoint[] = preflight.applications.map((entry) => {
    const application = entry.application.trim()
    if (!registry.has(application)) {
      throw new MissionPreflightError(`application "${application}" is not in the Mission registry`)
    }
    if (claimed.has(application)) {
      throw new MissionPreflightError(`application "${application}" is claimed twice`)
    }
    claimed.add(application)
    const points = entry.entryPoints.map(point => point.trim()).filter(point => point !== '')
    if (points.length === 0) {
      throw new MissionPreflightError(`application "${application}" must name at least one entry point`)
    }
    const result = entry.result.trim()
    if (result === '') {
      throw new MissionPreflightError(`application "${application}" must name a verifiable result`)
    }
    return { application, entryPoints: points, result }
  })
  return { verdict: 'applicable', applications: entryPoints }
}
