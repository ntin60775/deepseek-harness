/**
 * Rollback contract of the fixture Agent factory: a failed setup leaves no
 * live Session and no registered Agent, matching the production AgentLoop
 * factory. The controller path proves the same through `session.create` with
 * a preset the fake roster refuses to mount.
 *
 * spec: docs/plans/mission-harness-session-rollback.md#готово — Г1: откат фикстуры
 * target: issue-18 — failed Agent preset mount leaves a live Session registered
 */
import { afterEach, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { missionHarness, type MissionHarness, type MissionHarnessOptions } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(options?: MissionHarnessOptions): Promise<MissionHarness> {
  const harness = await missionHarness(options)
  active.push(harness)
  return harness
}

describe('fixture Agent factory rollback', () => {
  it('a failed setup rejects with the same error and leaves no Session or Agent', async () => {
    const harness = await open()
    const marker = new Error('setup refused')

    await expect(harness.ctx.agents.create({
      sessionId: brandString<SessionId>('fixture-setup-failure'),
      setup: () => { throw marker },
    })).rejects.toBe(marker)

    expect(harness.liveSessions()).toEqual([])
    expect(harness.ctx.agents.list()).toEqual([])
  })

  it('a create with an unmountable preset leaves the live Session list unchanged', async () => {
    const harness = await open({ presets: ['standard'] })
    const before = harness.liveSessions().map(session => session.id)

    const failure = await harness.sessionController.create({
      cwd: harness.repository,
      agentPreset: 'missing-preset',
      origin: 'mission',
    }).then(() => undefined, (error: unknown) => error)

    // Pin the refusal to the preset mount failure, not an earlier validation.
    expect(failure).toMatchObject({ name: 'RemoteError', code: 'gateway/internal' })
    expect(String(failure)).toContain('unknown preset missing-preset')
    expect(harness.liveSessions().map(session => session.id)).toEqual(before)
  })
})
