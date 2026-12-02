/** Scripted Remote results shared by the Missions page and source specs. */

import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type {
  MissionDetail, MissionId, MissionPreflight, MissionSummary,
} from '@deepseek-ai/dsh-mission/types'

/** One stored Mission row for the cases below. */
export function mission(id: string, overrides: Partial<MissionSummary> = {}): MissionSummary {
  return { id: id as MissionId, title: id, phase: 'design', applications: [], updatedAt: 0, ...overrides }
}

/** One stored Mission detail for the cases below. */
export function detail(id: string, overrides: Partial<MissionDetail> = {}): MissionDetail {
  return {
    id: id as MissionId, title: id, task: 'Do the work', phase: 'design', applications: [], updatedAt: 0, ...overrides,
  }
}

/** Applicable verdict naming one application with its entry points and result. */
export const applicable: MissionPreflight = {
  verdict: 'applicable',
  applications: [
    { application: 'core', entryPoints: ['src/index.ts', 'src/store.ts'], result: 'The store rejects duplicate ids.' },
  ],
}

/** Not-applicable verdict with the reason the card reports. */
export const notApplicable: MissionPreflight = {
  verdict: 'not_applicable',
  reason: 'The task is not software work.',
}

/** Resolve a value through the Remote success branch. */
export function ok<T>(value: T): RemoteResult<T> {
  return { ok: true, value }
}

/** One Remote failure in the carrier branch. */
export function failed(): RemoteResult<never> {
  return { ok: false, error: new RemoteError('gateway/internal', 'Unavailable', {}) }
}

/**
 * One design gate refusal as the Host reports it.
 * @param reason - the refusal the Host names: no verdict recorded, or the Mission already left design.
 * @returns the failed Remote result the page renders.
 */
export function gateRefused(reason: 'no-verdict' | 'wrong-phase' = 'wrong-phase'): RemoteResult<never> {
  return { ok: false, error: new RemoteError('mission/gate-invalid', 'Gate refused', { reason }) }
}

/** A promise whose settlement the case controls. */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((accept, decline) => { resolve = accept; reject = decline })
  return { promise, resolve, reject }
}

/** List call the source under test addresses. */
export type ListCall = () => Promise<RemoteResult<MissionSummary[]>>

/** Create call the source under test addresses. */
export type CreateCall = () => Promise<RemoteResult<MissionSummary>>

/** Detail read the source under test addresses. */
export type DetailCall = (id: MissionId) => Promise<RemoteResult<MissionDetail>>

/** Design-gate call the source under test addresses. */
export type GateCall = (id: MissionId) => Promise<RemoteResult<MissionDetail>>
