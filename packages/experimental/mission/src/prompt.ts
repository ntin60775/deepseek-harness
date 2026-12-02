/**
 * Model-facing instruction the Mission service hands to the architect Session.
 * @module @deepseek-ai/dsh-mission/src/prompt
 */

import type { MissionApplication } from './types.ts'

/** Tool the architect must call before any other work. */
export const PREFLIGHT_TOOL_NAME = 'mission_preflight'

/**
 * Compose the architect's first message: the operator's task, the application
 * registry the verdict must choose from, and the verdict-first rule.
 * @param task - task text the operator supplied.
 * @param applications - registry snapshot stored on the Mission.
 * @returns the message text delivered as the Session's first user input.
 */
export function architectPrompt(task: string, applications: readonly MissionApplication[]): string {
  const registry = applications.map(application => `- ${application.name} (${application.path})`).join('\n')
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
  ].join('\n')
}
