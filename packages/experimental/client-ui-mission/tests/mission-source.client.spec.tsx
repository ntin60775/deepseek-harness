// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionDetail, MissionId, MissionSummary } from '@deepseek-ai/dsh-mission/types'
import { createMissionSource, type MissionSnapshot } from '../src/client/mission-source.ts'
import {
  applicable, deferred, detail, failed, gateRefused, mission, notApplicable, ok,
  type CreateCall, type DetailCall, type GateCall, type ListCall,
} from './remote-fixtures.client.ts'

/** Snapshot fields every list assertion shares while no row is selected. */
const idleDetail = { detail: { status: 'idle' }, confirming: false, gateFailed: false } as const

/** Scripted Remote calls the source can address. */
interface SourceBench {
  readonly list?: ListCall
  readonly create?: CreateCall
  readonly read?: DetailCall
  readonly gate?: GateCall
}

/**
 * Build a source with scripted Remote calls.
 * @param calls - the calls to script; each defaults to a successful stub.
 * @returns the source, the scripted calls, and the snapshot helper its hooks publish.
 */
function bench(calls: SourceBench = {}) {
  const listCall = vi.fn<ListCall>(calls.list ?? (async () => ok([])))
  const createCall = vi.fn<CreateCall>(calls.create ?? (async () => ok(mission('created'))))
  const readCall = vi.fn<DetailCall>(calls.read ?? (async id => ok(detail(id))))
  const gateCall = vi.fn<GateCall>(calls.gate ?? (async id => ok(detail(id, { phase: 'gates' }))))
  const source = createMissionSource({
    list: listCall, create: createCall, detail: readCall, confirmDesign: gateCall,
  })
  const snapshot = (): MissionSnapshot => source.hooks.missions.getSnapshot()
  return { source, listCall, createCall, readCall, gateCall, snapshot }
}

describe('mission source', () => {
  it('starts idle, reads once for the first subscriber, and publishes the rows', async () => {
    const pending = deferred<RemoteResult<MissionSummary[]>>()
    const read = mission('read')
    const { source, listCall, snapshot } = bench({ list: () => pending.promise })
    expect(snapshot()).toEqual({ status: 'idle', missions: [], submitting: false, ...idleDetail })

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
    const { source, snapshot } = bench({ list: async () => failed(), create: async () => failed() })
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
    const { source, snapshot } = bench({
      list: async () => {
        calls += 1
        return calls === 1 ? failed() : ok([read])
      },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('failed') })
    expect(snapshot().failure).toBe('load')

    await source.refresh()
    expect(snapshot()).toEqual({ status: 'ready', missions: [read], submitting: false, ...idleDetail })
    stop()
  })

  it('publishes a rejected read as a failed read', async () => {
    const { source, snapshot } = bench({ list: async () => { throw new Error('transport gone') } })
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
    const { source, snapshot } = bench({
      list: () => {
        calls += 1
        return calls === 1 ? earlier.promise : later.promise
      },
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
    const { source, snapshot } = bench({
      list: async () => {
        calls += 1
        if (calls === 1) return earlier.promise
        return ok([read])
      },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await source.refresh()
    expect(snapshot().status).toBe('ready')

    earlier.reject(new Error('late transport failure'))
    await earlier.promise.catch(() => {})
    await Promise.resolve()
    expect(snapshot()).toEqual({ status: 'ready', missions: [read], submitting: false, ...idleDetail })
    stop()
  })

  it('reports validation and host create failures and clears them on success', async () => {
    const stored = mission('stored')
    let result: RemoteResult<MissionSummary> = { ok: false, error: new RemoteError('mission/input-invalid', 'Invalid', { field: 'title' }) }
    const { source, createCall, snapshot } = bench({ create: async () => result })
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
    expect(snapshot()).toEqual({ status: 'ready', missions: [stored], submitting: false, ...idleDetail })
    stop()
  })

  it('reports a rejected create as a host failure', async () => {
    const { source, snapshot } = bench({ create: async () => { throw new Error('transport gone') } })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    await expect(source.create({ title: 'title', task: 'task' })).resolves.toEqual({ ok: false, reason: 'host' })
    expect(snapshot()).toMatchObject({ status: 'ready', submitting: false, failure: 'create' })
    stop()
  })

  it('reports the submitting state while a create call is in flight', async () => {
    const pending = deferred<RemoteResult<MissionSummary>>()
    const stored = mission('stored')
    const { source, snapshot } = bench({ create: () => pending.promise })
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
    const { source, snapshot } = bench({ list: () => pending.promise })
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

  it('reads the detail card of the mission the operator selects', async () => {
    const card = detail('m-card', { task: 'Ship it', preflight: applicable })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, readCall, snapshot } = bench({ read: () => pending.promise })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const selected = source.select(card.id)
    expect(snapshot()).toMatchObject({ detail: { status: 'loading', selected: card.id }, confirming: false, gateFailed: false })
    expect(readCall).toHaveBeenCalledWith(card.id)

    pending.resolve(ok(card))
    await selected
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })
    stop()
  })

  it('reports a failed detail read and reads again on the next selection', async () => {
    const card = detail('m-card')
    let reads = 0
    const { source, snapshot } = bench({
      read: async () => {
        reads += 1
        return reads === 1 ? failed() : ok(card)
      },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    await source.select(card.id)
    expect(snapshot().detail).toEqual({ status: 'failed', selected: card.id })

    await source.select(card.id)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })
    stop()
  })

  it('publishes a rejected detail read as a failed card', async () => {
    const { source, snapshot } = bench({ read: async () => { throw new Error('transport gone') } })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const lost = 'm-lost' as MissionId
    await source.select(lost)
    expect(snapshot().detail).toEqual({ status: 'failed', selected: lost })
    stop()
  })

  it('ignores a detail read a later selection superseded', async () => {
    const earlier = deferred<RemoteResult<MissionDetail>>()
    const later = deferred<RemoteResult<MissionDetail>>()
    let calls = 0
    const first = detail('m-first')
    const second = detail('m-second')
    const { source, snapshot } = bench({
      read: () => {
        calls += 1
        return calls === 1 ? earlier.promise : later.promise
      },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const firstRead = source.select(first.id)
    const secondRead = source.select(second.id)
    later.resolve(ok(second))
    await secondRead
    earlier.resolve(ok(first))
    await firstRead
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: second })
    stop()
  })

  it('publishes the confirmed detail and updates its row without another list read', async () => {
    const row = mission('m-gate', { phase: 'design' })
    const card = detail('m-gate', { preflight: applicable })
    const confirmed = detail('m-gate', { phase: 'gates', preflight: applicable })
    const { source, listCall, gateCall, snapshot } = bench({
      list: async () => ok([row]),
      read: async () => ok(card),
      gate: async () => ok(confirmed),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(row.id)

    await source.confirmDesign(row.id)
    expect(gateCall).toHaveBeenCalledWith(row.id)
    expect(snapshot().missions).toEqual([{ ...row, phase: 'gates' }])
    expect(snapshot().detail).toEqual({ status: 'ready', selected: row.id, value: confirmed })
    expect(snapshot()).toMatchObject({ confirming: false, gateFailed: false })
    expect(listCall).toHaveBeenCalledTimes(1)
    stop()
  })

  it('closes a not-applicable mission and publishes the closed detail', async () => {
    const row = mission('m-close', { phase: 'design' })
    const card = detail('m-close', { preflight: notApplicable })
    const closed = detail('m-close', { phase: 'closed', preflight: notApplicable })
    const { source, gateCall, snapshot } = bench({
      list: async () => ok([row]),
      read: async () => ok(card),
      gate: async () => ok(closed),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(row.id)

    await source.confirmDesign(row.id)
    expect(gateCall).toHaveBeenCalledWith(row.id)
    expect(snapshot().missions).toEqual([{ ...row, phase: 'closed' }])
    expect(snapshot().detail).toEqual({ status: 'ready', selected: row.id, value: closed })
    expect(snapshot()).toMatchObject({ confirming: false, gateFailed: false })
    stop()
  })

  it('reports a design gate as in flight until it settles', async () => {
    const card = detail('m-gate', { preflight: applicable })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({ read: async () => ok(card), gate: () => pending.promise })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const gate = source.confirmDesign(card.id)
    expect(snapshot()).toMatchObject({ confirming: true, gateFailed: false })
    pending.resolve(ok(detail('m-gate', { phase: 'gates' })))
    await gate
    expect(snapshot()).toMatchObject({ confirming: false, gateFailed: false })
    stop()
  })

  it('keeps the card and reports a refused design gate', async () => {
    const card = detail('m-gate', { preflight: applicable })
    const { source, gateCall, snapshot } = bench({ read: async () => ok(card), gate: async () => gateRefused() })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    await source.confirmDesign(card.id)
    expect(gateCall).toHaveBeenCalledWith(card.id)
    expect(snapshot()).toMatchObject({ confirming: false, gateFailed: true })
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })

    // A later selection drops the refusal copy with the card it belonged to.
    await source.select(card.id)
    expect(snapshot().gateFailed).toBe(false)
    stop()
  })

  it('reports a rejected design gate as a failure', async () => {
    const card = detail('m-gate', { preflight: applicable })
    const { source, snapshot } = bench({
      read: async () => ok(card),
      gate: async () => { throw new Error('transport gone') },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    await source.confirmDesign(card.id)
    expect(snapshot()).toMatchObject({ confirming: false, gateFailed: true })
    stop()
  })

  it('updates a confirmed row while the card follows the later selection', async () => {
    const first = mission('m-first', { phase: 'design' })
    const second = mission('m-second', { phase: 'design' })
    const firstCard = detail('m-first', { preflight: applicable })
    const secondCard = detail('m-second')
    const confirmed = detail('m-first', { phase: 'gates', preflight: applicable })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      gate: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const gate = source.confirmDesign(first.id)
    await source.select(second.id)
    pending.resolve(ok(confirmed))
    await gate
    expect(snapshot().missions).toEqual([{ ...first, phase: 'gates' }, second])
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
    expect(snapshot().confirming).toBe(false)
    stop()
  })

  it('drops a design gate failure for a mission the operator has left', async () => {
    const first = mission('m-first', { phase: 'design' })
    const second = mission('m-second', { phase: 'design' })
    const firstCard = detail('m-first', { preflight: applicable })
    const secondCard = detail('m-second')
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      gate: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const gate = source.confirmDesign(first.id)
    await source.select(second.id)
    pending.resolve(gateRefused())
    await gate
    expect(snapshot()).toMatchObject({ confirming: false, gateFailed: false })
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
    stop()
  })
})
