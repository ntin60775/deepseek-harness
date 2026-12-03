/** Scripted Remote results shared by the Missions page and source specs. */

import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { ModelCatalog, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  MissionDetail, MissionExecutor, MissionExecutorLine, MissionId, MissionMergeStep, MissionPass,
  MissionPassReview, MissionPassReviewRequest, MissionPreflight, MissionRoleRoute, MissionRouteChangeRequest,
  MissionSummary, MissionTicketAcceptRequest, MissionTicketIndex,
} from '@deepseek-ai/dsh-mission/types'

/** One stored Mission row for the cases below. */
export function mission(id: string, overrides: Partial<MissionSummary> = {}): MissionSummary {
  return { id: id as MissionId, title: id, phase: 'design', applications: [], updatedAt: 0, ...overrides }
}

/** One stored Mission detail whose architect Session exists. */
export function detail(id: string, overrides: Partial<MissionDetail> = {}): MissionDetail {
  return {
    id: id as MissionId,
    title: id,
    task: 'Do the work',
    phase: 'design',
    applications: [],
    architectSession: 'architect-session' as NonNullable<MissionDetail['architectSession']>,
    architectRoute: null,
    leadRoute: null,
    executors: [],
    tickets: [],
    passes: [],
    reviews: [],
    mergeSteps: [],
    marks: {},
    updatedAt: 0,
    ...overrides,
  }
}

/** One stored Mission detail whose architect Session was never created. */
export function detailWithoutArchitectSession(
  id: string,
  overrides: Partial<MissionDetail> = {},
): MissionDetail {
  return {
    id: id as MissionId,
    title: id,
    task: 'Do the work',
    phase: 'design',
    applications: [],
    architectRoute: null,
    leadRoute: null,
    executors: [],
    tickets: [],
    passes: [],
    reviews: [],
    mergeSteps: [],
    marks: {},
    updatedAt: 0,
    ...overrides,
  }
}

/** Lead Session identity the lead-route cases assume. */
export const leadSession = 'lead-session' as NonNullable<MissionDetail['leadSession']>

/** One sliced ticket for the cases below. */
export function ticket(id: string, overrides: Partial<MissionTicketIndex> = {}): MissionTicketIndex {
  return {
    id,
    title: id,
    application: 'core',
    demoPath: `demo/${id}.md`,
    accepted: false,
    status: 'pending',
    blockers: [],
    ...overrides,
  }
}

/** One recorded executor of a Mission for the execution-card cases below. */
export function executor(application: string, overrides: Partial<MissionExecutor> = {}): MissionExecutor {
  return {
    application,
    session: `${application}-session` as SessionId,
    branch: `mission/mission-1-${application}`,
    worktree: `/checkouts/mission/mission-1-${application}`,
    baseCommit: 'a'.repeat(40),
    startedAt: 1_000,
    status: 'running',
    ...overrides,
  }
}

/** One recorded executor pass for the merge-card cases below. */
export function pass(application: string, overrides: Partial<MissionPass> = {}): MissionPass {
  return {
    application,
    tickets: [`${application}-ticket`],
    tests: ['pnpm exec vitest run tests/unit.spec.ts — 12 passed'],
    diff: 'src/index.ts | 2 +-',
    readyAt: 1_000,
    ...overrides,
  }
}

/** One operator review of a pass for the merge-card cases below. */
export function review(application: string, overrides: Partial<MissionPassReview> = {}): MissionPassReview {
  return { application, decision: 'accepted', at: 2_000, ...overrides }
}

/** One merge step for the merge-card cases below. */
export function mergeStep(step: number, overrides: Partial<MissionMergeStep> = {}): MissionMergeStep {
  return {
    step,
    application: `app-${step}`,
    branch: `mission/mission-1-app-${step}`,
    state: 'pending',
    ...overrides,
  }
}

/** One pass-review request for the merge-card cases below. */
export function reviewRequest(
  id: string,
  application: string,
  overrides: Partial<MissionPassReviewRequest> = {},
): MissionPassReviewRequest {
  return { id: id as MissionId, application, decision: 'accepted', ...overrides }
}

/** One executor last line for the cases below. */
export function executorLine(session: SessionId, line?: string): MissionExecutorLine {
  return { session, ...line === undefined ? {} : { line } }
}

/** One architect route for the cases below. */
export function route(overrides: Partial<MissionRoleRoute> = {}): MissionRoleRoute {
  return { provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'low', ...overrides }
}

/** Model catalog the route picker reads: two routable providers and one hidden group. */
export const modelCatalog: ModelCatalog = {
  default: { provider: 'deepseek', model: 'deepseek-chat' },
  routableProviders: ['deepseek', 'local'],
  groups: [
    {
      id: 'deepseek',
      name: 'DeepSeek',
      models: [
        {
          id: 'deepseek-chat',
          name: 'DeepSeek Chat',
          reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'low' },
        },
        { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' },
        {
          id: 'deepseek-tiered',
          name: 'DeepSeek Tiered',
          reasoning: { efforts: [{ id: 'medium', name: 'Medium' }] },
        },
        { id: 'deepseek-tierless', name: 'DeepSeek Tierless', reasoning: { efforts: [] } },
      ],
    },
    { id: 'local', name: 'Local', models: [{ id: 'qwen', name: 'Qwen' }] },
    { id: 'hidden', name: 'Hidden', models: [{ id: 'secret', name: 'Secret' }] },
  ],
  failures: [],
}

/** Model catalog with no routable provider. */
export const emptyCatalog: ModelCatalog = {
  default: { provider: 'deepseek', model: 'deepseek-chat' },
  routableProviders: [],
  groups: [],
  failures: [],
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

/** Model-catalog call the page and source address. */
export type CatalogCall = () => Promise<RemoteResult<ModelCatalog>>

/** Architect-route call the page and source address. */
export type RouteCall = (request: MissionRouteChangeRequest) => Promise<RemoteResult<MissionDetail>>

/** Ticket-acceptance call the page and source address. */
export type AcceptCall = (request: MissionTicketAcceptRequest) => Promise<RemoteResult<MissionDetail>>

/** Scripted pass-review call the merge cases address. */
export type ReviewCall = (request: MissionPassReviewRequest) => Promise<RemoteResult<MissionDetail>>

/** Executor last-line call the page and source address. */
export type ExecutorLinesCall = (id: MissionId) => Promise<RemoteResult<MissionExecutorLine[]>>

/** Mission-deletion call the page and source address. */
export type DeleteCall = (id: MissionId) => Promise<RemoteResult<void>>
