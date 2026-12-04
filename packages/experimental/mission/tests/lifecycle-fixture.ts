/**
 * Shared lifecycle fixture for the Mission service suites: write one Mission
 * through design, the plan gate, handover, slicing, and ticket acceptance, and
 * optionally start its executors. Each suite keeps its own assertions; this
 * module owns only the record the service must reach before them.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MissionDetail, MissionId } from '../src/types.ts'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { git, type MissionHarness } from './harness.ts'

/** A Mission at the point where the lead may start its executors. */
export interface StagedMission {
  /** Stored Mission identity. */
  readonly id: MissionId
  /** Lead Session the operator handed the Mission to. */
  readonly lead: SessionId
}

/** One running Mission with its executors. */
export interface ExecutingMission extends StagedMission {
  /** Detail card after the executor start. */
  readonly detail: MissionDetail
}

/** Tickets the fixture slices: alpha first, beta blocked by it. */
const TICKETS: readonly { id: string; application: string; blockers?: readonly string[] }[] = [
  { id: '01-alpha', application: 'alpha' },
  { id: '02-beta', application: 'beta', blockers: ['01-alpha'] },
]

/**
 * Write one Mission through design, the plan gate, handover, slicing, and the
 * operator's acceptance of both tickets.
 * @param harness - booted harness.
 * @param accept - whether the operator accepts both tickets; defaults to true.
 * @returns the Mission identity and its lead Session.
 */
export async function stagedMission(harness: MissionHarness, accept = true): Promise<StagedMission> {
  const summary = await harness.service.remoteCreate({
    title: 'Lifecycle mission',
    task: 'Ship both applications and merge them by edge.',
  })
  const architect = harness.readRecord(summary.id).sessions.architect
  if (architect === undefined) throw new Error('expected the architect Session to be recorded')
  await harness.service.recordPreflight(brandString<SessionId>(architect), {
    verdict: 'applicable',
    applications: ['alpha', 'beta'].map(application => ({
      application,
      entryPoints: [`src/${application}.ts`],
      result: `${application} serves its slice`,
    })),
  })
  await harness.service.remoteConfirmDesign(summary.id)
  const { leadSession } = await harness.service.handover(brandString<SessionId>(architect))
  await harness.service.slice(leadSession, TICKETS.map(ticket => ({
    id: ticket.id,
    title: `${ticket.application} slice`,
    application: ticket.application,
    demoPath: `probe ${ticket.id}`,
    ...ticket.blockers === undefined ? {} : { blockers: [...ticket.blockers] },
  })))
  if (accept) {
    for (const ticket of TICKETS) await harness.service.remoteAcceptTicket({ id: summary.id, ticket: ticket.id })
  }
  return { id: summary.id, lead: leadSession }
}

/**
 * Stage one Mission and start its executors through the service.
 * @param harness - booted harness.
 * @returns the Mission identity, its lead Session, and the execution detail.
 */
export async function executingMission(harness: MissionHarness): Promise<ExecutingMission> {
  const mission = await stagedMission(harness)
  const detail = await harness.service.execute(mission.lead)
  return { ...mission, detail }
}

/**
 * Executor row of one application.
 * @param detail - execution detail naming the executor rows.
 * @param application - application whose row is read.
 * @returns the recorded executor row.
 */
export function executorOf(detail: MissionDetail, application: string): MissionDetail['executors'][number] {
  const executor = detail.executors.find(row => row.application === application)
  if (executor === undefined) throw new Error(`expected an executor for ${application}`)
  return executor
}

/**
 * Commit one file on an executor's application branch through its checkout.
 * @param detail - execution detail naming the executor rows.
 * @param application - application whose branch takes the commit.
 * @param file - repository-relative file the commit adds.
 * @param content - file content.
 */
export async function commitOn(
  detail: MissionDetail,
  application: string,
  file: string,
  content: string,
): Promise<void> {
  const executor = executorOf(detail, application)
  await writeFile(join(executor.worktree, file), content)
  await git(executor.worktree, 'add', file)
  await git(executor.worktree, 'commit', '-m', `${application}: ${file}`)
}

/**
 * Record both executor passes and accept them, so the Mission reaches its merge
 * phase.
 * @param harness - booted harness.
 * @param mission - running Mission whose executors signal.
 */
export async function acceptBothPasses(harness: MissionHarness, mission: ExecutingMission): Promise<void> {
  for (const application of ['alpha', 'beta']) {
    const executor = executorOf(mission.detail, application)
    await harness.service.recordReady(executor.session, [`${application} suite — ok`])
    await harness.service.remoteReviewPass({ id: mission.id, application, decision: 'accepted' })
  }
}
