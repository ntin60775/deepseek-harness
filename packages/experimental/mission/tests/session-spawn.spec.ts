/**
 * Acceptance K2.1: creating a Mission spawns exactly one architect Session in
 * the configured repository, pins the configured architect route as the
 * Session's single logged model selection, records no model field in the
 * header, delivers the architect prompt, and stores the Session identity.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { missionHarness, type MissionHarness } from './harness.ts'

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(): Promise<MissionHarness> {
  const harness = await missionHarness()
  active.push(harness)
  return harness
}

/** Text blocks of one user message joined for content assertions. */
function messageText(event: SessionEvent): string {
  if (event.type !== 'user/message') throw new Error(`expected a user message, got "${event.type}"`)
  return event.data.content.map(part => part.type === 'text' ? part.text : '').join('\n')
}

describe('Mission architect Session spawn', () => {
  it('creates exactly one Session in the configured repository with the pinned architect route', async () => {
    const harness = await open()
    const task = 'Add preflight verdicts to the mission host service.'
    await harness.service.remoteCreate({ title: 'Preflight mission', task })

    const sessions = harness.liveSessions()
    expect(sessions).toHaveLength(1)
    const session = sessions[0]
    if (session === undefined) throw new Error('expected the architect Session to be live')
    expect(session.header.cwd).toBe(harness.config.repository)
    expect(session.header.cwd).toBe(harness.repository)

    const events = await harness.sessionEvents(session.id)
    const selections = events.filter(event => event.type === 'model/selection')
    expect(selections).toHaveLength(1)
    const selection = selections[0]
    if (selection === undefined || selection.type !== 'model/selection') {
      throw new Error('expected one model/selection event')
    }
    // Expected value written out by hand from the configured architect route.
    expect(selection.data).toEqual({
      provider: 'test-provider',
      model: 'architect',
      reasoningEffort: 'high',
    })
    expect(selection.data).toEqual(harness.config.roles.architect)
  })

  it('records no model field on the Session header', async () => {
    const harness = await open()
    await harness.service.remoteCreate({ title: 'Header mission', task: 'Design the header shape.' })

    const [session] = harness.liveSessions()
    if (session === undefined) throw new Error('expected the architect Session to be live')
    const headerKeys = Object.keys(session.header)
    expect(headerKeys).not.toContain('provider')
    expect(headerKeys).not.toContain('model')
    expect(headerKeys).not.toContain('reasoningEffort')
  })

  it('delivers the operator task and the preflight tool name as the first user message', async () => {
    const harness = await open()
    const task = 'Add preflight verdicts to the mission host service.'
    await harness.service.remoteCreate({ title: 'Prompt mission', task })

    const [session] = harness.liveSessions()
    if (session === undefined) throw new Error('expected the architect Session to be live')
    const events = await harness.sessionEvents(session.id)
    const messages = events.filter(event => event.type === 'user/message')
    expect(messages).toHaveLength(1)
    const [first] = messages
    if (first === undefined) throw new Error('expected a first user message')
    const text = messageText(first)
    expect(text).toContain(task)
    expect(text).toContain('mission_preflight')
  })

  it('records the Mission when its Session is no longer live before the flush', async () => {
    const harness = await open()
    let prompted = false
    harness.ctx.on('session/event', (_session, event) => {
      if (event.type === 'user/message') prompted = true
    })
    const liveGet = harness.ctx.sessions.get.bind(harness.ctx.sessions)
    vi.spyOn(harness.ctx.sessions, 'get').mockImplementation((id) => {
      const session = liveGet(id)
      // Simulate a Session detached between prompt admission and the flush checkpoint.
      return prompted ? undefined : session
    })

    const summary = await harness.service.remoteCreate({ title: 'Detached mission', task: 'Skip the flush.' })

    expect(summary.phase).toBe('design')
    expect(harness.readRecord(summary.id).sessions.architect).toBeDefined()
  })

  it('stores the architect Session identity on the Mission record', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({ title: 'Linked mission', task: 'Link the Session.' })

    const [session] = harness.liveSessions()
    if (session === undefined) throw new Error('expected the architect Session to be live')
    const record = harness.readRecord(summary.id)
    expect(record.sessions.architect).toBe(session.id)
    expect(record.sessions.executors).toEqual([])
  })
})
