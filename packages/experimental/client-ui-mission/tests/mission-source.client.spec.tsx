// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionDetail, MissionExecutorLine, MissionId, MissionSummary } from '@deepseek-ai/dsh-mission/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  createMissionSource, type MissionReviewFailure, type MissionRouteFailure, type MissionSnapshot,
  type MissionTicketFailure,
} from '../src/client/mission-source.ts'
import type {
  MissionPassReviewRequest, MissionRouteChangeRequest, MissionTicketAcceptRequest,
} from '@deepseek-ai/dsh-mission/types'
import {
  applicable, deferred, detail, executor, executorLine, failed, gateRefused, leadSession, mergeStep, mission,
  modelCatalog, notApplicable, ok, pass, review, route, ticket,
  type AcceptCall, type CatalogCall, type CreateCall, type DeleteCall, type DetailCall, type ExecutorLinesCall,
  type GateCall, type ListCall, type ReviewCall, type RouteCall,
} from './remote-fixtures.client.ts'

/** Snapshot fields every list assertion shares while no row is selected. */
const idleChannels = {
  detail: { status: 'idle' }, confirming: false, gateFailed: false,
  catalog: { status: 'idle' },
  routes: { architect: { saving: false, failure: null }, lead: { saving: false, failure: null } },
  acceptingTicket: null,
  acceptFailure: null,
  reviewing: null,
  reviewFailure: null,
  executors: { status: 'idle' },
  deleting: null,
  deleteFailure: null,
} as const

/** Scripted Remote calls the source can address. */
interface SourceBench {
  readonly list?: ListCall
  readonly create?: CreateCall
  readonly read?: DetailCall
  readonly gate?: GateCall
  readonly catalog?: CatalogCall
  readonly route?: RouteCall
  readonly lead?: RouteCall
  readonly accept?: AcceptCall
  readonly review?: ReviewCall
  readonly lines?: ExecutorLinesCall
  readonly delete?: DeleteCall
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
  const catalogCall = vi.fn<CatalogCall>(calls.catalog ?? (async () => ok(modelCatalog)))
  const routeCall = vi.fn<RouteCall>(calls.route ?? (async request => ok(detail(request.id, {
    architectRoute: {
      provider: request.provider,
      model: request.model,
      ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
    },
  }))))
  const leadCall = vi.fn<RouteCall>(calls.lead ?? (async request => ok(detail(request.id, {
    leadSession,
    leadRoute: {
      provider: request.provider,
      model: request.model,
      ...request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort },
    },
  }))))
  const acceptCall = vi.fn<AcceptCall>(calls.accept ?? (async request => ok(detail(request.id, {
    tickets: [ticket(request.ticket, { accepted: true })],
  }))))
  const reviewCall = vi.fn<ReviewCall>(calls.review ?? (async request => ok(detail(request.id, {
    reviews: [review(request.application, { decision: request.decision })],
  }))))
  const linesCall = vi.fn<ExecutorLinesCall>(calls.lines ?? (async () => ok([])))
  const deleteCall = vi.fn<DeleteCall>(calls.delete ?? (async () => ok(undefined)))
  const source = createMissionSource({
    list: listCall,
    create: createCall,
    detail: readCall,
    confirmDesign: gateCall,
    modelCatalog: catalogCall,
    setArchitectRoute: routeCall,
    setLeadRoute: leadCall,
    acceptTicket: acceptCall,
    reviewPass: reviewCall,
    executorLines: linesCall,
    deleteMission: deleteCall,
  })
  const snapshot = (): MissionSnapshot => source.hooks.missions.getSnapshot()
  return {
    source, listCall, createCall, readCall, gateCall, catalogCall, routeCall, leadCall, acceptCall, reviewCall, linesCall,
    deleteCall, snapshot,
  }
}

describe('mission source', () => {
  it('starts idle, reads once for the first subscriber, and publishes the rows', async () => {
    const pending = deferred<RemoteResult<MissionSummary[]>>()
    const read = mission('read')
    const { source, listCall, snapshot } = bench({ list: () => pending.promise })
    expect(snapshot()).toEqual({ status: 'idle', missions: [], submitting: false, ...idleChannels })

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
    expect(snapshot()).toEqual({ status: 'ready', missions: [read], submitting: false, ...idleChannels })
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
    expect(snapshot()).toEqual({ status: 'ready', missions: [read], submitting: false, ...idleChannels })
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
    expect(snapshot()).toEqual({ status: 'ready', missions: [stored], submitting: false, ...idleChannels })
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

  it('loads the model catalog for the route picker', async () => {
    const { source, catalogCall, snapshot } = bench()
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const loading = source.loadCatalog()
    expect(snapshot().catalog).toEqual({ status: 'loading' })
    await loading
    expect(snapshot().catalog).toEqual({ status: 'ready', value: modelCatalog })
    expect(catalogCall).toHaveBeenCalledTimes(1)
    stop()
  })

  it('publishes a failed and a rejected catalog read', async () => {
    let calls = 0
    const { source, snapshot } = bench({
      catalog: async () => {
        calls += 1
        if (calls === 1) return failed()
        throw new Error('transport gone')
      },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    await source.loadCatalog()
    expect(snapshot().catalog).toEqual({ status: 'failed' })
    await source.loadCatalog()
    expect(snapshot().catalog).toEqual({ status: 'failed' })
    stop()
  })

  it('stores one architect route and publishes the returned detail', async () => {
    const card = detail('m-route', { architectRoute: route() })
    const confirmed = detail('m-route', { architectRoute: route({ model: 'deepseek-reasoner', reasoningEffort: 'high' }) })
    const { source, routeCall, listCall, snapshot } = bench({
      list: async () => ok([mission('m-route', { phase: 'design' })]),
      read: async () => ok(card),
      route: async () => ok(confirmed),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const request: MissionRouteChangeRequest = {
      id: card.id, provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high',
    }
    const stored = source.setArchitectRoute(request)
    expect(snapshot()).toMatchObject({ routes: { architect: { saving: true, failure: null } } })
    await expect(stored).resolves.toBe(true)
    expect(routeCall).toHaveBeenCalledWith(request)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: confirmed })
    expect(snapshot()).toMatchObject({ routes: { architect: { saving: false, failure: null } } })
    expect(listCall).toHaveBeenCalledTimes(1)
    stop()
  })

  it('maps every route failure the Host names and clears it on the next selection', async () => {
    const card = detail('m-route', { architectRoute: route() })
    // Each row keeps its literal error code, so the tuple stays a namespace-specific RemoteResult failure.
    const failures: readonly (readonly [RouteCall, MissionRouteFailure])[] = [
      [async () => ({ ok: false, error: new RemoteError('mission/architect-unavailable', 'No session', { missionId: 'm-route' }) }), 'architect-unavailable'],
      [async () => ({ ok: false, error: new RemoteError('mission/not-found', 'Gone', { missionId: 'm-route' }) }), 'not-found'],
      [async () => ({ ok: false, error: new RemoteError('session/model-unavailable', 'Offline', { provider: 'deepseek', model: 'deepseek-chat' }) }), 'model-unavailable'],
      [async () => ({ ok: false, error: new RemoteError('gateway/internal', 'Unavailable', {}) }), 'host'],
    ]
    for (const [route, expected] of failures) {
      const { source, snapshot } = bench({ read: async () => ok(card), route })
      const stop = source.hooks.missions.subscribe(() => {})
      await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
      await source.select(card.id)

      await expect(source.setArchitectRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-chat' })).resolves.toBe(false)
      expect(snapshot()).toMatchObject({ routes: { architect: { saving: false, failure: expected } } })
      expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })

      await source.select(card.id)
      expect(snapshot().routes.architect.failure).toBeNull()
      stop()
    }
  })

  it('reports a rejected route change as a host failure', async () => {
    const card = detail('m-route', { architectRoute: route() })
    const { source, snapshot } = bench({
      read: async () => ok(card),
      route: async () => { throw new Error('transport gone') },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    await expect(source.setArchitectRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-chat' })).resolves.toBe(false)
    expect(snapshot()).toMatchObject({ routes: { architect: { saving: false, failure: 'host' } } })
    stop()
  })

  it('keeps the card of a later selection when a route change settles', async () => {
    const first = mission('m-first', { phase: 'design' })
    const second = mission('m-second', { phase: 'design' })
    const firstCard = detail('m-first', { architectRoute: route() })
    const secondCard = detail('m-second')
    const confirmed = detail('m-first', { architectRoute: route({ model: 'deepseek-reasoner', reasoningEffort: 'high' }) })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      route: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const saving = source.setArchitectRoute({ id: first.id, provider: 'deepseek', model: 'deepseek-reasoner' })
    await source.select(second.id)
    pending.resolve(ok(confirmed))
    await expect(saving).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
    expect(snapshot()).toMatchObject({ routes: { architect: { saving: false, failure: null } } })
    stop()
  })

  it('stores the lead route and publishes the returned detail', async () => {
    const card = detail('m-lead', { leadSession, leadRoute: route() })
    const confirmed = detail('m-lead', { leadSession, leadRoute: route({ model: 'deepseek-reasoner', reasoningEffort: 'high' }) })
    const { source, leadCall, routeCall, listCall, snapshot } = bench({
      list: async () => ok([mission('m-lead', { phase: 'design' })]),
      read: async () => ok(card),
      lead: async () => ok(confirmed),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const request: MissionRouteChangeRequest = {
      id: card.id, provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high',
    }
    const stored = source.setLeadRoute(request)
    expect(snapshot()).toMatchObject({ routes: { lead: { saving: true, failure: null } } })
    await expect(stored).resolves.toBe(true)
    expect(leadCall).toHaveBeenCalledWith(request)
    expect(routeCall).not.toHaveBeenCalled()
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: confirmed })
    expect(snapshot()).toMatchObject({ routes: { lead: { saving: false, failure: null } } })
    expect(listCall).toHaveBeenCalledTimes(1)
    stop()
  })

  it('maps a missing lead session and clears it on the next selection', async () => {
    const card = detail('m-lead', { leadSession, leadRoute: route() })
    const { source, snapshot } = bench({
      read: async () => ok(card),
      lead: async () => ({
        ok: false,
        error: new RemoteError('mission/lead-unavailable', 'No lead', { missionId: 'm-lead' }),
      }),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    await expect(source.setLeadRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-chat' })).resolves.toBe(false)
    expect(snapshot()).toMatchObject({ routes: { lead: { saving: false, failure: 'lead-unavailable' } } })
    expect(snapshot().routes.architect.failure).toBeNull()
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })

    await source.select(card.id)
    expect(snapshot().routes.lead.failure).toBeNull()
    stop()
  })

  it('accepts one ticket and publishes the returned detail', async () => {
    const card = detail('m-slice', { phase: 'slicing', tickets: [ticket('t-1'), ticket('t-2')] })
    const accepted = detail('m-slice', {
      phase: 'slicing',
      tickets: [ticket('t-1', { accepted: true }), ticket('t-2')],
    })
    const { source, acceptCall, listCall, snapshot } = bench({
      list: async () => ok([mission('m-slice', { phase: 'slicing' })]),
      read: async () => ok(card),
      accept: async () => ok(accepted),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const request: MissionTicketAcceptRequest = { id: card.id, ticket: 't-1' }
    const accepting = source.acceptTicket(request)
    expect(snapshot()).toMatchObject({ acceptingTicket: 't-1', acceptFailure: null })
    await expect(accepting).resolves.toBe(true)
    expect(acceptCall).toHaveBeenCalledWith(request)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: accepted })
    expect(snapshot()).toMatchObject({ acceptingTicket: null, acceptFailure: null })
    expect(listCall).toHaveBeenCalledTimes(1)
    stop()
  })

  it('maps ticket acceptance failures and clears them on the next selection', async () => {
    const card = detail('m-slice', { phase: 'slicing', tickets: [ticket('t-1')] })
    const failures: readonly (readonly [AcceptCall, MissionTicketFailure])[] = [
      [async () => ({
        ok: false,
        error: new RemoteError('mission/ticket-not-found', 'Gone', { missionId: 'm-slice', ticket: 't-1' }),
      }), 'ticket-not-found'],
      [async () => ({
        ok: false,
        error: new RemoteError('mission/not-found', 'Gone', { missionId: 'm-slice' }),
      }), 'not-found'],
      [async () => ({
        ok: false,
        error: new RemoteError('gateway/internal', 'Unavailable', {}),
      }), 'host'],
    ]
    for (const [accept, expected] of failures) {
      const { source, snapshot } = bench({ read: async () => ok(card), accept })
      const stop = source.hooks.missions.subscribe(() => {})
      await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
      await source.select(card.id)

      await expect(source.acceptTicket({ id: card.id, ticket: 't-1' })).resolves.toBe(false)
      expect(snapshot()).toMatchObject({ acceptingTicket: null, acceptFailure: expected })
      expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })

      await source.select(card.id)
      expect(snapshot().acceptFailure).toBeNull()
      stop()
    }
  })

  it('reports a rejected ticket acceptance as a host failure', async () => {
    const card = detail('m-slice', { phase: 'slicing', tickets: [ticket('t-1')] })
    const { source, snapshot } = bench({
      read: async () => ok(card),
      accept: async () => { throw new Error('transport gone') },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    await expect(source.acceptTicket({ id: card.id, ticket: 't-1' })).resolves.toBe(false)
    expect(snapshot()).toMatchObject({ acceptingTicket: null, acceptFailure: 'host' })
    stop()
  })

  it('keeps the card of a later selection when an acceptance settles', async () => {
    const first = mission('m-first', { phase: 'slicing' })
    const second = mission('m-second', { phase: 'slicing' })
    const firstCard = detail('m-first', { phase: 'slicing', tickets: [ticket('t-1')] })
    const secondCard = detail('m-second', { phase: 'slicing' })
    const accepted = detail('m-first', { phase: 'slicing', tickets: [ticket('t-1', { accepted: true })] })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      accept: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const accepting = source.acceptTicket({ id: first.id, ticket: 't-1' })
    await source.select(second.id)
    pending.resolve(ok(accepted))
    await expect(accepting).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
    expect(snapshot()).toMatchObject({ acceptingTicket: null, acceptFailure: null })
    stop()
  })

  it('returns after a newer save for the same role supersedes an earlier one', async () => {
    const card = detail('m-route', { architectRoute: route() })
    const earlier = deferred<RemoteResult<MissionDetail>>()
    const later = deferred<RemoteResult<MissionDetail>>()
    let calls = 0
    const newerCard = detail('m-route', { architectRoute: route({ reasoningEffort: 'high' }) })
    const { source, snapshot } = bench({
      read: async () => ok(card),
      route: () => {
        calls += 1
        return calls === 1 ? earlier.promise : later.promise
      },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const older = source.setArchitectRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-reasoner' })
    const newer = source.setArchitectRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'high' })
    later.resolve(ok(newerCard))
    await expect(newer).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: newerCard })

    earlier.resolve(ok(detail('m-route', { architectRoute: route({ model: 'deepseek-reasoner' }) })))
    await expect(older).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: newerCard })
    stop()
  })

  it('keeps the loading card when an architect route save settles', async () => {
    const card = detail('m-route', { architectRoute: route() })
    const pendingSave = deferred<RemoteResult<MissionDetail>>()
    const pendingRead = deferred<RemoteResult<MissionDetail>>()
    let reads = 0
    const { source, snapshot } = bench({
      read: () => {
        reads += 1
        return reads === 1 ? Promise.resolve(ok(card)) : pendingRead.promise
      },
      route: () => pendingSave.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const saving = source.setArchitectRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-reasoner' })
    const reread = source.select(card.id)
    expect(snapshot().detail).toEqual({ status: 'loading', selected: card.id })

    pendingSave.resolve(ok(detail('m-route', { architectRoute: route({ model: 'deepseek-reasoner' }) })))
    await expect(saving).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'loading', selected: card.id })
    pendingRead.resolve(ok(card))
    await reread
    stop()
  })

  it('keeps the loading card when a lead route save settles', async () => {
    const card = detail('m-lead', { leadSession, leadRoute: route() })
    const pendingSave = deferred<RemoteResult<MissionDetail>>()
    const pendingRead = deferred<RemoteResult<MissionDetail>>()
    let reads = 0
    const { source, snapshot } = bench({
      read: () => {
        reads += 1
        return reads === 1 ? Promise.resolve(ok(card)) : pendingRead.promise
      },
      lead: () => pendingSave.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const saving = source.setLeadRoute({ id: card.id, provider: 'deepseek', model: 'deepseek-reasoner' })
    const reread = source.select(card.id)
    expect(snapshot().detail).toEqual({ status: 'loading', selected: card.id })

    pendingSave.resolve(ok(detail('m-lead', { leadSession, leadRoute: route({ model: 'deepseek-reasoner' }) })))
    await expect(saving).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'loading', selected: card.id })
    pendingRead.resolve(ok(card))
    await reread
    stop()
  })

  it('drops an acceptance failure for a mission the operator has left', async () => {
    const first = mission('m-slice', { phase: 'slicing' })
    const second = mission('m-other', { phase: 'design' })
    const firstCard = detail('m-slice', { phase: 'slicing', tickets: [ticket('t-1')] })
    const secondCard = detail('m-other')
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      accept: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const accepting = source.acceptTicket({ id: first.id, ticket: 't-1' })
    await source.select(second.id)
    pending.resolve({
      ok: false,
      error: new RemoteError('mission/ticket-not-found', 'Gone', { missionId: first.id, ticket: 't-1' }),
    })
    await expect(accepting).resolves.toBe(false)
    expect(snapshot()).toMatchObject({ acceptingTicket: null, acceptFailure: null })
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
    stop()
  })

  it('drops a route failure for a mission the operator has left', async () => {
    const first = mission('m-first', { phase: 'design' })
    const second = mission('m-second', { phase: 'design' })
    const firstCard = detail('m-first', { architectRoute: route() })
    const secondCard = detail('m-second')
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      route: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const saving = source.setArchitectRoute({ id: first.id, provider: 'deepseek', model: 'deepseek-reasoner' })
    await source.select(second.id)
    pending.resolve({ ok: false, error: new RemoteError('mission/architect-unavailable', 'No session', { missionId: first.id }) })
    await expect(saving).resolves.toBe(false)
    expect(snapshot()).toMatchObject({ routes: { architect: { saving: false, failure: null } } })
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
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

describe('mission source executor lines', () => {
  it('reads every executor last line once the selected Mission carries executors', async () => {
    const alpha = executor('alpha')
    const beta = executor('beta', { status: 'stalled' })
    const card = detail('m-lines', { phase: 'execution', executors: [alpha, beta] })
    const lines = [executorLine(alpha.session, 'Alpha slice shipped'), executorLine(beta.session)]
    const { source, linesCall, snapshot } = bench({
      list: async () => ok([mission('m-lines', { phase: 'execution' })]),
      read: async () => ok(card),
      lines: async () => ok(lines),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)
    expect(linesCall).toHaveBeenCalledWith(card.id)
    expect(snapshot().executors).toEqual({ status: 'ready', mission: card.id, lines })
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })
    stop()
  })

  it('leaves the line channel idle without executors and reports a failed read', async () => {
    const idle = bench({
      list: async () => ok([mission('m-plain')]),
      read: async id => ok(detail(id)),
    })
    const stopIdle = idle.source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(idle.snapshot().status).toBe('ready') })
    await idle.source.select('m-plain' as MissionId)
    expect(idle.linesCall).not.toHaveBeenCalled()
    expect(idle.snapshot().executors).toEqual({ status: 'idle' })
    stopIdle()

    const card = detail('m-broken', { phase: 'execution', executors: [executor('alpha')] })
    const broken = bench({
      list: async () => ok([mission('m-broken', { phase: 'execution' })]),
      read: async () => ok(card),
      lines: async () => { throw new Error('the Host dropped the read') },
    })
    const stopBroken = broken.source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(broken.snapshot().status).toBe('ready') })
    await broken.source.select(card.id)
    expect(broken.snapshot().executors).toEqual({ status: 'failed', mission: card.id })
    expect(broken.snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })
    stopBroken()
  })
})

describe('mission pass review source', () => {
  it('records a pass review, publishes the returned detail, and rewrites the row phase', async () => {
    const card = detail('m-merge', { phase: 'execution', passes: [pass('core')], mergeSteps: [mergeStep(1)] })
    const accepted = detail('m-merge', {
      phase: 'merge',
      passes: [pass('core')],
      mergeSteps: [mergeStep(1, { state: 'accepted' })],
      reviews: [review('core')],
    })
    const { source, reviewCall, listCall, snapshot } = bench({
      list: async () => ok([mission('m-merge', { phase: 'execution' })]),
      read: async () => ok(card),
      review: async () => ok(accepted),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    const request: MissionPassReviewRequest = { id: card.id, application: 'core', decision: 'accepted' }
    const reviewing = source.reviewPass(request)
    expect(snapshot()).toMatchObject({ reviewing: 'core', reviewFailure: null })
    await expect(reviewing).resolves.toBe(true)
    expect(reviewCall).toHaveBeenCalledWith(request)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: accepted })
    expect(snapshot()).toMatchObject({ reviewing: null, reviewFailure: null })
    expect(snapshot().missions[0]?.phase).toBe('merge')
    expect(listCall).toHaveBeenCalledTimes(1)
    stop()
  })

  it('maps pass-review failures and clears them on the next selection', async () => {
    const card = detail('m-merge', { phase: 'execution', passes: [pass('core')], mergeSteps: [mergeStep(1)] })
    const failures: readonly (readonly [ReviewCall, MissionReviewFailure])[] = [
      [async () => ({
        ok: false,
        error: new RemoteError('mission/pass-not-found', 'Gone', { missionId: 'm-merge', application: 'core' }),
      }), 'pass-not-found'],
      [async () => ({
        ok: false,
        error: new RemoteError('mission/review-invalid', 'Remark required', { reason: 'remark-required' }),
      }), 'invalid'],
      [async () => ({
        ok: false,
        error: new RemoteError('mission/not-found', 'Gone', { missionId: 'm-merge' }),
      }), 'not-found'],
      [async () => ({
        ok: false,
        error: new RemoteError('gateway/internal', 'Unavailable', {}),
      }), 'host'],
    ]
    for (const [reviewPassCall, expected] of failures) {
      const { source, snapshot } = bench({ read: async () => ok(card), review: reviewPassCall })
      const stop = source.hooks.missions.subscribe(() => {})
      await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
      await source.select(card.id)

      await expect(source.reviewPass({ id: card.id, application: 'core', decision: 'returned', remark: 'fix' }))
        .resolves.toBe(false)
      expect(snapshot()).toMatchObject({ reviewing: null, reviewFailure: expected })
      expect(snapshot().detail).toEqual({ status: 'ready', selected: card.id, value: card })

      await source.select(card.id)
      expect(snapshot().reviewFailure).toBeNull()
      stop()
    }
  })

  it('reports a rejected pass review as a host failure', async () => {
    const card = detail('m-merge', { phase: 'execution', passes: [pass('core')], mergeSteps: [mergeStep(1)] })
    const { source, snapshot } = bench({
      read: async () => ok(card),
      review: async () => { throw new Error('transport gone') },
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(card.id)

    await expect(source.reviewPass({ id: card.id, application: 'core', decision: 'accepted' })).resolves.toBe(false)
    expect(snapshot()).toMatchObject({ reviewing: null, reviewFailure: 'host' })
    stop()
  })

  it('keeps the card of a later selection when a review settles', async () => {
    const first = mission('m-first', { phase: 'execution' })
    const second = mission('m-second', { phase: 'execution' })
    const firstCard = detail('m-first', { phase: 'execution', passes: [pass('core')], mergeSteps: [mergeStep(1)] })
    const secondCard = detail('m-second', { phase: 'execution' })
    const reviewed = detail('m-first', {
      phase: 'merge',
      passes: [pass('core')],
      mergeSteps: [mergeStep(1, { state: 'accepted' })],
      reviews: [review('core')],
    })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id ? firstCard : secondCard),
      review: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const reviewing = source.reviewPass({ id: first.id, application: 'core', decision: 'accepted' })
    await source.select(second.id)
    pending.resolve(ok(reviewed))
    await expect(reviewing).resolves.toBe(true)
    expect(snapshot().detail).toEqual({ status: 'ready', selected: second.id, value: secondCard })
    expect(snapshot()).toMatchObject({ reviewing: null, reviewFailure: null })
    stop()
  })
})

// К8.2: deletion drops the row and the card and names a refused call.
describe('mission deletion', () => {
  it('drops the row and the card of the deleted Mission', async () => {
    const row = mission('m-delete')
    const card = detail('m-delete', { executors: [executor('core')] })
    const { source, snapshot, deleteCall } = bench({
      list: async () => ok([row]),
      read: async () => ok(card),
      lines: async () => ok([executorLine('core-session' as SessionId, 'still working')]),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(row.id)
    await vi.waitFor(() => { expect(snapshot().executors.status).toBe('ready') })

    await expect(source.deleteMission(row.id)).resolves.toBe(true)

    expect(deleteCall).toHaveBeenCalledWith(row.id)
    expect(snapshot().missions).toEqual([])
    expect(snapshot().detail).toEqual({ status: 'idle' })
    expect(snapshot().executors).toEqual({ status: 'idle' })
    expect(snapshot()).toMatchObject({ deleting: null, deleteFailure: null })
    stop()
  })

  it('keeps the card of another Mission when a delete settles', async () => {
    const first = mission('m-first')
    const second = mission('m-second')
    const card = detail('m-first')
    const { source, snapshot } = bench({ list: async () => ok([first, second]), read: async () => ok(card) })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    await expect(source.deleteMission(second.id)).resolves.toBe(true)

    expect(snapshot().missions).toEqual([first])
    expect(snapshot().detail).toEqual({ status: 'ready', selected: first.id, value: card })
    stop()
  })

  it('names a missing Mission and a generic Host failure', async () => {
    const row = mission('m-delete')
    const missing = bench({
      list: async () => ok([row]),
      delete: async () => ({
        ok: false,
        error: new RemoteError('mission/not-found', 'gone', { missionId: row.id }),
      }),
    })
    const stopMissing = missing.source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(missing.snapshot().status).toBe('ready') })
    await expect(missing.source.deleteMission(row.id)).resolves.toBe(false)
    expect(missing.snapshot()).toMatchObject({ deleting: null, deleteFailure: 'not-found' })
    expect(missing.snapshot().missions).toEqual([row])
    stopMissing()

    const unreachable = bench({ list: async () => ok([row]), delete: async () => { throw new Error('transport gone') } })
    const stopUnreachable = unreachable.source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(unreachable.snapshot().status).toBe('ready') })
    await expect(unreachable.source.deleteMission(row.id)).resolves.toBe(false)
    expect(unreachable.snapshot()).toMatchObject({ deleting: null, deleteFailure: 'host' })
    stopUnreachable()

    const refused = bench({ list: async () => ok([row]), delete: async () => failed() })
    const stopRefused = refused.source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(refused.snapshot().status).toBe('ready') })
    await expect(refused.source.deleteMission(row.id)).resolves.toBe(false)
    expect(refused.snapshot()).toMatchObject({ deleting: null, deleteFailure: 'host' })
    stopRefused()
  })

  it('publishes the in-flight deletion and supersedes a card read', async () => {
    const row = mission('m-delete')
    const pending = deferred<RemoteResult<void>>()
    const { source, snapshot } = bench({
      list: async () => ok([row]),
      read: async id => ok(detail(id)),
      delete: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const deleting = source.deleteMission(row.id)
    expect(snapshot()).toMatchObject({ deleting: row.id, deleteFailure: null })
    pending.resolve(ok(undefined))
    await expect(deleting).resolves.toBe(true)
    stop()
  })
})

// К8.3: a superseded read never republishes after the operator moved on.
describe('mission source superseded reads', () => {
  it('drops an executor line read the operator superseded', async () => {
    const first = mission('m-first', { phase: 'execution' })
    const second = mission('m-second', { phase: 'execution' })
    const pending = deferred<RemoteResult<MissionExecutorLine[]>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(detail(id, { phase: 'execution', executors: [executor('core')] })),
      lines: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const reading = source.select(first.id)
    await vi.waitFor(() => { expect(snapshot().executors.status).toBe('loading') })
    const next = source.select(second.id)
    pending.resolve(ok([executorLine('core-session' as SessionId, 'line')]))
    await Promise.all([reading, next])

    expect(snapshot().detail).toMatchObject({ status: 'ready', selected: second.id })
    expect(snapshot().executors).toMatchObject({ status: 'ready', mission: second.id })
    stop()
  })

  it('reports no failure for a review superseded by another selection', async () => {
    const first = mission('m-first', { phase: 'execution' })
    const second = mission('m-second', { phase: 'execution' })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(detail(id, { phase: 'execution', passes: [pass('core')], mergeSteps: [mergeStep(1)] })),
      review: () => pending.promise,
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)

    const reviewing = source.reviewPass({ id: first.id, application: 'core', decision: 'accepted' })
    await source.select(second.id)
    pending.resolve(failed())
    await expect(reviewing).resolves.toBe(false)

    expect(snapshot()).toMatchObject({ reviewing: null, reviewFailure: null })
    expect(snapshot().detail).toMatchObject({ status: 'ready', selected: second.id })
    stop()
  })

  it('keeps the executors of another Mission when a delete settles', async () => {
    const first = mission('m-first', { phase: 'execution' })
    const second = mission('m-second')
    const { source, snapshot } = bench({
      list: async () => ok([first, second]),
      read: async id => ok(id === first.id
        ? detail(id, { phase: 'execution', executors: [executor('core')] })
        : detail(id)),
      lines: async () => ok([executorLine('core-session' as SessionId, 'line')]),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })
    await source.select(first.id)
    await vi.waitFor(() => { expect(snapshot().executors.status).toBe('ready') })

    await expect(source.deleteMission(second.id)).resolves.toBe(true)

    expect(snapshot().executors).toMatchObject({ status: 'ready', mission: first.id })
    stop()
  })
})

describe('mission deletion keeps a failed call harmless', () => {
  it('publishes the card read that a failed delete did not supersede', async () => {
    const row = mission('m-delete')
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { source, snapshot } = bench({
      list: async () => ok([row]),
      read: () => pending.promise,
      delete: async () => failed(),
    })
    const stop = source.hooks.missions.subscribe(() => {})
    await vi.waitFor(() => { expect(snapshot().status).toBe('ready') })

    const selecting = source.select(row.id)
    await expect(source.deleteMission(row.id)).resolves.toBe(false)
    pending.resolve(ok(detail(row.id)))
    await selecting

    expect(snapshot().detail).toEqual({ status: 'ready', selected: row.id, value: detail(row.id) })
    expect(snapshot()).toMatchObject({ deleting: null, deleteFailure: 'host' })
    stop()
  })
})
