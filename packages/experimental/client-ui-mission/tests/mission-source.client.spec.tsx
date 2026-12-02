// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionSummary } from '@deepseek-ai/dsh-mission/types'
import { createMissionSource, type MissionSnapshot } from '../src/client/mission-source.ts'
import { deferred, failed, mission, ok, type CreateCall, type ListCall } from './remote-fixtures.client.ts'

/**
 * Build a source with scripted Remote calls.
 * @param list - list call the source addresses.
 * @param create - create call the source addresses.
 * @returns the source and the snapshot helper its hooks publish.
 */
function bench(list: ListCall = async () => ok([]), create: CreateCall = async () => ok(mission('created'))) {
  const listCall = vi.fn<ListCall>(list)
  const createCall = vi.fn<CreateCall>(create)
  const source = createMissionSource({ list: listCall, create: createCall })
  const snapshot = (): MissionSnapshot => source.hooks.missions.getSnapshot()
  return { source, listCall, createCall, snapshot }
}

describe('mission source', () => {
  it('starts idle, reads once for the first subscriber, and publishes the rows', async () => {
    const pending = deferred<RemoteResult<MissionSummary[]>>()
    const read = mission('read')
    const { source, listCall, snapshot } = bench(() => pending.promise)
    expect(snapshot()).toEqual({ status: 'idle', missions: [], submitting: false })

    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = source.hooks.missions.subscribe(first)
    expect(snapshot().status).toBe('loading')
    const stopSecond = source.hooks.missions.subscribe(second)
    // The second subscriber joins the read the first already started.
    expect(listCall).toHaveBeenCalledTimes(1)

    pending.resolve(ok([read]))
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    expect(snapshot().missions).toEqual([read])
    expect(first).toHaveBeenCalled()
    expect(second).toHaveBeenCalled()

    stopFirst()
    stopSecond()
    expect(snapshot().missions).toEqual([read])
  })

  it('clears the last create failure on demand and stays quiet without one', async () => {
    const { source, snapshot } = bench(async () => failed(), async () => failed())
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('failed') })
    const outcome = await source.create({ title: 'Release', task: 'Ship it' })
    expect(outcome).toEqual({ ok: false, reason: 'host' })
    expect(snapshot().failure).toBe('create')

    const listener = vi.fn()
    const stopSecond = source.hooks.missions.subscribe(listener)
    source.clearFailure()
    expect(snapshot().failure).toBeUndefined()
    expect(snapshot().status).toBe('failed')
    // Nothing to clear: a second dismissal publishes nothing.
    listener.mockClear()
    source.clearFailure()
    expect(listener).not.toHaveBeenCalled()
    stopSecond()
    stop()
  })

  it('publishes a Remote failure as a failed read and recovers on refresh', async () => {
    const read = mission('recovered')
    let calls = 0
    const { source, snapshot } = bench(async () => {
      calls += 1
      return calls === 1 ? failed() : ok([read])
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('failed') })
    expect(snapshot().failure).toBe('load')

    await source.refresh()
    expect(snapshot()).toEqual({ status: 'ready', missions: [read], submitting: false })
    stop()
  })

  it('publishes a rejected read as a failed read', async () => {
    const { source, snapshot } = bench(async () => { throw new Error('transport gone') })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('failed') })
    expect(snapshot().failure).toBe('load')
    stop()
  })

  it('ignores a read a newer request superseded', async () => {
    const earlier = deferred<RemoteResult<MissionSummary[]>>()
    const later = deferred<RemoteResult<MissionSummary[]>>()
    let calls = 0
    const newer = mission('newer')
    const { source, snapshot } = bench(() => {
      calls += 1
      return calls === 1 ? earlier.promise : later.promise
    })
    const stop = source.hooks.missions.subscribe(() => {})
    const refresh = source.refresh()
    later.resolve(ok([newer]))
    await refresh
    expect(snapshot().missions).toEqual([newer])

    earlier.resolve(ok([mission('older')]))
    await earlier.promise
    await Promise.resolve()
    expect(snapshot().missions).toEqual([newer])
    stop()
  })

  it('publishes no late rejection from a superseded read', async () => {
    const earlier = deferred<RemoteResult<MissionSummary[]>>()
    const read = mission('current')
    let calls = 0
    const { source, snapshot } = bench(async () => {
      calls += 1
      if (calls === 1) return earlier.promise
      return ok([read])
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await source.refresh()
    expect(snapshot().status).toBe('ready')

    earlier.reject(new Error('late transport failure'))
    await earlier.promise.catch(() => {})
    await Promise.resolve()
    expect(snapshot()).toEqual({ status: 'ready', missions: [read], submitting: false })
    stop()
  })

  it('reports validation and host create failures and clears them on success', async () => {
    const stored = mission('stored')
    let result: RemoteResult<MissionSummary> = { ok: false, error: new RemoteError('mission/input-invalid', 'Invalid', { field: 'title' }) }
    const { source, createCall, snapshot } = bench(undefined, async () => result)
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    await expect(source.create({ title: ' ', task: 'task' })).resolves.toEqual({ ok: false, reason: 'invalid' })
    expect(snapshot()).toMatchObject({ submitting: false, failure: 'create' })
    expect(createCall).toHaveBeenCalledWith({ title: ' ', task: 'task' })

    result = failed()
    await expect(source.create({ title: 'title', task: 'task' })).resolves.toEqual({ ok: false, reason: 'host' })
    expect(snapshot()).toMatchObject({ submitting: false, failure: 'create' })

    result = ok(stored)
    await expect(source.create({ title: 'title', task: 'task' })).resolves.toEqual({ ok: true })
    expect(snapshot()).toEqual({ status: 'ready', missions: [stored], submitting: false })
    stop()
  })

  it('reports a rejected create as a host failure', async () => {
    const { source, snapshot } = bench(undefined, async () => { throw new Error('transport gone') })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    await expect(source.create({ title: 'title', task: 'task' })).resolves.toEqual({ ok: false, reason: 'host' })
    expect(snapshot()).toMatchObject({ status: 'ready', submitting: false, failure: 'create' })
    stop()
  })

  it('reports the submitting state while a create call is in flight', async () => {
    const pending = deferred<RemoteResult<MissionSummary>>()
    const stored = mission('stored')
    const { source, snapshot } = bench(undefined, () => pending.promise)
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const created = source.create({ title: 'title', task: 'task' })
    expect(snapshot()).toMatchObject({ submitting: true })
    pending.resolve(ok(stored))
    await expect(created).resolves.toEqual({ ok: true })
    expect(snapshot()).toMatchObject({ submitting: false, missions: [stored] })
    stop()
  })

  it('keeps a created mission when a read requested before it settles', async () => {
    const pending = deferred<RemoteResult<MissionSummary[]>>()
    const stored = mission('created')
    const { source, snapshot } = bench(() => pending.promise)
    const stop = source.hooks.missions.subscribe(() => {})
    expect(snapshot().status).toBe('loading')

    await expect(source.create({ title: 'title', task: 'task' })).resolves.toEqual({ ok: true })
    expect(snapshot().missions).toEqual([stored])

    pending.resolve(ok([]))
    await pending.promise
    await Promise.resolve()
    expect(snapshot().missions).toEqual([stored])
    stop()
  })
})
