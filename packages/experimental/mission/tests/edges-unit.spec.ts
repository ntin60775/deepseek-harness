/**
 * Unit edges of the Mission slice: the configuration refusals of the executor
 * policy, the Git failure a merge turns into its named error, and the merge
 * tool's render for a conflict that recorded no reason. The repository and the
 * tool runtime are real; no Session runs.
 */
import { rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { MissionId, MissionDetail } from '../src/types.ts'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { MissionConfigError } from '../src/config.ts'
import { MERGE_COMMAND_FAILED, MissionMergeError } from '../src/merge.ts'
import { diffStat, mergeBranch } from '../src/git.ts'
import { missionMergeTool } from '../src/tool.ts'
import { git, missionHarness, type MissionHarness } from './harness.ts'

const active: MissionHarness[] = []
const contexts: Context[] = []
const scratch: string[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
  for (const ctx of contexts.splice(0).reverse()) await ctx.fiber.dispose()
  for (const path of scratch.splice(0).reverse()) await rm(path, { recursive: true, force: true })
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(options: Parameters<typeof missionHarness>[0] = {}): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

describe('configuration refusals', () => {
  it('refuses a relative executor writable root', async () => {
    await expect(open({ configure: base => ({
      repository: base.repository,
      applications: base.applications,
      roles: base.roles,
      executor: { sandboxMode: 'danger-full-access', writableRoots: ['relative/dir'] },
      validationPool: base.validationPool,
    }) }))
      .rejects.toBeInstanceOf(MissionConfigError)
  }, 120_000)

  it('refuses an absolute writable root that is not a directory', async () => {
    const path = join(tmpdir(), `dsh-mission-root-${String(process.pid)}-${String(Date.now())}.txt`)
    scratch.push(path)
    await writeFile(path, 'not a directory\n')
    await expect(open({ configure: base => ({
      repository: base.repository,
      applications: base.applications,
      roles: base.roles,
      executor: { sandboxMode: 'danger-full-access', writableRoots: [path] },
      validationPool: base.validationPool,
    }) }))
      .rejects.toBeInstanceOf(MissionConfigError)
  }, 120_000)
})

describe('Git failure paths', () => {
  it('names a failed diff over a branch that does not exist', async () => {
    const harness = await open()
    const failure = await diffStat(harness.repository, 'HEAD', 'mission/missing-branch').then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(MissionMergeError)
    expect((failure as MissionMergeError).code).toBe(MERGE_COMMAND_FAILED)
  }, 120_000)

  it('names a failed merge of a branch that does not exist', async () => {
    const harness = await open()
    const failure = await mergeBranch(harness.repository, 'mission/absent', 'mission/absent-too', 'merge').then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(MissionMergeError)
    expect((failure as MissionMergeError).code).toBe(MERGE_COMMAND_FAILED)
  }, 120_000)
})

describe('conflict report bound', () => {
  it('truncates a conflict report longer than the stored bound', async () => {
    const harness = await open()
    const repository = harness.repository
    const files = Array.from({ length: 40 }, (_, index) => `conflict-${String(index)}.txt`)
    await git(repository, 'checkout', '-b', 'left')
    for (const file of files) await writeFile(join(repository, file), 'left\n')
    await git(repository, 'add', '.')
    await git(repository, 'commit', '-m', 'left')
    await git(repository, 'checkout', 'main')
    await git(repository, 'checkout', '-b', 'right')
    for (const file of files) await writeFile(join(repository, file), 'right\n')
    await git(repository, 'add', '.')
    await git(repository, 'commit', '-m', 'right')

    const outcome = await mergeBranch(repository, 'left', 'right', 'merge both')

    if (!('conflict' in outcome)) throw new Error('expected the two branches to conflict')
    expect(Array.from(outcome.conflict)).toHaveLength(2_001)
    expect(outcome.conflict.endsWith('…')).toBe(true)
  }, 120_000)
})

describe('merge tool render', () => {
  it('renders a conflict that recorded no reason', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'Render', task: 'Render a stopped merge.' })
    const architect = harness.readRecord(summary.id).sessions.architect
    if (architect === undefined) throw new Error('expected the architect Session to be recorded')
    const agent = harness.ctx.agents.get(brandString<SessionId>(architect))
    if (agent === undefined) throw new Error('expected the architect Agent to be live')

    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(PersistedSessionDataService)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolExecutor)
    const detail: MissionDetail = {
      id: brandString<MissionId>('mission-render'),
      title: 'Render',
      task: 'Render a stopped merge.',
      phase: 'design',
      applications: [],
      executors: [],
      tickets: [],
      passes: [],
      reviews: [],
      mergeSteps: [
        { step: 1, application: 'alpha', branch: 'mission/render-alpha', state: 'merged' },
        { step: 2, application: 'beta', branch: 'mission/render-beta', state: 'conflict' },
      ],
      marks: { application: 'beta', reason: 'conflict' },
      updatedAt: 1,
      architectRoute: null,
      leadRoute: null,
    }
    let recorded = detail
    ctx.tools.register(missionMergeTool({ merge: () => Promise.resolve(recorded) }))

    const result: ToolExecutionResult = await executeToolFixture(ctx, {
      signal: new AbortController().signal,
      callId: brandString<ToolCallId>('call-render'),
      name: 'mission_merge',
      arguments: {},
      agent,
    })

    expect(result.isError).toBe(false)
    const [block] = result.content
    if (block?.type !== 'text') throw new Error('expected a text tool result')
    expect(block.text).toContain('stopped at application "beta"')
    expect(block.text).toContain('in phase "design"')
    expect(brandString<SessionId>(architect)).toBe(agent.session.id)

    // The same conflict with a recorded reason renders it in place of the blank.
    recorded = {
      ...detail,
      mergeSteps: detail.mergeSteps.map(step => step.state === 'conflict' ? { ...step, reason: 'tracked.txt' } : step),
    }
    const withReason = await executeToolFixture(ctx, {
      signal: new AbortController().signal,
      callId: brandString<ToolCallId>('call-render-reason'),
      name: 'mission_merge',
      arguments: {},
      agent,
    })
    expect(withReason.isError).toBe(false)
    expect(withReason.content[0]?.type === 'text' ? withReason.content[0].text : '').toContain('tracked.txt')
  }, 120_000)
})
