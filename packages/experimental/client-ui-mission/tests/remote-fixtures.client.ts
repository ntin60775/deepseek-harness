/** Scripted Remote results shared by the Missions page and source specs. */

import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionId, MissionSummary } from '@deepseek-ai/dsh-mission/types'

/** One stored Mission row for the cases below. */
export function mission(id: string, overrides: Partial<MissionSummary> = {}): MissionSummary {
  return { id: id as MissionId, title: id, phase: 'design', applications: [], updatedAt: 0, ...overrides }
}

/** Resolve a value through the Remote success branch. */
export function ok<T>(value: T): RemoteResult<T> {
  return { ok: true, value }
}

/** One Remote failure in the carrier branch. */
export function failed(): RemoteResult<never> {
  return { ok: false, error: new RemoteError('gateway/internal', 'Unavailable', {}) }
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
