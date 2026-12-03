/**
 * Model-facing instructions the Mission service hands to the architect, lead,
 * and executor Sessions.
 * @module @deepseek-ai/dsh-mission/src/prompt
 */

import type { SessionCheckout } from '@deepseek-ai/dsh-experimental-worktree'
import type { MissionApplication, MissionRoleRoute, MissionTicketIndex } from './types.ts'

/** Tool the architect must call before any other work. */
export const PREFLIGHT_TOOL_NAME = 'mission_preflight'

/** Tool that starts the lead after the operator's plan gate. */
export const HANDOVER_TOOL_NAME = 'mission_handover'

/** Tool the lead calls once to record the ticket slice. */
export const SLICE_TOOL_NAME = 'mission_slice'

/** Tool the lead calls once to start one executor Session per application. */
export const EXECUTE_TOOL_NAME = 'mission_execute'

/** Tool an executor calls once when its tickets are shipped, with the tests it ran. */
export const READY_TOOL_NAME = 'mission_ready'

/** Tool the lead calls once after the operator accepted every pass. */
export const MERGE_TOOL_NAME = 'mission_merge'

/** Render the application registry as one bullet per registered application. */
function registryLines(applications: readonly MissionApplication[]): string {
  return applications.map(application => `- ${application.name} (${application.path})`).join('\n')
}

/**
 * Compose the architect's first message: the operator's task, the application
 * registry the verdict must choose from, and the verdict-first rule.
 * @param task - task text the operator supplied.
 * @param applications - registry snapshot stored on the Mission.
 * @returns the message text delivered as the Session's first user input.
 */
export function architectPrompt(task: string, applications: readonly MissionApplication[]): string {
  const registry = registryLines(applications)
  return [
    'You are the architect of one mission. Your first step is the preflight verdict, not a design and not a plan.',
    '',
    '# Mission task',
    task,
    '',
    '# Application registry',
    registry,
    '',
    '# Preflight verdict',
    `Call \`${PREFLIGHT_TOOL_NAME}\` exactly once, before any other work:`,
    '- applicable — name at least one registered application, its concrete entry points (files, modules, routes, or commands the change lands in), and the verifiable result the change must produce.',
    '- not_applicable — give the reason: not software development, no registered application affected, or no verifiable result. The mission closes after that verdict.',
    '',
    'After the verdict is recorded, continue with the design for the applications you named.',
    '',
    '# Design gates',
    '1. Design the change for the applications you named.',
    '2. Run the `logika` skill as it is over the design and write `tickets/<slug>/00-logic-spec.md` with the run, findings, triage, and verdict sections.',
    '3. The operator confirms the design at the plan gate. You do not run `critic` yourself.',
    `4. After the gate, call \`${HANDOVER_TOOL_NAME}\` exactly once to start the lead. A second critic run after a conflict return happens only by the operator's decision, recorded in the gate report and passed as \`operatorDecision\`.`,
  ].join('\n')
}

/**
 * Compose the lead's first message: the confirmed design, the critic routes,
 * and the gate record the lead owns.
 * @param task - task text the operator supplied.
 * @param applications - registry snapshot stored on the Mission.
 * @param pool - the three critic routes from the mode config.
 * @param operatorDecision - recorded decision allowing a second critic run.
 * @returns the message text delivered as the lead Session's first user input.
 */
export function leadPrompt(
  task: string,
  applications: readonly MissionApplication[],
  pool: readonly MissionRoleRoute[],
  operatorDecision?: string,
): string {
  const routes = pool
    .map(route => `- ${route.provider}/${route.model}${route.reasoningEffort === undefined ? '' : ` (${route.reasoningEffort})`}`)
    .join('\n')
  return [
    'You are the lead of one mission. The architect handed the design over after the operator confirmed it at the plan gate.',
    '',
    '# Mission task',
    task,
    '',
    '# Application registry',
    registryLines(applications),
    '',
    '# Design gate',
    '- Run the `critic` skill as it is. Its three members use exactly these routes:',
    routes,
    '- The `critic` skill writes the consilium records to `tickets/<slug>/00-consilium/*`; you write the gate record `tickets/<slug>/00-projection-report.md` yourself.',
    '- One critic run per design iteration; a second run after a conflict return happens only by the operator decision recorded in the gate report.',
    '- Slice the design into tickets only when the gate is green.',
    '',
    '# Slicing',
    '- Call `mission_slice` exactly once with vertical slices: `id` (the ticket file stem), `title`, `application` from the registry, `demoPath`, and `blockers` naming tickets in other applications this one waits for. Tickets inside one application run sequentially in slice order and take no edges.',
    '- The operator accepts every ticket in the app; the slice is recorded once.',
    '- Run the unit checks before the executors start: `validate_criteria.py --check` writes `tickets/<slug>/00-obligations.md`, `logika` over the spec and tickets writes `tickets/<slug>/00-logic-report.md`, and the spec, tickets, and gate records are committed to the mission branch.',
    '',
    '# Acceptance and merge',
    '- Each executor signals its pass with `mission_ready`, naming the tests it ran. The operator accepts or returns every pass on the Mission page; you do not review it yourself.',
    '- Call `mission_merge` exactly once, after the operator accepted every pass. The Mission merges the application branches in edge order into the mission branch.',
    '- A conflict stops the merge and returns the Mission to design with the return mark on the conflicting application and its first ticket. Do not resolve a conflict by hand.',
    ...operatorDecision === undefined
      ? []
      : ['', '# Operator decision for a second run', operatorDecision],
  ].join('\n')
}

/**
 * Compose the executor's first message: the application it owns, its checkout,
 * the tickets it executes in order, and the rules of its role.
 * @param task - task text the operator supplied.
 * @param application - registry application this Session works on.
 * @param checkout - checkout the Session owns.
 * @param tickets - accepted tickets of this application, in slice order.
 * @returns the message text delivered as the Session's first user input.
 */
export function executorPrompt(
  task: string,
  application: MissionApplication,
  checkout: SessionCheckout,
  tickets: readonly MissionTicketIndex[],
): string {
  const slices = tickets
    .map(ticket => `- ${ticket.id} — ${ticket.title}\n  demo path: ${ticket.demoPath}`)
    .join('\n')
  return [
    'You are the executor of one mission. You own one application of the slice and work in a checkout of your own.',
    '',
    '# Mission task',
    task,
    '',
    '# Application',
    `- ${application.name} (${application.path})`,
    '',
    '# Your checkout',
    `- worktree: ${checkout.path}`,
    `- branch: ${checkout.branch} (from commit ${checkout.baseCommit})`,
    '',
    '# Tickets',
    'Execute these tickets of the application one at a time, in this order; a ticket starts only after the previous one is complete:',
    slices,
    '',
    '# Rules of your role',
    '- Work only inside this checkout. Do not change your working directory and do not touch the source checkout.',
    '- Run the `ship` skill as it is, one ticket per pass.',
    '- Do not push and do not merge: the mission merges the application branch into the mission branch after the operator accepts the run.',
    `- When every ticket is shipped and its tests are green, call \`${READY_TOOL_NAME}\` exactly once with the test commands you ran; the operator reviews the pass and returns it with a remark when it is not accepted.`,
  ].join('\n')
}

/**
 * Compose the message an executor receives when the operator returns its pass.
 * @param application - application whose pass was returned.
 * @param remark - operator remark the executor must address.
 * @returns the message text delivered as a queued user input.
 */
export function returnedPassPrompt(application: string, remark: string): string {
  return [
    `The operator returned the pass of application "${application}".`,
    '',
    '# Remark',
    remark,
    '',
    `Fix what the remark names, then call \`${READY_TOOL_NAME}\` again with the tests you ran.`,
  ].join('\n')
}
