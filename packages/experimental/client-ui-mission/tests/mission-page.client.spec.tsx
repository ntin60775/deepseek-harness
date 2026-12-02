// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionDetail, MissionSummary } from '@deepseek-ai/dsh-mission/types'
import { createMissionSource } from '../src/client/mission-source.ts'
import { MissionPage, type MissionPageProps } from '../src/client/MissionPage.tsx'
import { en, zh } from '../src/client/locales.ts'
import {
  applicable, deferred, detail, failed, gateRefused, mission, notApplicable, ok,
  type CreateCall, type DetailCall, type GateCall, type ListCall,
} from './remote-fixtures.client.ts'

type Dictionary = typeof en | typeof zh

/** Scripted Remote calls the page can address. */
interface PageBench {
  readonly list?: ListCall
  readonly create?: CreateCall
  readonly read?: DetailCall
  readonly gate?: GateCall
  readonly dictionary?: Dictionary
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
  const source = createMissionSource({
    list: listCall, create: createCall, detail: readCall, confirmDesign: gateCall,
  })
  const props: MissionPageProps = {
    useMissions: bindSnapshotSelector(source.hooks.missions),
    onCreate: source.create,
    onRetry: source.refresh,
    onClearFailure: source.clearFailure,
    onSelect: source.select,
    onConfirmDesign: source.confirmDesign,
    t: makeTranslate(calls.dictionary ?? en),
  }
  const view = render(<MissionPage {...props} />)
  return { view, props, source, listCall, createCall, readCall, gateCall }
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

/** The design card region of the selected Mission. */
function detailRegion(): HTMLElement {
  return screen.getByRole('region', { name: en['detail.label'] })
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

afterEach(() => { cleanup() })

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

  it('marks the selected row as current and reads its design card', async () => {
    const first = mission('m-first', { title: 'First release', phase: 'design' })
    const second = mission('m-second', { title: 'Second release', phase: 'design' })
    const card = detail('m-first', { title: 'First release', task: 'Ship the first release', preflight: applicable })
    mountPage({ list: async () => ok([first, second]), read: async () => ok(card) })

    await selectRow(first.id)
    const firstButton = within(await findRow(first.id)).getByRole('button')
    expect(firstButton.getAttribute('aria-current')).toBe('true')
    expect(within(await findRow(second.id)).getByRole('button').getAttribute('aria-current')).toBeNull()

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
    expect(within(detailRegion()).getByText(en['detail.loading'])).not.toBeNull()

    pending.resolve(ok(detail('m-slow')))
    expect(await within(detailRegion()).findByText(en['detail.waiting'])).not.toBeNull()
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
    expect(within(region).queryByRole('button')).toBeNull()
  })

  it('renders a waiting note before the architect returns a verdict', async () => {
    const row = mission('m-waiting', { title: 'Waiting release' })
    const card = detail('m-waiting', { title: 'Waiting release' })
    mountPage({ list: async () => ok([row]), read: async () => ok(card) })

    await selectRow(row.id)
    const region = await findDetail(row.id)
    expect(within(region).getByText(en['detail.waiting'])).not.toBeNull()
    expect(within(region).getByText(en['detail.waitingNote'])).not.toBeNull()
    expect(within(region).queryByRole('button')).toBeNull()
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
    expect(within(await findRow(row.id)).getByText(en['phase.closed'])).not.toBeNull()
    expect(within(region).queryByRole('button')).toBeNull()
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
    const alert = await within(detailRegion()).findByRole('alert')
    expect(alert.textContent).toBe(en['detail.failed'])
    expect(within(detailRegion()).queryByRole('button', { name: en['gate.confirm'] })).toBeNull()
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
