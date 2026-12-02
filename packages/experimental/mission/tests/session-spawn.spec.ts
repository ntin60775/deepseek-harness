/**
 * Acceptance K2.1: creating a Mission spawns exactly one architect Session in
 * the configured repository, pins the configured architect route as the
 * Session's single logged model selection, records no model field in the
 * header, delivers the architect prompt, and stores the Session identity.
 *
 * Failure paths keep the spawn honest: a route that cannot be pinned removes
 * the Session and stores no Mission; a prompt that is not acknowledged fails
 * after the durable record exists.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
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

describe('Mission architect route without a reasoning effort', () => {
  it('spawns the Session and logs a selection with no reasoningEffort key', async () => {
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: {
          architect: { provider: 'test-provider', model: 'architect' },
          lead: base.roles.lead,
          executor: base.roles.executor,
        },
        executor: base.executor,
        validationPool: base.validationPool,
      }),
    })

    const summary = await harness.service.remoteCreate({
      title: 'Effortless route',
      task: 'Start a Session on a model without effort tiers.',
    })

    const [session] = harness.liveSessions()
    if (session === undefined) throw new Error('expected the architect Session to be live')
    const events = await harness.sessionEvents(session.id)
    const selections = events.filter(event => event.type === 'model/selection')
    expect(selections).toHaveLength(1)
    const selection = selections[0]
    if (selection === undefined || selection.type !== 'model/selection') {
      throw new Error('expected one model/selection event')
    }
    expect(selection.data).toEqual({ provider: 'test-provider', model: 'architect' })
    expect(Object.hasOwn(selection.data, 'reasoningEffort')).toBe(false)
    expect(harness.readRecord(summary.id).sessions.architect).toBe(session.id)
  })
})

describe('Mission architect Session failure', () => {
  it('reports a Session that could not be created as a named Remote failure', async () => {
    const harness = await open()
    vi.spyOn(harness.sessionController, 'create').mockRejectedValueOnce(new Error('repository is not writable'))

    const rejection = await harness.service.remoteCreate({ title: 'Release', task: 'Ship it' })
      .then(() => undefined, (error: unknown) => error)

    expect(rejection).toMatchObject({
      name: 'RemoteError',
      code: 'mission/session-failed',
      details: { reason: 'repository is not writable' },
    })
    expect(await harness.service.remoteList()).toEqual([])
  })

  it('removes the created Session and stores no Mission when the route cannot be pinned', async () => {
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: {
          architect: { provider: 'test-provider', model: 'architect', reasoningEffort: 'ultra' },
          lead: base.roles.lead,
          executor: base.roles.executor,
        },
        executor: base.executor,
        validationPool: base.validationPool,
      }),
    })
    const remove = vi.spyOn(harness.sessionController, 'delete')

    await expect(harness.service.remoteCreate({ title: 'Bad route', task: 'Fail the route.' }))
      .rejects.toMatchObject({
        name: 'RemoteError',
        code: 'mission/session-failed',
        details: { reason: 'provider "test-provider" model "architect" does not support reasoning effort "ultra"' },
      })

    const [deletion] = remove.mock.calls
    const sessionId = deletion?.[0]?.sessionId
    if (sessionId === undefined) throw new Error('expected the failed Session to be deleted')
    expect(harness.ctx.sessions.get(sessionId)).toBeUndefined()
    expect(harness.liveSessions()).toEqual([])
    await expect(harness.service.remoteList()).resolves.toEqual([])
  })

  it('reports a Session that could not be removed together with the route failure', async () => {
    const harness = await open({
      configure: base => ({
        repository: base.repository,
        applications: base.applications,
        roles: {
          architect: { provider: 'test-provider', model: 'architect', reasoningEffort: 'ultra' },
          lead: base.roles.lead,
          executor: base.roles.executor,
        },
        executor: base.executor,
        validationPool: base.validationPool,
      }),
    })
    vi.spyOn(harness.sessionController, 'delete').mockRejectedValueOnce(new Error('session is locked'))

    const failure = await harness.service.remoteCreate({ title: 'Bad route', task: 'Fail the route.' })
      .then(() => undefined, (error: unknown) => error)

    expect(failure).toMatchObject({
      name: 'RemoteError',
      code: 'mission/session-failed',
      details: { reason: 'provider "test-provider" model "architect" does not support reasoning effort "ultra"' },
    })
    expect(String(failure)).toContain('could not be removed: session is locked')
    expect(harness.liveSessions()).toHaveLength(1)
  })

  it('reports a non-Error route failure with its string form', async () => {
    const harness = await open()
    vi.spyOn(harness.sessionController, 'selectModel').mockRejectedValueOnce('route rejected')

    await expect(harness.service.remoteCreate({ title: 'Bad route', task: 'Fail the route.' }))
      .rejects.toMatchObject({
        name: 'RemoteError',
        code: 'mission/session-failed',
        details: { reason: 'route rejected' },
      })
    await expect(harness.service.remoteList()).resolves.toEqual([])
  })

  it('rejects after the record exists when the prompt flush is not acknowledged', async () => {
    const harness = await open()
    vi.spyOn(harness.ctx.sessions, 'flush').mockResolvedValueOnce(false)

    const failure = await harness.service.remoteCreate({ title: 'Unflushed mission', task: 'Lose the flush.' })
      .then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ name: 'RemoteError', code: 'mission/session-failed' })
    expect(String(failure)).toContain('did not acknowledge the durable flush')

    const rows = await harness.service.remoteList()
    expect(rows).toHaveLength(1)
    const [row] = rows
    if (row === undefined) throw new Error('expected the durable record to survive the prompt failure')
    expect(harness.readRecord(row.id).phase).toBe('design')
  })

  it('rejects after the record exists when the prompt transport fails', async () => {
    const harness = await open()
    vi.spyOn(harness.sessionController, 'prompt').mockRejectedValueOnce(new Error('prompt transport offline'))

    await expect(harness.service.remoteCreate({ title: 'Unprompted mission', task: 'Lose the prompt.' }))
      .rejects.toMatchObject({
        name: 'RemoteError',
        code: 'mission/session-failed',
        details: { reason: 'prompt transport offline' },
      })
    await expect(harness.service.remoteList()).resolves.toHaveLength(1)
  })

  it('rejects after the record exists when the Session vanished before the flush', async () => {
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

    const failure = await harness.service.remoteCreate({ title: 'Detached mission', task: 'Lose the Session.' })
      .then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ name: 'RemoteError', code: 'mission/session-failed' })
    expect(String(failure)).toContain('is not registered in the Session store')
    await expect(harness.service.remoteList()).resolves.toHaveLength(1)
  })
})
