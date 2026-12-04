// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { ModelCatalog, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { MissionDetail, MissionSummary } from '@deepseek-ai/dsh-mission/types'
import { createMissionSource } from '../src/client/mission-source.ts'
import { MissionPage, type MissionPageProps } from '../src/client/MissionPage.tsx'
import { en, zh } from '../src/client/locales.ts'
import {
  applicable, deferred, detail, detailWithoutArchitectSession, emptyCatalog, executor, executorLine, failed,
  gateRefused, leadSession, mergeStep, mission, modelCatalog, notApplicable, ok, pass, review, route, ticket,
  type AcceptCall, type CatalogCall, type CreateCall, type DeleteCall, type DetailCall, type ExecutorLinesCall,
  type GateCall, type ListCall, type ReviewCall, type RouteCall,
} from './remote-fixtures.client.ts'

type Dictionary = typeof en | typeof zh

/** Scripted Remote calls the page can address. */
interface PageBench {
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
  readonly dictionary?: Dictionary
  /** Live Session status the executor cards read; no entry leaves a Session idle. */
  readonly statuses?: ReadonlyMap<SessionId, SessionStatus>
}

/**
 * Render the page over a real source with scripted Remote calls.
 * @param calls - the calls and copy to script; each defaults to a successful stub.
 * @returns the render result, the props, and the scripted calls.
 */
function mountPage(calls: PageBench = {}) {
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
  const statuses: SessionStatusSnapshot = calls.statuses ?? new Map()
  const onOpenSession = vi.fn<(session: SessionId) => void>()
  /**
   * Scripted Session status hook with the framework's selector shape.
   * @param selector - caller selector over the scripted table.
   * @returns the selected value.
   */
  function useSessionStatus<Selected>(selector: (value: SessionStatusSnapshot) => Selected): Selected {
    return selector(statuses)
  }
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
  const props: MissionPageProps = {
    useMissions: bindSnapshotSelector(source.hooks.missions),
    useSessionStatus,
    onOpenSession,
    onCreate: source.create,
    onRetry: source.refresh,
    onClearFailure: source.clearFailure,
    onSelect: source.select,
    onConfirmDesign: source.confirmDesign,
    onLoadCatalog: source.loadCatalog,
    onSetArchitectRoute: source.setArchitectRoute,
    onSetLeadRoute: source.setLeadRoute,
    onAcceptTicket: source.acceptTicket,
    onReviewPass: source.reviewPass,
    onDelete: source.deleteMission,
    t: makeTranslate(calls.dictionary ?? en),
  }
  const view = render(<MissionPage {...props} />)
  return {
    view, props, source, listCall, createCall, readCall, gateCall, catalogCall, routeCall, leadCall, acceptCall,
    linesCall, reviewCall, deleteCall, onOpenSession,
  }
}

/** Open the create form and fill both fields. */
function fillForm(title: string, task: string): void {
  fireEvent.click(screen.getByRole('button', { name: en.create }))
  fireEvent.change(screen.getByLabelText(en['form.title']), { target: { value: title } })
  fireEvent.change(screen.getByLabelText(en['form.task']), { target: { value: task } })
}

/**
 * Wait for the list to show one Mission's row.
 * @param id - stored identity the row carries.
 * @returns the row element.
 */
async function findRow(id: string): Promise<HTMLElement> {
  return waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[data-mission-id="${id}"]`)
    if (found === null) throw new Error(`No row for ${id}`)
    return found
  })
}

/**
 * Click the row button of one Mission.
 * @param id - stored identity the row carries.
 * @returns Resolution after the click dispatched.
 */
async function selectRow(id: string): Promise<void> {
  const row = await findRow(id)
  fireEvent.click(within(row).getByRole('button'))
}

/** Data hooks and captions of each role's route row and picker. */
const ROUTE_HOOKS = {
  architect: {
    row: 'data-mission-route-row',
    value: 'data-mission-route',
    change: 'route.change',
    form: 'route.form',
  },
  lead: {
    row: 'data-mission-lead-route-row',
    value: 'data-mission-lead-route',
    change: 'leadRoute.change',
    form: 'leadRoute.form',
  },
} as const

/** One role whose route row the page renders. */
type RouteRole = keyof typeof ROUTE_HOOKS

/**
 * Route-row element of one role.
 * @param role - role whose row to read.
 * @returns the row element.
 */
function routeRow(role: RouteRole): HTMLElement {
  const row = detailRegion().querySelector<HTMLElement>(`[${ROUTE_HOOKS[role].row}]`)
  if (row === null) throw new Error(`No ${role} route row`)
  return row
}

/**
 * Text element of one role's route row.
 * @param role - role whose row to read.
 * @returns the value element of that row.
 */
function routeValue(role: RouteRole = 'architect'): HTMLElement {
  const value = routeRow(role).querySelector<HTMLElement>(`[${ROUTE_HOOKS[role].value}]`)
  if (value === null) throw new Error(`No ${role} route value`)
  return value
}

/**
 * Open one role's route picker.
 * @param role - role whose picker to open.
 * @returns the picker form.
 */
async function openRouteForm(role: RouteRole = 'architect'): Promise<HTMLElement> {
  // The lead button carries its form caption as the accessible name, so the two
  // role buttons never read the same.
  const buttonName = role === 'lead' ? en[ROUTE_HOOKS[role].form] : en[ROUTE_HOOKS[role].change]
  fireEvent.click(within(routeRow(role)).getByRole('button', { name: buttonName }))
  return within(detailRegion()).findByRole('form', { name: en[ROUTE_HOOKS[role].form] })
}

/** The design card region of the selected Mission. */
function detailRegion(): HTMLElement {
  return screen.getByRole('region', { name: en['detail.label'] })
}

/** The slicing card of the selected Mission. */
function slicingRegion(): HTMLElement {
  return screen.getByRole('region', { name: en['slicing.title'] })
}

/**
 * One ticket row of the slicing card.
 * @param id - ticket identity the row carries.
 * @returns the row element.
 */
function ticketRow(id: string): HTMLElement {
  const row = slicingRegion().querySelector<HTMLElement>(`[data-mission-ticket="${id}"]`)
  if (row === null) throw new Error(`No ticket row for ${id}`)
  return row
}

/**
 * Wait for the selected Mission's design card to finish loading.
 * @param id - stored identity the card describes.
 * @returns the card region.
 */
async function findDetail(id: string): Promise<HTMLElement> {
  return waitFor(() => {
    const region = detailRegion()
    if (region.getAttribute('data-mission-detail') !== id) throw new Error(`No design card for ${id}`)
    if (within(region).queryByRole('status') !== null) throw new Error(`Design card ${id} is still loading`)
    return region
  })
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Missions page', () => {
  it('shows the loading state, then the localized empty state', async () => {
    const pending = deferred<RemoteResult<MissionSummary[]>>()
    mountPage({ list: () => pending.promise })
    expect(screen.getByRole('region', { name: en.title })).not.toBeNull()
    expect(screen.getByText(en.loading)).not.toBeNull()

    pending.resolve(ok([]))
    expect(await screen.findByText(en.empty)).not.toBeNull()
    expect(screen.queryByText(en.loading)).toBeNull()
  })

  it('lists every mission with its phase label and application chips', async () => {
    const rows = [
      mission('m-design', { title: 'Design release', phase: 'design', applications: ['core', 'web'] }),
      mission('m-gates', { title: 'Gate release', phase: 'gates' }),
      mission('m-slicing', { title: 'Slice release', phase: 'slicing' }),
      mission('m-execution', { title: 'Execute release', phase: 'execution' }),
      mission('m-merge', { title: 'Merge release', phase: 'merge' }),
      mission('m-closed', { title: 'Close release', phase: 'closed' }),
    ]
    mountPage({ list: async () => ok(rows) })
    const list = await screen.findByRole('list', { name: en['list.label'] })
    const cards = [...list.children] as HTMLElement[]
    expect(cards).toHaveLength(rows.length)

    const phases = [
      en['phase.design'], en['phase.gates'], en['phase.slicing'],
      en['phase.execution'], en['phase.merge'], en['phase.closed'],
    ]
    cards.forEach((card, index) => {
      const row = rows[index] as MissionSummary
      expect(within(card).getByRole('button').textContent).toContain(row.title)
      expect(within(card).getByText(phases[index] as string)).not.toBeNull()
    })

    const firstCard = cards[0] as HTMLElement
    const applications = within(firstCard).getByRole('list', { name: en['applications.label'] })
    expect(within(applications).getAllByRole('listitem').map(item => item.textContent))
      .toEqual(['core', 'web'])
    expect(within(cards[1] as HTMLElement).queryByRole('list')).toBeNull()
  })

  it('renders the list copy in the active dictionary', async () => {
    const row = mission('m-zh', { title: '发布任务', phase: 'gates', applications: ['核心'] })
    mountPage({ list: async () => ok([row]), dictionary: zh })
    const list = await screen.findByRole('list', { name: zh['list.label'] })
    expect(screen.getByText(zh['phase.gates'])).not.toBeNull()
    expect(within(list).getByRole('list', { name: zh['applications.label'] })).not.toBeNull()
  })

  it('shows the load failure and lists again after Retry', async () => {
    const row = mission('m-retry', { title: 'Retry release' })
    const list = vi.fn<ListCall>()
      .mockResolvedValueOnce(failed())
      .mockResolvedValueOnce(ok([row]))
    mountPage({ list })

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText(en.loadFailed)).not.toBeNull()
    fireEvent.click(within(alert).getByRole('button', { name: en.retry }))

    expect(await findRow(row.id)).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('keeps Submit disabled until both fields hold text', async () => {
    mountPage()
    await screen.findByText(en.empty)
    fireEvent.click(screen.getByRole('button', { name: en.create }))
    const form = screen.getByRole('form', { name: en['form.heading'] })
    const submit = within(form).getByRole('button', { name: en.submit })
    expect((submit as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText(en['form.title']), { target: { value: 'Only a title' } })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(en['form.task']), { target: { value: 'Do the work' } })
    expect((submit as HTMLButtonElement).disabled).toBe(false)

    fireEvent.change(screen.getByLabelText(en['form.title']), { target: { value: '   ' } })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
  })

  it('ignores a submit event while either field is blank', async () => {
    const { createCall } = mountPage()
    await screen.findByText(en.empty)
    fireEvent.click(screen.getByRole('button', { name: en.create }))
    fireEvent.submit(screen.getByRole('form', { name: en['form.heading'] }))
    expect(createCall).not.toHaveBeenCalled()
  })

  it('creates a mission, closes the form, and lists the returned row without a reload', async () => {
    const created = mission('m-created', { title: 'Ship release', phase: 'design', applications: ['core'] })
    const { createCall, listCall } = mountPage({ create: async () => ok(created) })
    await screen.findByText(en.empty)

    fillForm('Ship release', 'Ship the release to production')
    fireEvent.click(screen.getByRole('button', { name: en.submit }))

    expect(within(await findRow(created.id)).getByText(created.title)).not.toBeNull()
    expect(screen.queryByRole('form')).toBeNull()
    expect(createCall).toHaveBeenCalledWith({ title: 'Ship release', task: 'Ship the release to production' })
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('states that a create call is running and disables Submit meanwhile', async () => {
    const pending = deferred<RemoteResult<MissionSummary>>()
    const created = mission('m-pending', { title: 'Pending release' })
    mountPage({ create: () => pending.promise })
    await screen.findByText(en.empty)

    fillForm('Pending release', 'Wait for the store')
    fireEvent.click(screen.getByRole('button', { name: en.submit }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.submitting }).disabled).toBe(true)

    pending.resolve(ok(created))
    expect(within(await findRow(created.id)).getByText(created.title)).not.toBeNull()
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('keeps the form and its values after a create failure, then succeeds on retry', async () => {
    let attempt = 0
    const created = mission('m-late', { title: 'Late release' })
    const { createCall } = mountPage({
      create: async () => {
        attempt += 1
        return attempt === 1
          ? { ok: false, error: new RemoteError('mission/input-invalid', 'Invalid title', { field: 'title' }) }
          : ok(created)
      },
    })
    await screen.findByText(en.empty)

    fillForm('Late release', 'Try once more')
    fireEvent.click(screen.getByRole('button', { name: en.submit }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(en.createFailed)
    expect(screen.getByRole('form', { name: en['form.heading'] })).not.toBeNull()
    expect(screen.getByLabelText<HTMLInputElement>(en['form.title']).value).toBe('Late release')
    expect(screen.getByLabelText<HTMLTextAreaElement>(en['form.task']).value).toBe('Try once more')

    fireEvent.click(screen.getByRole('button', { name: en.submit }))
    expect(within(await findRow(created.id)).getByText(created.title)).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(createCall).toHaveBeenCalledTimes(2)
  })

  it('drops stale failure copy when the operator reopens the form', async () => {
    mountPage({ create: async () => failed() })
    await screen.findByText(en.empty)
    fillForm('Stale release', 'Try again later')
    fireEvent.click(screen.getByRole('button', { name: en.submit }))
    expect(await screen.findByRole('alert')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en.create }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('form', { name: en['form.heading'] })).not.toBeNull()
  })

  it('cancels the form and clears its values', async () => {
    mountPage()
    await screen.findByText(en.empty)
    fillForm('Discarded title', 'Discarded task')
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    expect(screen.queryByRole('form')).toBeNull()
    expect(screen.getByRole('button', { name: en.create })).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.create }))
    expect(screen.getByLabelText<HTMLInputElement>(en['form.title']).value).toBe('')
    expect(screen.getByLabelText<HTMLTextAreaElement>(en['form.task']).value).toBe('')
  })

  it('keeps retained rows visible when a later read fails', async () => {
    const row = mission('m-retained', { title: 'Retained release' })
    let calls = 0
    const { source } = mountPage({
      list: async () => {
        calls += 1
        return calls === 1 ? ok([row]) : failed()
      },
    })
    expect(await findRow(row.id)).not.toBeNull()

    await act(async () => { await source.refresh() })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(en.loadFailed)
    expect(await findRow(row.id)).not.toBeNull()
  })

  it('opens the selected Mission in its own tab and reads its design card', async () => {
    const first = mission('m-first', { title: 'First release', phase: 'design' })
    const second = mission('m-second', { title: 'Second release', phase: 'design' })
    const card = detail('m-first', { title: 'First release', task: 'Ship the first release', preflight: applicable })
    mountPage({ list: async () => ok([first, second]), read: async () => ok(card) })

    await selectRow(first.id)
    expect(screen.getByRole('button', { name: 'First release' }).getAttribute('aria-current')).toBe('page')
    // Only the opened Mission has a tab; the other row stays in the list behind it.
    expect(screen.queryByRole('button', { name: 'Second release' })).toBeNull()
    // The list stays behind the open tab.
    expect(screen.queryByRole('list', { name: en['list.label'] })).toBeNull()

    const region = await findDetail(first.id)
    expect(within(region).getByText('Ship the first release')).not.toBeNull()
    expect(within(region).getByText(en['detail.applicable'])).not.toBeNull()
    expect(within(region).getByText('src/index.ts')).not.toBeNull()
    expect(within(region).getByText('The store rejects duplicate ids.')).not.toBeNull()
  })

  it('states that the design card is loading', async () => {
    const row = mission('m-slow', { title: 'Slow release' })
    const pending = deferred<RemoteResult<MissionDetail>>()
    mountPage({ list: async () => ok([row]), read: () => pending.promise })

    await selectRow(row.id)
    expect(screen.getByText(en['detail.loading'])).not.toBeNull()

    pending.resolve(ok(detail('m-slow')))
    const region = await findDetail(row.id)
    expect(within(region).getByText(en['detail.waiting'])).not.toBeNull()
  })

  it('renders a not-applicable verdict with its reason and the closed note', async () => {
    const row = mission('m-closed', { title: 'Closed release', phase: 'closed' })
    const card = detail('m-closed', { title: 'Closed release', phase: 'closed', preflight: notApplicable })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    expect(within(region).getByText(en['detail.notApplicable'])).not.toBeNull()
    expect(within(region).getByText('The task is not software work.')).not.toBeNull()
    expect(within(region).getByText(en['detail.closed'])).not.toBeNull()
    expect(within(region).queryByRole('button', { name: en['gate.close'] })).toBeNull()
  })

  it('renders a waiting note before the architect returns a verdict', async () => {
    const row = mission('m-waiting', { title: 'Waiting release' })
    const card = detail('m-waiting', { title: 'Waiting release' })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    expect(within(region).getByText(en['detail.waiting'])).not.toBeNull()
    expect(within(region).getByText(en['detail.waitingNote'])).not.toBeNull()
    expect(within(region).queryByRole('button', { name: en['gate.confirm'] })).toBeNull()
  })

  it('confirms the design and shows the Gates phase without reading the list again', async () => {
    const row = mission('m-gate', { title: 'Gate release', phase: 'design' })
    const card = detail('m-gate', { title: 'Gate release', phase: 'design', preflight: applicable })
    const confirmed = detail('m-gate', { title: 'Gate release', phase: 'gates', preflight: applicable })
    const { gateCall, listCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      gate: async () => ok(confirmed),
    })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    fireEvent.click(within(region).getByRole('button', { name: en['gate.confirm'] }))

    expect(await within(region).findByText(en['phase.gates'])).not.toBeNull()
    expect(gateCall).toHaveBeenCalledWith(row.id)
    // The row behind the tab carries the new phase without a list read.
    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    expect(within(await findRow(row.id)).getByText(en['phase.gates'])).not.toBeNull()
    expect(within(region).queryByRole('button', { name: en['gate.confirm'] })).toBeNull()
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('states that approval is running and disables the gate meanwhile', async () => {
    const row = mission('m-gate', { title: 'Gate release', phase: 'design' })
    const card = detail('m-gate', { title: 'Gate release', phase: 'design', preflight: applicable })
    const pending = deferred<RemoteResult<MissionDetail>>()
    mountPage({ list: async () => ok([row]), read: async () => ok(card), gate: () => pending.promise })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    fireEvent.click(within(region).getByRole('button', { name: en['gate.confirm'] }))
    expect(within(region).getByRole<HTMLButtonElement>('button', { name: en['gate.confirming'] }).disabled).toBe(true)

    pending.resolve(ok(detail('m-gate', { title: 'Gate release', phase: 'gates', preflight: applicable })))
    expect(await within(region).findByText(en['phase.gates'])).not.toBeNull()
  })

  it('closes the mission from a not-applicable design verdict', async () => {
    const row = mission('m-close', { title: 'Close release', phase: 'design' })
    const card = detail('m-close', { title: 'Close release', phase: 'design', preflight: notApplicable })
    const closed = detail('m-close', { title: 'Close release', phase: 'closed', preflight: notApplicable })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { gateCall, listCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      gate: () => pending.promise,
    })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    fireEvent.click(within(region).getByRole('button', { name: en['gate.close'] }))
    expect(within(region).getByRole<HTMLButtonElement>('button', { name: en['gate.closing'] }).disabled).toBe(true)
    expect(gateCall).toHaveBeenCalledWith(row.id)

    pending.resolve(ok(closed))
    expect(await within(region).findByText(en['phase.closed'])).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    expect(within(await findRow(row.id)).getByText(en['phase.closed'])).not.toBeNull()
    expect(within(region).queryByRole('button', { name: en['gate.close'] })).toBeNull()
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it.each(['no-verdict', 'wrong-phase'] as const)('shows the localized refusal when the gate reports %s', async (reason) => {
    const row = mission('m-gate', { title: 'Gate release', phase: 'design' })
    const card = detail('m-gate', { title: 'Gate release', phase: 'design', preflight: applicable })
    mountPage({ list: async () => ok([row]), read: async () => ok(card), gate: async () => gateRefused(reason) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    fireEvent.click(within(region).getByRole('button', { name: en['gate.confirm'] }))

    const alert = await within(region).findByRole('alert')
    expect(alert.textContent).toBe(en['gate.refused'])
    expect(within(region).getByText(en['phase.design'])).not.toBeNull()
    expect(within(region).getByRole('button', { name: en['gate.confirm'] })).not.toBeNull()
  })

  it('reports a failed design card read', async () => {
    const row = mission('m-broken', { title: 'Broken release' })
    mountPage({ list: async () => ok([row]), read: async () => failed() })

    await selectRow(row.id)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(en['detail.failed'])
    expect(screen.queryByRole('region', { name: en['detail.label'] })).toBeNull()
  })

  it('shows the architect route of the selected Mission', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { title: 'Routed release', architectRoute: route({ reasoningEffort: 'high' }) })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    expect(within(region).getByText(en['route.label'])).not.toBeNull()
    expect(routeValue().getAttribute('data-mission-route')).toBe('selected')
    expect(routeValue().textContent).toBe('deepseek / deepseek-chat · high')
    expect(within(region).getByRole('button', { name: en['route.change'] })).not.toBeNull()
  })

  it('omits the effort of a route that records none', async () => {
    const row = mission('m-plain', { title: 'Plain release', phase: 'design' })
    const card = detail('m-plain', { architectRoute: route({ reasoningEffort: undefined }) })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    expect(routeValue().textContent).toBe('deepseek / deepseek-chat')
  })

  it('states that no route is selected and offers a change to a Mission with a session', async () => {
    const row = mission('m-none', { title: 'Unrouted release', phase: 'design' })
    const card = detail('m-none', { architectRoute: null })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    expect(routeValue().getAttribute('data-mission-route')).toBe('none')
    expect(routeValue().textContent).toBe(en['route.none'])
    expect(within(region).getByRole('button', { name: en['route.change'] })).not.toBeNull()
  })

  it('states that no route is selected and offers no change without a session', async () => {
    const row = mission('m-gone', { title: 'Orphan release', phase: 'design' })
    const card = detailWithoutArchitectSession('m-gone')
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    expect(routeValue().getAttribute('data-mission-route')).toBe('none')
    expect(routeValue().textContent).toBe(en['route.none'])
    expect(within(region).queryByRole('button', { name: en['route.change'] })).toBeNull()
  })

  it('opens the route picker on the recorded route', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route({ reasoningEffort: 'high' }) })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    expect((await within(form).findByLabelText<HTMLSelectElement>(en['route.provider'])).value).toBe('deepseek')
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.model']).value).toBe('deepseek-chat')
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.effort']).value).toBe('high')
  })

  it('pins the first catalog route when the Mission records none', async () => {
    const row = mission('m-none', { title: 'Unrouted release', phase: 'design' })
    const card = detail('m-none', { architectRoute: null })
    const stored = detail('m-none', { architectRoute: route({ reasoningEffort: 'low' }) })
    const { routeCall, listCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      route: async () => ok(stored),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    expect((await within(form).findByLabelText<HTMLSelectElement>(en['route.provider'])).value).toBe('deepseek')
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.model']).value).toBe('deepseek-chat')
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.effort']).value).toBe('low')
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))

    expect(routeCall).toHaveBeenCalledWith({
      id: row.id, provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'low',
    })
    await waitFor(() => { expect(routeValue().textContent).toBe('deepseek / deepseek-chat · low') })
    expect(screen.queryByRole('form', { name: en['route.form'] })).toBeNull()
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('follows the provider and model picks through the catalog', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    const providers = await within(form).findByLabelText<HTMLSelectElement>(en['route.provider'])
    expect(within(providers).queryByRole('option', { name: 'Hidden' })).toBeNull()
    expect(within(form).queryByLabelText(en['route.effort'])).not.toBeNull()

    fireEvent.change(within(form).getByLabelText(en['route.model']), { target: { value: 'deepseek-reasoner' } })
    expect(within(form).queryByLabelText(en['route.effort'])).toBeNull()

    fireEvent.change(within(form).getByLabelText(en['route.model']), { target: { value: 'deepseek-tiered' } })
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.effort']).value).toBe('medium')

    fireEvent.change(within(form).getByLabelText(en['route.model']), { target: { value: 'deepseek-tierless' } })
    expect(within(form).queryByLabelText(en['route.effort'])).toBeNull()

    fireEvent.change(within(form).getByLabelText(en['route.provider']), { target: { value: 'local' } })
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.model']).value).toBe('qwen')
    expect(within(form).queryByLabelText(en['route.effort'])).toBeNull()
  })

  it('saves the picked route and shows the returned detail without a list read', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    const stored = detail('m-route', { architectRoute: route({ reasoningEffort: 'high' }) })
    const { routeCall, catalogCall, listCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      route: async () => ok(stored),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    await within(form).findByLabelText(en['route.effort'])
    fireEvent.change(within(form).getByLabelText(en['route.effort']), { target: { value: 'high' } })
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))

    expect(routeCall).toHaveBeenCalledWith({
      id: row.id, provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'high',
    })
    await waitFor(() => { expect(routeValue().textContent).toBe('deepseek / deepseek-chat · high') })
    expect(screen.queryByRole('form', { name: en['route.form'] })).toBeNull()
    expect(listCall).toHaveBeenCalledTimes(1)

    // A picker that already holds the catalog opens without reading it again.
    fireEvent.click(within(detailRegion()).getByRole('button', { name: en['route.change'] }))
    expect(catalogCall).toHaveBeenCalledTimes(1)
  })

  it('saves a model that declares no efforts without an effort field', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    const stored = detail('m-route', {
      architectRoute: route({ model: 'deepseek-reasoner', reasoningEffort: undefined }),
    })
    const { routeCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      route: async () => ok(stored),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    await within(form).findByLabelText(en['route.model'])
    fireEvent.change(within(form).getByLabelText(en['route.model']), { target: { value: 'deepseek-reasoner' } })
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))

    expect(routeCall).toHaveBeenCalledWith({ id: row.id, provider: 'deepseek', model: 'deepseek-reasoner' })
    await waitFor(() => { expect(routeValue().textContent).toBe('deepseek / deepseek-reasoner') })
  })

  it('disables Save while the route change runs', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    const stored = detail('m-route', { architectRoute: route({ reasoningEffort: 'high' }) })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { routeCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      route: () => pending.promise,
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    await within(form).findByLabelText(en['route.effort'])
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))
    expect(within(form).getByRole<HTMLButtonElement>('button', { name: en['route.saving'] }).disabled).toBe(true)
    fireEvent.submit(form)
    expect(routeCall).toHaveBeenCalledTimes(1)

    pending.resolve(ok(stored))
    await waitFor(() => { expect(routeValue().textContent).toBe('deepseek / deepseek-chat · high') })
  })

  it('reports a refused route change and keeps the old route', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    const { routeCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      route: async () => ({
        ok: false,
        error: new RemoteError('session/model-unavailable', 'Offline', { provider: 'deepseek', model: 'deepseek-chat' }),
      }),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    await within(form).findByLabelText(en['route.model'])
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))

    const alert = await within(form).findByRole('alert')
    expect(alert.textContent).toBe(en['route.failedModel'])
    expect(routeValue().textContent).toBe('deepseek / deepseek-chat · low')
    expect(screen.getByRole('form', { name: en['route.form'] })).not.toBeNull()
    expect(routeCall).toHaveBeenCalledTimes(1)
  })

  it('states that the catalog is loading and ignores Save meanwhile', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    const pending = deferred<RemoteResult<ModelCatalog>>()
    const { routeCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      catalog: () => pending.promise,
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    expect(within(form).getByText(en['route.loading'])).not.toBeNull()
    fireEvent.submit(form)
    expect(routeCall).not.toHaveBeenCalled()

    pending.resolve(ok(modelCatalog))
    expect(await within(form).findByLabelText(en['route.provider'])).not.toBeNull()
  })

  it('reports a failed catalog read and retries when the picker reopens', async () => {
    const row = mission('m-route', { title: 'Routed release', phase: 'design' })
    const card = detail('m-route', { architectRoute: route() })
    let calls = 0
    const { catalogCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      catalog: async () => {
        calls += 1
        return calls === 1 ? failed() : ok(modelCatalog)
      },
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    const alert = await within(form).findByRole('alert')
    expect(alert.textContent).toBe(en['route.catalogFailed'])
    fireEvent.click(within(form).getByRole('button', { name: en.cancel }))
    expect(screen.queryByRole('form', { name: en['route.form'] })).toBeNull()

    const reopened = await openRouteForm()
    expect(await within(reopened).findByLabelText(en['route.provider'])).not.toBeNull()
    expect(catalogCall).toHaveBeenCalledTimes(2)
  })

  it('keeps a recorded route when the catalog offers no routable route', async () => {
    const row = mission('m-routed', { title: 'Routed release', phase: 'design' })
    const card = detail('m-routed', { architectRoute: route() })
    mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      catalog: async () => ok(emptyCatalog),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    expect(within(form).queryAllByRole('option')).toHaveLength(0)
    fireEvent.click(within(form).getByRole('button', { name: en.cancel }))
    expect(routeValue().textContent).toBe('deepseek / deepseek-chat · low')
  })

  it('disables Save when the catalog offers no routable route', async () => {
    const row = mission('m-none', { title: 'Unrouted release', phase: 'design' })
    const card = detail('m-none', { architectRoute: null })
    const { routeCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      catalog: async () => ok(emptyCatalog),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm()
    const save = await within(form).findByRole<HTMLButtonElement>('button', { name: en['route.save'] })
    expect(save.disabled).toBe(true)
    fireEvent.submit(form)
    expect(routeCall).not.toHaveBeenCalled()
  })

  it('shows the lead route of the selected Mission', async () => {
    const row = mission('m-lead', { title: 'Lead release', phase: 'design' })
    const card = detail('m-lead', { leadSession, leadRoute: route({ reasoningEffort: 'high' }) })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    expect(routeValue('lead').getAttribute('data-mission-lead-route')).toBe('selected')
    expect(routeValue('lead').textContent).toBe('deepseek / deepseek-chat · high')
    expect(within(routeRow('lead')).getByRole('button', { name: en['leadRoute.form'] })).not.toBeNull()
  })

  it('states that no lead route is selected and offers no change without a lead session', async () => {
    const row = mission('m-nolead', { title: 'Waiting release', phase: 'design' })
    const card = detail('m-nolead')
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    expect(routeValue('lead').getAttribute('data-mission-lead-route')).toBe('none')
    expect(routeValue('lead').textContent).toBe(en['leadRoute.none'])
    expect(within(routeRow('lead')).queryByRole('button', { name: en['leadRoute.form'] })).toBeNull()
  })

  it('states that no lead route is selected and offers a change with a lead session', async () => {
    const row = mission('m-nolead', { title: 'Waiting release', phase: 'design' })
    const card = detail('m-nolead', { leadSession })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    expect(routeValue('lead').getAttribute('data-mission-lead-route')).toBe('none')
    expect(within(routeRow('lead')).getByRole('button', { name: en['leadRoute.form'] })).not.toBeNull()
  })

  it('pins the first catalog route for the lead when the Mission records none', async () => {
    const row = mission('m-nolead', { title: 'Waiting release', phase: 'design' })
    const card = detail('m-nolead', { leadSession })
    const stored = detail('m-nolead', { leadSession, leadRoute: route({ reasoningEffort: 'low' }) })
    const { leadCall, routeCall, listCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      lead: async () => ok(stored),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm('lead')
    expect((await within(form).findByLabelText<HTMLSelectElement>(en['route.provider'])).value).toBe('deepseek')
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.model']).value).toBe('deepseek-chat')
    expect(within(form).getByLabelText<HTMLSelectElement>(en['route.effort']).value).toBe('low')
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))

    expect(leadCall).toHaveBeenCalledWith({
      id: row.id, provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'low',
    })
    expect(routeCall).not.toHaveBeenCalled()
    await waitFor(() => { expect(routeValue('lead').textContent).toBe('deepseek / deepseek-chat · low') })
    expect(screen.queryByRole('form', { name: en['leadRoute.form'] })).toBeNull()
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('reports a refused lead route change and keeps the old route', async () => {
    const row = mission('m-lead', { title: 'Lead release', phase: 'design' })
    const card = detail('m-lead', { leadSession, leadRoute: route() })
    const { leadCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      lead: async () => ({
        ok: false,
        error: new RemoteError('mission/lead-unavailable', 'No lead', { missionId: 'm-lead' }),
      }),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const form = await openRouteForm('lead')
    await within(form).findByLabelText(en['route.model'])
    fireEvent.click(within(form).getByRole('button', { name: en['route.save'] }))

    const alert = await within(form).findByRole('alert')
    expect(alert.textContent).toBe(en['leadRoute.failedUnavailable'])
    expect(routeValue('lead').textContent).toBe('deepseek / deepseek-chat · low')
    expect(screen.getByRole('form', { name: en['leadRoute.form'] })).not.toBeNull()
    expect(leadCall).toHaveBeenCalledTimes(1)
  })

  it('keeps each role picker independent and shares one catalog', async () => {
    const row = mission('m-both', { title: 'Both release', phase: 'design' })
    const card = detail('m-both', { architectRoute: route(), leadSession, leadRoute: route() })
    const { catalogCall } = mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const architectForm = await openRouteForm('architect')
    await within(architectForm).findByLabelText(en['route.model'])
    expect(catalogCall).toHaveBeenCalledTimes(1)
    fireEvent.change(within(architectForm).getByLabelText(en['route.model']), { target: { value: 'deepseek-reasoner' } })

    fireEvent.click(within(routeRow('lead')).getByRole('button', { name: en['leadRoute.form'] }))
    const leadForm = await within(detailRegion()).findByRole('form', { name: en['leadRoute.form'] })
    expect(catalogCall).toHaveBeenCalledTimes(1)
    expect(within(architectForm).getByLabelText<HTMLSelectElement>(en['route.model']).value).toBe('deepseek-reasoner')

    fireEvent.click(within(leadForm).getByRole('button', { name: en.cancel }))
    expect(screen.queryByRole('form', { name: en['leadRoute.form'] })).toBeNull()
    expect(screen.getByRole('form', { name: en['route.form'] })).not.toBeNull()
  })

  it('hides the slicing card for a Mission without tickets', async () => {
    const row = mission('m-plain', { title: 'Plain release', phase: 'design' })
    mountPage({ list: async () => ok([row]), read: async () => ok(detail('m-plain')) })

    await selectRow(row.id)
    await findDetail(row.id)
    expect(screen.queryByRole('region', { name: en['slicing.title'] })).toBeNull()
  })

  it('groups sliced tickets by application in registry order', async () => {
    const row = mission('m-slice', { title: 'Slice release', phase: 'slicing' })
    const card = detail('m-slice', {
      phase: 'slicing',
      applications: [{ name: 'core', path: 'core' }, { name: 'web', path: 'web' }, { name: 'idle', path: 'idle' }],
      tickets: [
        ticket('t-1', {
          title: 'Core slice', application: 'core', demoPath: 'demo/t1.md', status: 'ready', blockers: ['t-0'],
        }),
        ticket('t-2', { title: 'Web slice', application: 'web', demoPath: 'demo/t2.md' }),
        ticket('t-3', { title: 'Core follow-up', application: 'core', demoPath: 'demo/t3.md', blockers: ['t-1', 't-2'] }),
      ],
    })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const region = slicingRegion()
    expect(region.getAttribute('data-mission-slicing')).toBe('')
    expect(within(region).getAllByRole('heading', { level: 3 }).map(heading => heading.textContent))
      .toEqual(['core', 'web'])
    expect(within(region).getByRole('list', { name: 'core' }).children).toHaveLength(2)

    const first = ticketRow('t-1')
    expect(within(first).getByText('Core slice')).not.toBeNull()
    expect(within(first).getByText('t-1')).not.toBeNull()
    expect(within(first).getByText('demo/t1.md')).not.toBeNull()
    expect(within(first).getByText('t-0')).not.toBeNull()
    expect(within(first).getByText(en['slicing.status.ready'])).not.toBeNull()
    const second = ticketRow('t-2')
    expect(within(second).getByText(en['slicing.blockers.none'])).not.toBeNull()
    expect(within(second).getByText(en['slicing.status.pending'])).not.toBeNull()
  })

  it('states that no tickets are sliced yet', async () => {
    const row = mission('m-slice', { title: 'Slice release', phase: 'slicing' })
    mountPage({ list: async () => ok([row]), read: async () => ok(detail('m-slice', { phase: 'slicing' })) })

    await selectRow(row.id)
    await findDetail(row.id)
    expect(within(slicingRegion()).getByText(en['slicing.empty'])).not.toBeNull()
  })

  it('marks accepted tickets and offers acceptance to the rest', async () => {
    const row = mission('m-slice', { title: 'Slice release', phase: 'slicing' })
    const card = detail('m-slice', {
      phase: 'slicing',
      applications: [{ name: 'core', path: 'core' }],
      tickets: [ticket('t-1', { accepted: true }), ticket('t-2')],
    })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const accepted = ticketRow('t-1')
    expect(accepted.querySelector('[data-mission-ticket-accepted]')).not.toBeNull()
    expect(within(accepted).getByText(en['slicing.accepted'])).not.toBeNull()
    expect(within(accepted).queryByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) })).toBeNull()
    expect(within(ticketRow('t-2')).getByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) })).not.toBeNull()
  })

  it('accepts a ticket and updates the card without a list read', async () => {
    const row = mission('m-slice', { title: 'Slice release', phase: 'slicing' })
    const card = detail('m-slice', {
      phase: 'slicing',
      applications: [{ name: 'core', path: 'core' }],
      tickets: [ticket('t-1')],
    })
    const accepted = detail('m-slice', {
      phase: 'slicing',
      applications: [{ name: 'core', path: 'core' }],
      tickets: [ticket('t-1', { accepted: true })],
    })
    const pending = deferred<RemoteResult<MissionDetail>>()
    const { acceptCall, listCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      accept: () => pending.promise,
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const target = ticketRow('t-1')
    fireEvent.click(within(target).getByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) }))
    expect(acceptCall).toHaveBeenCalledWith({ id: row.id, ticket: 't-1' })
    expect(within(target).getByRole<HTMLButtonElement>('button', { name: new RegExp(`^${en['slicing.accept']}`) }).disabled).toBe(true)

    pending.resolve(ok(accepted))
    await waitFor(() => { expect(within(target).getByText(en['slicing.accepted'])).not.toBeNull() })
    expect(within(target).queryByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) })).toBeNull()
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('accepts two tickets one after another', async () => {
    const row = mission('m-slice', { title: 'Slice release', phase: 'slicing' })
    const tickets = [ticket('t-1'), ticket('t-2')]
    const card = detail('m-slice', {
      phase: 'slicing',
      applications: [{ name: 'core', path: 'core' }],
      tickets,
    })
    const { acceptCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      accept: async request => ok(detail('m-slice', {
        phase: 'slicing',
        applications: [{ name: 'core', path: 'core' }],
        tickets: tickets.map(item => (item.id === request.ticket ? { ...item, accepted: true } : item)),
      })),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    fireEvent.click(within(ticketRow('t-1')).getByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) }))
    await waitFor(() => { expect(within(ticketRow('t-1')).getByText(en['slicing.accepted'])).not.toBeNull() })
    fireEvent.click(within(ticketRow('t-2')).getByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) }))
    await waitFor(() => { expect(within(ticketRow('t-2')).getByText(en['slicing.accepted'])).not.toBeNull() })

    expect(acceptCall.mock.calls.map(([request]) => request)).toEqual([
      { id: row.id, ticket: 't-1' },
      { id: row.id, ticket: 't-2' },
    ])
  })

  it('reports a refused ticket acceptance and keeps the row', async () => {
    const row = mission('m-slice', { title: 'Slice release', phase: 'slicing' })
    const card = detail('m-slice', {
      phase: 'slicing',
      applications: [{ name: 'core', path: 'core' }],
      tickets: [ticket('t-1')],
    })
    mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      accept: async () => ({
        ok: false,
        error: new RemoteError('mission/ticket-not-found', 'Gone', { missionId: 'm-slice', ticket: 't-1' }),
      }),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    fireEvent.click(within(ticketRow('t-1')).getByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) }))

    const alert = await within(slicingRegion()).findByRole('alert')
    expect(alert.textContent).toBe(en['slicing.failedTicket'])
    expect(within(ticketRow('t-1')).getByRole('button', { name: new RegExp(`^${en['slicing.accept']}`) })).not.toBeNull()
  })


  it('shows the executor cards with their branch, state, last line, and the open action', async () => {
    const alpha = executor('alpha')
    const beta = executor('beta', { status: 'stalled' })
    const row = mission('m-exec', { title: 'Execute release', phase: 'execution' })
    const card = detail('m-exec', {
      phase: 'execution',
      applications: [{ name: 'alpha', path: 'alpha' }, { name: 'beta', path: 'beta' }],
      executors: [alpha, beta],
    })
    // Only alpha reports a live running Session; beta's recorded stall wins anyway.
    const statuses = new Map<SessionId, SessionStatus>([
      [alpha.session, {
        running: true, pendingInteraction: undefined, completionUnread: false, completionFailed: false,
      }],
    ])
    const bench = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      lines: async () => ok([executorLine(alpha.session, 'Alpha slice shipped'), executorLine(beta.session)]),
      statuses,
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const region = await screen.findByRole('region', { name: en['execution.title'] })
    expect(bench.linesCall).toHaveBeenCalledWith(row.id)
    const cards = region.querySelectorAll<HTMLElement>('[data-mission-executor]')
    expect([...cards].map(element => element.dataset.missionExecutor)).toEqual(['alpha', 'beta'])
    const [alphaView, betaView] = cards
    if (alphaView === undefined || betaView === undefined) throw new Error('expected two executor cards')
    expect(alphaView.querySelector('[data-mission-executor-branch]')?.textContent).toBe('mission/mission-1-alpha')
    expect(alphaView.querySelector('[data-mission-executor-status]')?.textContent).toBe(en['execution.status.running'])
    expect(betaView.querySelector('[data-mission-executor-status]')?.textContent).toBe(en['execution.status.stalled'])
    expect(alphaView.querySelector('[data-mission-executor-line]')?.textContent).toBe('Alpha slice shipped')
    expect(betaView.querySelector('[data-mission-executor-line]')?.textContent).toBe(en['execution.noLine'])
    fireEvent.click(alphaView.querySelector<HTMLElement>('[data-mission-executor-open]') as HTMLElement)
    expect(bench.onOpenSession).toHaveBeenCalledWith(alpha.session)
  })

  it('shows a recorded executor pass as ready over the live reading', async () => {
    const ready = executor('alpha', { status: 'ready' })
    const row = mission('m-exec-ready', { title: 'Execute release', phase: 'merge' })
    const card = detail('m-exec-ready', { phase: 'merge', executors: [ready] })
    const statuses = new Map<SessionId, SessionStatus>([
      [ready.session, {
        running: true, pendingInteraction: undefined, completionUnread: false, completionFailed: false,
      }],
    ])
    mountPage({ list: async () => ok([row]), read: async () => ok(card), statuses })

    await selectRow(row.id)
    await findDetail(row.id)
    const region = await screen.findByRole('region', { name: en['execution.title'] })
    expect(region.querySelector('[data-mission-executor-status]')?.textContent).toBe(en['execution.status.ready'])
  })

  it('reports a failed executor-line read and keeps the cards', async () => {
    const alpha = executor('alpha')
    const row = mission('m-exec-failed', { title: 'Execute release', phase: 'execution' })
    const card = detail('m-exec-failed', { phase: 'execution', executors: [alpha] })
    mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      lines: async () => ({
        ok: false, error: new RemoteError('gateway/internal', 'Unavailable', {}),
      }),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const region = await screen.findByRole('region', { name: en['execution.title'] })
    expect(await within(region).findByRole('alert')).not.toBeNull()
    expect(region.querySelector<HTMLElement>('[data-mission-executor="alpha"]')).not.toBeNull()
  })

  it('renders the design card copy in the active dictionary', async () => {
    const row = mission('m-zh', { title: '发布任务', phase: 'design' })
    const card = detail('m-zh', { title: '发布任务', phase: 'design', preflight: applicable })
    mountPage({ list: async () => ok([row]), read: async () => ok(card), dictionary: zh })

    await selectRow(row.id)
    const region = await screen.findByRole('region', { name: zh['detail.label'] })
    expect(await within(region).findByText(zh['detail.applicable'])).not.toBeNull()
    expect(within(region).getByText(zh['detail.entryPoints'])).not.toBeNull()
    expect(within(region).getByRole('button', { name: zh['gate.confirm'] })).not.toBeNull()
  })
})

describe('Missions merge card', () => {
  /** The merge card of the selected Mission. */
  function mergeRegion(): HTMLElement {
    return screen.getByRole('region', { name: en['merge.title'] })
  }

  /**
   * One merge step row.
   * @param state - state the row carries.
   * @returns the row element.
   */
  function stepRow(state: string): HTMLElement {
    const row = mergeRegion().querySelector<HTMLElement>(`[data-mission-merge-step="${state}"]`)
    if (row === null) throw new Error(`No merge step in state ${state}`)
    return row
  }

  /**
   * One pass block.
   * @param application - application the block belongs to.
   * @returns the block element.
   */
  function passBlock(application: string): HTMLElement {
    const block = mergeRegion().querySelector<HTMLElement>(`[data-mission-pass="${application}"]`)
    if (block === null) throw new Error(`No pass block for ${application}`)
    return block
  }

  it('shows every merge step with its branch and state', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'execution' })
    const card = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [
        mergeStep(1, { application: 'core', branch: 'mission/mission-1-core', state: 'accepted' }),
        mergeStep(2, { application: 'web', branch: 'mission/mission-1-web', state: 'ready' }),
      ],
    })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const region = mergeRegion()
    expect(region.getAttribute('data-mission-merge')).toBe('')
    expect(stepRow('accepted').querySelector('[data-mission-merge-branch]')?.textContent)
      .toBe('mission/mission-1-core')
    expect(stepRow('accepted').querySelector('[data-mission-merge-state]')?.textContent)
      .toBe(en['merge.state.accepted'])
    expect(stepRow('ready').querySelector('[data-mission-merge-state]')?.textContent)
      .toBe(en['merge.state.ready'])
    expect(within(region).getAllByRole('heading', { level: 4 }).map(heading => heading.textContent))
      .toEqual(['1', '2'])
  })

  it('shows the tickets, tests, and diff of every pass and marks an accepted one', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'execution' })
    const card = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [mergeStep(1, { application: 'core' })],
      passes: [
        pass('core', {
          tickets: ['t-1', 't-2'],
          tests: ['pnpm exec vitest run core — 12 passed', 'pnpm run lint — clean'],
          diff: 'src/core.ts | 4 ++--',
        }),
      ],
      reviews: [review('core')],
    })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const block = passBlock('core')
    expect(block.querySelector('[data-mission-pass-tickets]')?.textContent).toBe('t-1, t-2')
    expect([...block.querySelectorAll('[data-mission-pass-test]')].map(node => node.textContent))
      .toEqual(['pnpm exec vitest run core — 12 passed', 'pnpm run lint — clean'])
    expect(block.querySelector('[data-mission-pass-diff]')?.textContent).toBe('src/core.ts | 4 ++--')
    expect(block.querySelector('[data-mission-pass-accepted]')?.textContent).toBe(en['merge.accepted'])
    expect(within(block).queryByRole('button', { name: en['merge.accept'] })).toBeNull()
  })

  it('accepts a pass and turns the card into the merge phase without a list read', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'execution' })
    const card = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [mergeStep(1, { application: 'core', state: 'ready' })],
      passes: [pass('core')],
    })
    const accepted = detail('m-merge', {
      phase: 'merge',
      mergeSteps: [mergeStep(1, { application: 'core', state: 'accepted' })],
      passes: [pass('core')],
      reviews: [review('core')],
    })
    const { reviewCall, listCall, source } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      review: async () => ok(accepted),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    fireEvent.click(within(passBlock('core')).getByRole('button', { name: en['merge.accept'] }))

    expect(reviewCall).toHaveBeenCalledWith({ id: row.id, application: 'core', decision: 'accepted' })
    await waitFor(() => { expect(stepRow('accepted')).not.toBeNull() })
    expect(source.hooks.missions.getSnapshot().missions[0]?.phase).toBe('merge')
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('returns a pass with the remark the operator typed', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'execution' })
    const card = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [mergeStep(1, { application: 'core', state: 'ready' })],
      passes: [pass('core')],
    })
    const returned = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [mergeStep(1, { application: 'core', state: 'ready' })],
      passes: [pass('core')],
      reviews: [review('core', { decision: 'returned', remark: 'Cover the retry path' })],
    })
    const { reviewCall } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      review: async () => ok(returned),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    const block = passBlock('core')
    fireEvent.change(within(block).getByLabelText(en['merge.remark']), { target: { value: 'Cover the retry path' } })
    fireEvent.click(within(block).getByRole('button', { name: en['merge.return'] }))

    expect(reviewCall).toHaveBeenCalledWith({
      id: row.id, application: 'core', decision: 'returned', remark: 'Cover the retry path',
    })
    await waitFor(() => {
      expect(passBlock('core').querySelector('[data-mission-pass-returned]')?.textContent)
        .toContain('Cover the retry path')
    })
  })

  it('keeps the return action disabled until a remark is typed', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'execution' })
    const card = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [mergeStep(1, { application: 'core', state: 'ready' })],
      passes: [pass('core')],
    })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    const block = passBlock('core')
    const returnButton = within(block).getByRole<HTMLButtonElement>('button', { name: en['merge.return'] })
    expect(returnButton.disabled).toBe(true)
    fireEvent.change(within(block).getByLabelText(en['merge.remark']), { target: { value: '   ' } })
    expect(returnButton.disabled).toBe(true)
    fireEvent.change(within(block).getByLabelText(en['merge.remark']), { target: { value: 'Fix it' } })
    expect(returnButton.disabled).toBe(false)
  })

  it('reports a refused review and keeps the card', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'execution' })
    const card = detail('m-merge', {
      phase: 'execution',
      mergeSteps: [mergeStep(1, { application: 'core', state: 'ready' })],
      passes: [pass('core')],
    })
    mountPage({
      list: async () => ok([row]),
      read: async () => ok(card),
      review: async () => ({ ok: false, error: new RemoteError('mission/review-invalid', 'Remark required', { reason: 'remark-required' }) }),
    })

    await selectRow(row.id)
    await findDetail(row.id)
    fireEvent.click(within(passBlock('core')).getByRole('button', { name: en['merge.accept'] }))

    expect((await within(mergeRegion()).findByRole('alert')).textContent).toBe(en['merge.failedInvalid'])
    expect(passBlock('core').querySelector('[data-mission-pass-accepted]')).toBeNull()
  })

  it('names the return mark of a conflict', async () => {
    const row = mission('m-merge', { title: 'Merge release', phase: 'design' })
    const card = detail('m-merge', {
      phase: 'design',
      mergeSteps: [
        mergeStep(1, { application: 'core', state: 'merged' }),
        mergeStep(2, { application: 'web', state: 'conflict', reason: 'CONFLICT (content): web.txt' }),
      ],
      passes: [pass('core'), pass('web')],
      reviews: [review('core'), review('web')],
      marks: { application: 'web', ticket: 't-2', reason: 'CONFLICT (content): web.txt' },
    })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    await findDetail(row.id)
    fireEvent.click(screen.getByRole('button', { name: en['phase.merge'] }))
    expect(mergeRegion().querySelector('[data-mission-merge-return]')?.textContent)
      .toContain('CONFLICT (content): web.txt')
    expect(stepRow('conflict').querySelector('[data-mission-merge-state]')?.textContent)
      .toBe(en['merge.state.conflict'])
  })
})

/** Key under which the page remembers one Mission's view. */
function viewKey(id: string): string {
  return `dsh.missions.${id}`
}

/**
 * Parse one stored value the way a later page lifetime reads it.
 * @param key - storage key.
 * @returns the parsed value, or undefined when the key is absent.
 */
function stored(key: string): unknown {
  const raw = localStorage.getItem(key)
  if (raw === null) return undefined
  const value: unknown = JSON.parse(raw)
  return value
}

/** Store one Mission view the way a previous page lifetime did. */
function storeView(id: string, phase: string, context: string): void {
  localStorage.setItem(viewKey(id), JSON.stringify({ phase, context }))
}

// К8.3: the tab stop and the place inside each Mission survive a reload.
describe('Missions page tab stop', () => {
  it('restores the open tabs, the active Mission, and its phase and context tab', async () => {
    const first = mission('m-first', { title: 'First mission' })
    const second = mission('m-second', { title: 'Second mission' })
    localStorage.setItem('dsh.missions.tabs', JSON.stringify([first.id, second.id]))
    localStorage.setItem('dsh.missions.active', JSON.stringify(second.id))
    storeView(second.id, 'execution', 'executors')

    const { readCall } = mountPage({
      list: async () => ok([first, second]),
      read: async id => ok(detail(id, {
        phase: 'execution',
        executors: [executor('core')],
        tickets: [ticket('t-1', { accepted: true, status: 'running' })],
      })),
    })

    await waitFor(() => { expect(readCall).toHaveBeenCalledWith(second.id) })
    await screen.findByRole('region', { name: en['execution.title'] })
    // The two tabs render beside the list tab, and the restored Mission is current.
    expect(screen.getByRole('button', { name: 'First mission' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Second mission' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('button', { name: en['phase.execution'] }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: en['execution.title'] }).getAttribute('aria-pressed')).toBe('true')
    // The list stays behind the restored tab.
    expect(screen.queryByRole('list', { name: en['list.label'] })).toBeNull()
  })

  it('opens a Mission in its own tab and returns to the list from the list tab', async () => {
    const row = mission('m-first', { title: 'First mission' })
    const { readCall } = mountPage({ list: async () => ok([row]) })
    await findRow(row.id)

    await selectRow(row.id)
    await findDetail(row.id)
    expect(readCall).toHaveBeenCalledWith(row.id)
    expect(screen.queryByRole('list', { name: en['list.label'] })).toBeNull()
    expect(stored('dsh.missions.tabs')).toEqual([row.id])
    expect(stored('dsh.missions.active')).toBe(row.id)
    // The default view is the Mission's own phase; a stored view appears when the operator moves it.
    expect(localStorage.getItem(viewKey(row.id))).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    expect(screen.queryByRole('region', { name: en['detail.label'] })).toBeNull()
    expect(screen.getByRole('list', { name: en['list.label'] })).toBeTruthy()
    expect(localStorage.getItem('dsh.missions.active')).toBeNull()
  })

  it('closes a tab, falls back to the previous tab, then to the list', async () => {
    const first = mission('m-first', { title: 'First mission' })
    const second = mission('m-second', { title: 'Second mission' })
    mountPage({ list: async () => ok([first, second]) })
    await findRow(first.id)
    await selectRow(first.id)
    await findDetail(first.id)

    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    await selectRow(second.id)
    await findDetail(second.id)
    expect(screen.getByRole('button', { name: 'Second mission' }).getAttribute('aria-current')).toBe('page')

    const [secondClose] = [...document.querySelectorAll<HTMLElement>(`[data-mission-tab="${second.id}"] [data-mission-tab-close]`)]
    if (secondClose === undefined) throw new Error('no close button on the second tab')
    fireEvent.click(secondClose)
    await findDetail(first.id)
    expect(screen.getByRole('button', { name: 'First mission' }).getAttribute('aria-current')).toBe('page')

    const [firstClose] = [...document.querySelectorAll<HTMLElement>(`[data-mission-tab="${first.id}"] [data-mission-tab-close]`)]
    if (firstClose === undefined) throw new Error('no close button on the first tab')
    fireEvent.click(firstClose)
    expect(screen.getByRole('list', { name: en['list.label'] })).toBeTruthy()
    expect(stored('dsh.missions.tabs')).toEqual([])
  })

  it('shows the cards of the selected phase tab only', async () => {
    const row = mission('m-first', { title: 'First mission' })
    mountPage({
      list: async () => ok([row]),
      read: async () => ok(detail(row.id, {
        phase: 'execution',
        tickets: [ticket('t-1')],
        executors: [executor('core')],
        passes: [pass('core')],
        mergeSteps: [mergeStep(1)],
      })),
    })
    await findRow(row.id)
    await selectRow(row.id)
    await findDetail(row.id)
    expect(screen.getByRole('region', { name: en['slicing.title'] })).toBeTruthy()
    expect(screen.getByRole('region', { name: en['execution.title'] })).toBeTruthy()
    // Passes are reviewed while the Mission executes, so the merge card starts with that view.
    expect(screen.getByRole('region', { name: en['merge.title'] })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en['phase.design'] }))
    expect(screen.queryByRole('region', { name: en['slicing.title'] })).toBeNull()
    expect(screen.queryByRole('region', { name: en['execution.title'] })).toBeNull()
    expect(screen.queryByRole('region', { name: en['merge.title'] })).toBeNull()
    expect(stored(viewKey(row.id))).toEqual({ phase: 'design', context: 'lead' })

    fireEvent.click(screen.getByRole('button', { name: en['phase.merge'] }))
    expect(screen.getByRole('region', { name: en['merge.title'] })).toBeTruthy()
    expect(screen.getByRole('region', { name: en['slicing.title'] })).toBeTruthy()
    expect(stored(viewKey(row.id))).toEqual({ phase: 'merge', context: 'lead' })
  })

  it('switches the right context between the lead, the executors, and the architect', async () => {
    const row = mission('m-first', { title: 'First mission' })
    const { onOpenSession } = mountPage({
      list: async () => ok([row]),
      read: async () => ok(detailWithoutArchitectSession(row.id, {
        phase: 'execution',
        leadSession,
        executors: [executor('core')],
      })),
    })
    await findRow(row.id)
    await selectRow(row.id)
    await findDetail(row.id)
    // The lead tab opens the recorded lead Session.
    const contextBefore = document.querySelector<HTMLElement>('[data-mission-context-panel]')
    if (contextBefore === null) throw new Error('no context panel')
    fireEvent.click(within(contextBefore).getByRole('button', { name: en['execution.open'] }))
    expect(onOpenSession).toHaveBeenCalledWith(leadSession)

    fireEvent.click(screen.getByRole('button', { name: en['execution.title'], pressed: false }))
    const contextPanel = document.querySelector<HTMLElement>('[data-mission-context-panel]')
    if (contextPanel === null) throw new Error('no context panel')
    const executorOpen = within(contextPanel).getAllByRole('button', { name: en['execution.open'] })[0]
    if (executorOpen === undefined) throw new Error('no executor open action')
    fireEvent.click(executorOpen)
    expect(onOpenSession).toHaveBeenCalledWith('core-session')
    expect(stored(viewKey(row.id))).toEqual({ phase: 'execution', context: 'executors' })

    fireEvent.click(screen.getByRole('button', { name: en['route.label'] }))
    expect(screen.getByText(en['context.architectEmpty'])).toBeTruthy()
    expect(stored(viewKey(row.id))).toEqual({ phase: 'execution', context: 'architect' })
  })

  it('deletes the Mission, drops its row and tab, and clears its stored key', async () => {
    const row = mission('m-first', { title: 'First mission' })
    const { deleteCall } = mountPage({ list: async () => ok([row]) })
    await findRow(row.id)
    await selectRow(row.id)
    await findDetail(row.id)
    // Moving the phase tab is what stores the operator's place.
    fireEvent.click(screen.getByRole('button', { name: en['phase.merge'] }))
    expect(localStorage.getItem(viewKey(row.id))).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en['delete.action'] }))
    expect(screen.getByText(en['delete.ask'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['delete.confirm'] }))

    await waitFor(() => { expect(deleteCall).toHaveBeenCalledWith(row.id) })
    await waitFor(() => { expect(localStorage.getItem(viewKey(row.id))).toBeNull() })
    // The deleted row is gone, so the page returns to the empty list.
    expect(screen.getByText(en.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'First mission' })).toBeNull()
    expect(stored('dsh.missions.tabs')).toEqual([])
  })

  it('keeps the tab and names the failure when the deletion fails', async () => {
    const row = mission('m-first', { title: 'First mission' })
    mountPage({
      list: async () => ok([row]),
      delete: async () => failed(),
    })
    await findRow(row.id)
    await selectRow(row.id)
    await findDetail(row.id)
    fireEvent.click(screen.getByRole('button', { name: en['phase.merge'] }))

    fireEvent.click(screen.getByRole('button', { name: en['delete.action'] }))
    fireEvent.click(screen.getByRole('button', { name: en['delete.confirm'] }))

    await screen.findByText(en['delete.failed'])
    expect(screen.getByRole('button', { name: 'First mission' })).toBeTruthy()
    expect(localStorage.getItem(viewKey(row.id))).not.toBeNull()
  })

  it('prunes a stored tab whose Mission the list no longer returns', async () => {
    localStorage.setItem('dsh.missions.tabs', JSON.stringify(['m-gone']))
    localStorage.setItem('dsh.missions.active', JSON.stringify('m-gone'))
    localStorage.setItem(viewKey('m-gone'), JSON.stringify({ phase: 'design', context: 'lead' }))
    const { readCall } = mountPage({ list: async () => ok([]) })

    await screen.findByText(en.empty)
    expect(readCall).not.toHaveBeenCalled()
    expect(stored('dsh.missions.tabs')).toEqual([])
    expect(localStorage.getItem('dsh.missions.active')).toBeNull()
    expect(localStorage.getItem(viewKey('m-gone'))).toBeNull()
  })
})

// К8.3: the restored and live tab strip, the right context, and the delete key.
describe('Missions page tabs and context details', () => {
  it('switches between open tabs, reopens a Mission from the list, and closes an inactive tab', async () => {
    const first = mission('m-first', { title: 'First mission' })
    const second = mission('m-second', { title: 'Second mission' })
    mountPage({ list: async () => ok([first, second]), read: async id => ok(detail(id)) })
    await findRow(first.id)
    await selectRow(first.id)
    await findDetail(first.id)

    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    await selectRow(second.id)
    await findDetail(second.id)

    // The open tab of the first Mission switches back to its card.
    fireEvent.click(screen.getByRole('button', { name: 'First mission' }))
    await findDetail(first.id)
    expect(screen.getByRole('button', { name: 'First mission' }).getAttribute('aria-current')).toBe('page')

    // Closing the inactive second tab leaves the active one alone.
    const [secondClose] = [...document.querySelectorAll<HTMLElement>(`[data-mission-tab="${second.id}"] [data-mission-tab-close]`)]
    if (secondClose === undefined) throw new Error('no close button on the second tab')
    fireEvent.click(secondClose)
    expect(document.querySelector(`[data-mission-tab="${second.id}"]`)).toBeNull()
    expect(screen.getByRole('button', { name: 'First mission' }).getAttribute('aria-current')).toBe('page')

    // Going home and opening the Mission again reuses its stored tab.
    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    await selectRow(first.id)
    await findDetail(first.id)
    expect(document.querySelectorAll(`[data-mission-tab="${first.id}"]`)).toHaveLength(1)
  })

  it('states an empty executor list and opens the architect Session from the context', async () => {
    const row = mission('m-context', { title: 'Context mission' })
    const { onOpenSession } = mountPage({ list: async () => ok([row]), read: async () => ok(detail(row.id)) })
    await findRow(row.id)
    await selectRow(row.id)
    await findDetail(row.id)

    fireEvent.click(screen.getByRole('button', { name: en['execution.title'], pressed: false }))
    expect(screen.getByText(en['context.executorsEmpty'])).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en['route.label'], pressed: false }))
    const panel = document.querySelector<HTMLElement>('[data-mission-context-panel]')
    if (panel === null) throw new Error('no context panel')
    fireEvent.click(within(panel).getByRole('button', { name: en['execution.open'] }))
    expect(onOpenSession).toHaveBeenCalledWith('architect-session')
  })

  it('keeps the active Mission when only another stored tab is pruned', async () => {
    const kept = mission('m-kept', { title: 'Kept mission' })
    localStorage.setItem('dsh.missions.tabs', JSON.stringify(['m-gone', kept.id]))
    localStorage.setItem('dsh.missions.active', JSON.stringify(kept.id))
    localStorage.setItem(viewKey('m-gone'), JSON.stringify({ phase: 'design', context: 'lead' }))
    storeView(kept.id, 'design', 'lead')
    const { readCall } = mountPage({ list: async () => ok([kept]), read: async id => ok(detail(id)) })

    await findDetail(kept.id)
    expect(readCall).toHaveBeenCalledWith(kept.id)
    expect(stored('dsh.missions.tabs')).toEqual([kept.id])
    expect(stored('dsh.missions.active')).toBe(kept.id)
    expect(localStorage.getItem(viewKey('m-gone'))).toBeNull()
  })

  it('cancels the deletion confirmation and names a Mission deleted elsewhere', async () => {
    const row = mission('m-first', { title: 'First mission' })
    mountPage({
      list: async () => ok([row]),
      delete: async () => ({
        ok: false,
        error: new RemoteError('mission/not-found', 'gone', { missionId: row.id }),
      }),
    })
    await findRow(row.id)
    await selectRow(row.id)
    await findDetail(row.id)

    fireEvent.click(screen.getByRole('button', { name: en['delete.action'] }))
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    expect(screen.queryByText(en['delete.ask'])).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en['delete.action'] }))
    fireEvent.click(screen.getByRole('button', { name: en['delete.confirm'] }))
    await screen.findByText(en['delete.failedMissing'])
    expect(screen.getByRole('button', { name: 'First mission' })).toBeTruthy()
  })
})

// К8.2: a delete round trip must not act on the tab strip the click saw.
describe('Missions page deletion race', () => {
  it('keeps a tab the operator opened while the delete was in flight', async () => {
    const first = mission('m-first', { title: 'First mission' })
    const second = mission('m-second', { title: 'Second mission' })
    const pending = deferred<RemoteResult<void>>()
    mountPage({ list: async () => ok([first, second]), read: async id => ok(detail(id)), delete: () => pending.promise })
    await findRow(first.id)
    await selectRow(first.id)
    await findDetail(first.id)

    fireEvent.click(screen.getByRole('button', { name: en['delete.action'] }))
    fireEvent.click(screen.getByRole('button', { name: en['delete.confirm'] }))
    // While the Host call runs, the operator returns to the list and opens the
    // second Mission in its own tab.
    fireEvent.click(screen.getByRole('button', { name: en['tabs.home'] }))
    await selectRow(second.id)
    await findDetail(second.id)

    await act(async () => {
      pending.resolve(ok(undefined))
      await Promise.resolve()
    })

    await waitFor(() => { expect(stored('dsh.missions.tabs')).toEqual([second.id]) })
    expect(screen.getByRole('button', { name: 'Second mission' }).getAttribute('aria-current')).toBe('page')
    expect(document.querySelector(`[data-mission-tab="${first.id}"]`)).toBeNull()
    expect(screen.queryByRole('button', { name: 'First mission' })).toBeNull()
  })
})
