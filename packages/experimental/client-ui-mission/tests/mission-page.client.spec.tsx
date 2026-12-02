// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { MissionId, MissionSummary } from '@deepseek-ai/dsh-mission/types'
import { createMissionSource } from '../src/client/mission-source.ts'
import { MissionPage, type MissionPageProps } from '../src/client/MissionPage.tsx'
import { en, zh } from '../src/client/locales.ts'

type ListCall = () => Promise<RemoteResult<MissionSummary[]>>
type CreateCall = () => Promise<RemoteResult<MissionSummary>>
type Dictionary = typeof en | typeof zh

/** One stored Mission row for the cases below. */
function mission(id: string, overrides: Partial<MissionSummary> = {}): MissionSummary {
  return { id: id as MissionId, title: id, phase: 'design', applications: [], updatedAt: 0, ...overrides }
}

/** Resolve a value through the Remote success branch. */
function ok<T>(value: T): RemoteResult<T> {
  return { ok: true, value }
}

/** One Remote failure in the carrier branch. */
function failed(): RemoteResult<never> {
  return { ok: false, error: new RemoteError('gateway/internal', 'Unavailable', {}) }
}

/** A promise whose settlement the case controls. */
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((accept) => { resolve = accept })
  return { promise, resolve }
}

/**
 * Render the page over a real source with scripted Remote calls.
 * @param list - list call the source addresses.
 * @param create - create call the source addresses.
 * @param dictionary - copy the page renders.
 * @returns the render result and the scripted calls.
 */
function mountPage(
  list: ListCall = async () => ok([]),
  create: CreateCall = async () => ok(mission('created')),
  dictionary: Dictionary = en,
) {
  const listCall = vi.fn<ListCall>(list)
  const createCall = vi.fn<CreateCall>(create)
  const source = createMissionSource({ list: listCall, create: createCall })
  const props: MissionPageProps = {
    useMissions: bindSnapshotSelector(source.hooks.missions),
    onCreate: source.create,
    onRetry: source.refresh,
    t: makeTranslate(dictionary),
  }
  const view = render(<MissionPage {...props} />)
  return { view, props, source, listCall, createCall }
}

/** Open the create form and fill both fields. */
function fillForm(title: string, task: string): void {
  fireEvent.click(screen.getByRole('button', { name: en.create }))
  fireEvent.change(screen.getByLabelText(en['form.title']), { target: { value: title } })
  fireEvent.change(screen.getByLabelText(en['form.task']), { target: { value: task } })
}

afterEach(() => { cleanup() })

describe('Missions page', () => {
  it('shows the loading state, then the localized empty state', async () => {
    const pending = deferred<RemoteResult<MissionSummary[]>>()
    mountPage(() => pending.promise)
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
    mountPage(async () => ok(rows))
    const list = await screen.findByRole('list', { name: en['list.label'] })
    const cards = [...list.children] as HTMLElement[]
    expect(cards).toHaveLength(rows.length)

    const phases = [
      en['phase.design'], en['phase.gates'], en['phase.slicing'],
      en['phase.execution'], en['phase.merge'], en['phase.closed'],
    ]
    cards.forEach((card, index) => {
      const row = rows[index] as MissionSummary
      expect(within(card).getByRole('heading', { name: row.title })).not.toBeNull()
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
    mountPage(async () => ok([row]), undefined, zh)
    const list = await screen.findByRole('list', { name: zh['list.label'] })
    expect(screen.getByText(zh['phase.gates'])).not.toBeNull()
    expect(within(list).getByRole('list', { name: zh['applications.label'] })).not.toBeNull()
  })

  it('shows the load failure and lists again after Retry', async () => {
    const row = mission('m-retry', { title: 'Retry release' })
    const list = vi.fn<ListCall>()
      .mockResolvedValueOnce(failed())
      .mockResolvedValueOnce(ok([row]))
    mountPage(list)

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText(en.loadFailed)).not.toBeNull()
    fireEvent.click(within(alert).getByRole('button', { name: en.retry }))

    expect(await screen.findByRole('heading', { name: row.title })).not.toBeNull()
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
    const { createCall, listCall } = mountPage(undefined, async () => ok(created))
    await screen.findByText(en.empty)

    fillForm('Ship release', 'Ship the release to production')
    fireEvent.click(screen.getByRole('button', { name: en.submit }))

    expect(await screen.findByRole('heading', { name: created.title })).not.toBeNull()
    expect(screen.queryByRole('form')).toBeNull()
    expect(createCall).toHaveBeenCalledWith({ title: 'Ship release', task: 'Ship the release to production' })
    expect(listCall).toHaveBeenCalledTimes(1)
  })

  it('states that a create call is running and disables Submit meanwhile', async () => {
    const pending = deferred<RemoteResult<MissionSummary>>()
    const created = mission('m-pending', { title: 'Pending release' })
    mountPage(undefined, () => pending.promise)
    await screen.findByText(en.empty)

    fillForm('Pending release', 'Wait for the store')
    fireEvent.click(screen.getByRole('button', { name: en.submit }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.submitting }).disabled).toBe(true)

    pending.resolve(ok(created))
    expect(await screen.findByRole('heading', { name: created.title })).not.toBeNull()
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('keeps the form and its values after a create failure, then succeeds on retry', async () => {
    let attempt = 0
    const created = mission('m-late', { title: 'Late release' })
    const { createCall } = mountPage(undefined, async () => {
      attempt += 1
      return attempt === 1
        ? { ok: false, error: new RemoteError('mission/input-invalid', 'Invalid title', { field: 'title' }) }
        : ok(created)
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
    expect(await screen.findByRole('heading', { name: created.title })).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(createCall).toHaveBeenCalledTimes(2)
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
    const { source } = mountPage(async () => {
      calls += 1
      return calls === 1 ? ok([row]) : failed()
    })
    expect(await screen.findByRole('heading', { name: row.title })).not.toBeNull()

    await act(async () => { await source.refresh() })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(en.loadFailed)
    expect(screen.getByRole('heading', { name: row.title })).not.toBeNull()
  })
})
