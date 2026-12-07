// @vitest-environment jsdom
/** The Mission row's Plugins page: five groups, the named refusal, and the preset roster states. */
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { bindSnapshotSelector, stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import type { MissionConfigInput } from '@deepseek-ai/dsh-mission'
import { en } from '../src/client/locales.ts'
import { MissionSettingsForm } from '../src/client/mission-settings-form.ts'
import { MissionSettings, sandboxModeOf, type MissionSettingsProps } from '../src/client/MissionSettings.tsx'

afterEach(cleanup)

const CONFIG: MissionConfigInput = {
  repository: '/repo',
  applications: [{ name: 'web', path: 'apps/web' }],
  roles: {
    architect: { provider: 'fixture', model: 'architect' },
    lead: { provider: 'fixture', model: 'lead' },
    executor: { provider: 'fixture', model: 'executor' },
  },
  executor: { sandboxMode: 'workspace-write' },
  validationPool: [
    { provider: 'fixture', model: 'pool-1' },
    { provider: 'fixture', model: 'pool-2' },
    { provider: 'fixture', model: 'pool-3' },
  ],
}

/** Translate one dictionary key with its template params. */
function translate(key: keyof typeof en, params?: Record<string, string>): string {
  return en[key].replace(/\{(\w+)\}/gu, (_match, name: string) => params?.[name] ?? '')
}

/**
 * Mount the page over a stubbed scope.
 * @param options - whether the namespace is served, writable, and what the roster read does.
 * @returns the form, the props, and the rendered page.
 */
function mount(options: { served?: boolean; writable?: boolean; presets?: () => Promise<readonly string[]> } = {}) {
  const served = options.served ?? true
  const scope = stubConfigForm<MissionConfigInput>()
  if (served) {
    scope.publish({
      status: 'ready', value: CONFIG, base: undefined, user: CONFIG,
      writable: options.writable ?? true, revision: 2,
    })
  }
  const loadPresets = vi.fn(options.presets ?? (() => Promise.resolve(['ship', 'standard'])))
  const form = new MissionSettingsForm(scope.scope, loadPresets, () => {})
  const { hooks, ...actions } = form.inject()
  const discard = vi.fn(() => { actions.discard() })
  const props = {
    view: 'page', ...actions, discard, useMissionSettings: bindSnapshotSelector(hooks.missionSettings), t: translate,
  } as MissionSettingsProps
  return { form, scope, props, loadPresets, rendered: render(<MissionSettings {...props} />) }
}

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('names the five groups in the summary view', () => {
  const m = mount()
  try {
    m.rendered.unmount()
    const summary = render(<MissionSettings {...m.props} view="summary" />)
    expect(summary.container.textContent).toBe(en['settings.summary'])
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('renders the served configuration in five labelled groups', () => {
  const m = mount()
  try {
    expect(m.rendered.getByRole('group', { name: en['settings.repository.label'] })).toBeTruthy()
    expect(m.rendered.getByRole('group', { name: en['settings.applications.label'] })).toBeTruthy()
    expect(m.rendered.getByRole('group', { name: en['settings.roles.label'] })).toBeTruthy()
    expect(m.rendered.getByRole('group', { name: en['settings.executor.label'] })).toBeTruthy()
    expect(m.rendered.getByRole('group', { name: en['settings.pool.label'] })).toBeTruthy()
    expect(m.rendered.getByLabelText(en['settings.repository.label'])).toHaveProperty('value', '/repo')
    expect(m.rendered.getByLabelText(`${en['settings.applications.name']} 1`)).toHaveProperty('value', 'web')
    expect(m.rendered.getByLabelText(`${en['settings.applications.path']} 1`)).toHaveProperty('value', 'apps/web')
    expect(m.rendered.getByLabelText(`${en['settings.applications.preset']} 1`)).toHaveProperty('value', '')
    expect(m.rendered.getByLabelText(`${en['settings.roles.architect']} ${en['route.provider']}`)).toHaveProperty('value', 'fixture')
    expect(m.rendered.getByLabelText(en['settings.executor.sandboxMode'])).toHaveProperty('value', 'workspace-write')
    expect(m.rendered.getByLabelText(`${en['route.model']} 1`)).toHaveProperty('value', 'pool-1')
    expect(m.rendered.getByText(en['settings.reload'])).toBeTruthy()
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('shows the unavailable line while the Host does not serve the namespace', () => {
  const m = mount({ served: false })
  try {
    expect(m.rendered.getByText(en['settings.unavailable'])).toBeTruthy()
    expect(m.rendered.queryByRole('group')).toBeNull()
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('shows the read-only notice and disables every control', () => {
  const m = mount({ writable: false })
  try {
    expect(m.rendered.getByText(en['settings.readOnly'])).toBeTruthy()
    expect(m.rendered.getByLabelText(en['settings.repository.label'])).toHaveProperty('disabled', true)
    expect(m.rendered.getByRole('button', { name: en['settings.save'] })).toHaveProperty('disabled', true)
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('stages every group through the page controls', () => {
  const m = mount()
  try {
    fireEvent.change(m.rendered.getByLabelText(en['settings.repository.label']), { target: { value: '/next' } })
    fireEvent.change(m.rendered.getByLabelText(`${en['settings.applications.name']} 1`), { target: { value: 'frontend' } })
    fireEvent.change(m.rendered.getByLabelText(`${en['settings.applications.path']} 1`), { target: { value: 'apps/frontend' } })
    fireEvent.click(m.rendered.getByRole('button', { name: en['settings.applications.add'] }))
    fireEvent.change(m.rendered.getByLabelText(`${en['settings.applications.preset']} 2`), { target: { value: 'ship' } })
    fireEvent.click(m.rendered.getAllByRole('button', { name: en['settings.applications.remove'] })[0] as HTMLElement)
    fireEvent.change(m.rendered.getByLabelText(`${en['settings.roles.lead']} ${en['route.effort']}`), { target: { value: 'high' } })
    fireEvent.change(m.rendered.getByLabelText(en['settings.executor.sandboxMode']), { target: { value: 'read-only' } })
    fireEvent.change(m.rendered.getByLabelText(en['settings.executor.maxSteps']), { target: { value: '12' } })
    fireEvent.change(m.rendered.getByLabelText(en['settings.executor.maxMinutes']), { target: { value: '30' } })
    fireEvent.change(m.rendered.getByLabelText(en['settings.executor.writableRoots']), { target: { value: '/store' } })
    fireEvent.change(m.rendered.getByLabelText(en['settings.executor.bootstrap']), { target: { value: 'pnpm install' } })
    fireEvent.change(m.rendered.getByLabelText(`${en['route.provider']} 1`), { target: { value: 'other' } })
    fireEvent.click(m.rendered.getByRole('button', { name: en['settings.pool.add'] }))
    fireEvent.click(m.rendered.getAllByRole('button', { name: en['settings.pool.remove'] })[3] as HTMLElement)
    const draft = m.form.inject().hooks.missionSettings.getSnapshot().draft
    expect(draft.repository).toBe('/next')
    expect(draft.applications).toHaveLength(1)
    expect(draft.roles.lead.effort).toBe('high')
    expect(draft.executor).toMatchObject({ sandboxMode: 'read-only', maxSteps: '12', maxMinutes: '30', writableRoots: '/store', bootstrap: 'pnpm install' })
    expect(draft.validationPool[0]?.provider).toBe('other')
    expect(draft.validationPool).toHaveLength(3)
    expect(m.rendered.getByRole('button', { name: en['settings.save'] })).toHaveProperty('disabled', false)
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('offers the roster, the mode default, and an unknown stored preset', async () => {
  const m = mount()
  try {
    const preset = m.rendered.getByLabelText(`${en['settings.applications.preset']} 1`)
    // The roster read starts on mount; the options appear once it settles.
    await waitFor(() => {
      expect([...preset.querySelectorAll('option')].map(option => option.value)).toEqual(['', 'ship', 'standard'])
    })
    act(() => {
      m.scope.publish({
        status: 'ready', value: { ...CONFIG, applications: [{ name: 'web', path: 'apps/web', preset: 'ghost' }] },
        base: undefined, user: CONFIG, writable: true, revision: 3,
      })
    })
    const unknown = m.rendered.getByLabelText(`${en['settings.applications.preset']} 1`)
    expect(unknown).toHaveProperty('value', 'ghost')
    expect([...unknown.querySelectorAll('option')].map(option => option.value)).toEqual(['', 'ghost', 'ship', 'standard'])
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
it('names the refusal above the controls and writes nothing', () => {
  const m = mount()
  try {
    fireEvent.change(m.rendered.getByLabelText(en['settings.repository.label']), { target: { value: ' ' } })
    fireEvent.click(m.rendered.getByRole('button', { name: en['settings.save'] }))
    expect(m.rendered.getByRole('alert').textContent).toBe(en['settings.error.repository'])
    expect(m.scope.mutate).not.toHaveBeenCalled()
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.4; spec: docs/plans/mission-mode.md#Г18 */
it('retries a failed preset roster read and names the failure', async () => {
  const loadPresets = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(['ship'])
  const m = mount({ presets: loadPresets })
  try {
    await waitFor(() => { expect(m.rendered.getByRole('alert').textContent).toBe(en['settings.error.presets']) })
    fireEvent.click(m.rendered.getByRole('button', { name: en.retry }))
    await waitFor(() => { expect(loadPresets).toHaveBeenCalledTimes(2) })
    await waitFor(() => {
      expect([...m.rendered.getByLabelText(`${en['settings.applications.preset']} 1`).querySelectorAll('option')].map(option => option.value))
        .toEqual(['', 'ship'])
    })
  } finally { m.form.dispose() }
})

/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('discards the staged draft when the page unmounts', () => {
  const m = mount()
  try {
    fireEvent.change(m.rendered.getByLabelText(en['settings.repository.label']), { target: { value: '/staged' } })
    m.rendered.unmount()
    expect(m.props.discard).toHaveBeenCalledTimes(1)
    expect(m.form.inject().hooks.missionSettings.getSnapshot().draft.repository).toBe('/repo')
  } finally { m.form.dispose() }
})
/** spec: tickets/mission-mode/12-plugin-card.md#К12.3; spec: docs/plans/mission-mode.md#Г18 */
it('resolves the sandbox value the select offers and refuses any other', () => {
  expect(sandboxModeOf('read-only')).toBe('read-only')
  expect(sandboxModeOf('workspace-write')).toBe('workspace-write')
  expect(sandboxModeOf('danger-full-access')).toBe('danger-full-access')
  expect(() => sandboxModeOf('bogus')).toThrow('unknown mission sandbox mode "bogus"')
})
