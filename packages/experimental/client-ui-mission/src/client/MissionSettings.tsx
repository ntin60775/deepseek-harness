/**
 * The `mission` row's page on the Plugins page: the five configuration groups
 * of Mission mode as one form. The rows validate the draft against the four
 * named refusals before saving, and the save writes the profile; the plugin
 * reads the values at load, so the page names the reload the change needs.
 */

import { useEffect, useId } from 'react'
import { SettingsForm } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SettingsFormLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { NS } from './locales.ts'
import type {
  MissionApplicationField, MissionRoleName, MissionRouteField, MissionSandboxMode, MissionSettingsInjected,
} from './mission-settings-form.ts'
import css from './MissionSettings.module.css'

/** The Mission row's configuration page props. */
export type MissionSettingsProps =
  PropsRuntime<'plugins.row.config'> & PropsLocale<typeof NS> & InjectFace<MissionSettingsInjected>

/** The mode roles in the order the page lists them. */
const ROLES: readonly { readonly role: MissionRoleName; readonly label: 'settings.roles.architect' | 'settings.roles.lead' | 'settings.roles.executor' }[] = [
  { role: 'architect', label: 'settings.roles.architect' },
  { role: 'lead', label: 'settings.roles.lead' },
  { role: 'executor', label: 'settings.roles.executor' },
]

/** Sandbox modes the executor policy offers. */
const SANDBOX_MODES: readonly {
  readonly mode: MissionSandboxMode
  readonly label: 'settings.executor.sandbox.readOnly' | 'settings.executor.sandbox.workspaceWrite' | 'settings.executor.sandbox.dangerFullAccess'
}[] = [
  { mode: 'read-only', label: 'settings.executor.sandbox.readOnly' },
  { mode: 'workspace-write', label: 'settings.executor.sandbox.workspaceWrite' },
  { mode: 'danger-full-access', label: 'settings.executor.sandbox.dangerFullAccess' },
]

/** Route fields the role and validation-pool rows edit. */
const ROUTE_FIELDS: readonly { readonly field: MissionRouteField; readonly label: 'route.provider' | 'route.model' | 'route.effort' }[] = [
  { field: 'provider', label: 'route.provider' },
  { field: 'model', label: 'route.model' },
  { field: 'effort', label: 'route.effort' },
]

/** Application fields one row edits. */
const APPLICATION_FIELDS: readonly { readonly field: MissionApplicationField; readonly label: 'settings.applications.name' | 'settings.applications.path' }[] = [
  { field: 'name', label: 'settings.applications.name' },
  { field: 'path', label: 'settings.applications.path' },
]

/**
 * Resolve the sandbox mode a select option reports.
 * @param value - option value of the sandbox-mode select.
 * @returns the mode the executor policy records.
 * @throws when the value is not one of the three modes the select offers.
 */
export function sandboxModeOf(value: string): MissionSandboxMode {
  const found = SANDBOX_MODES.find(entry => entry.mode === value)
  if (found === undefined) throw new Error(`unknown mission sandbox mode "${value}"`)
  return found.mode
}

/**
 * Copy of the shared form frame.
 * @param t - the page's translate seat.
 * @returns the frame's labels.
 */
function formLabels(t: MissionSettingsProps['t']): SettingsFormLabels {
  return {
    unavailable: t('settings.unavailable'), readOnly: t('settings.readOnly'), saveFailed: t('settings.saveFailed'),
    save: t('settings.save'), saving: t('settings.saving'),
  }
}

/**
 * Render one role's route row.
 * @param props - the row's role and label, its draft, the edit action, and copy.
 * @returns three labelled inputs.
 */
function RoleRow({ label, role, draft, edit, t, disabled, id }: {
  readonly label: string
  readonly role: MissionRoleName
  readonly draft: { provider: string; model: string; effort: string }
  readonly edit: MissionSettingsInjected['editRole']
  readonly t: MissionSettingsProps['t']
  readonly disabled: boolean
  readonly id: (field: MissionRouteField) => string
}) {
  return <div className={css.routeRow}>
    <span className={css.rowLabel}>{label}</span>
    <div className={css.routeFields}>
      {ROUTE_FIELDS.map(({ field, label: fieldLabel }) => <label key={field} className={css.field} htmlFor={id(field)}>
        <span className={css.fieldLabel}>{t(fieldLabel)}</span>
        <input
          id={id(field)}
          className={css.input}
          aria-label={`${label} ${t(fieldLabel)}`}
          value={draft[field]}
          disabled={disabled}
          onChange={(event) => { edit(role, field, event.target.value) }}
        />
      </label>)}
    </div>
  </div>
}

/**
 * Render the Mission row configuration page.
 * @param props - the Plugins page view, the staged draft, and its actions.
 * @returns the summary line, or the form of the five groups.
 */
export function MissionSettings(props: MissionSettingsProps) {
  const { t } = props
  const base = useId()
  const state = props.useMissionSettings(value => value)
  const loadPresets = props.loadPresets
  useEffect(() => { loadPresets() }, [loadPresets])
  if (props.view === 'summary') return t('settings.summary')
  const disabled = !state.writable || state.saving
  const draft = state.draft
  const fieldId = (name: string): string => `${base}-${name}`
  return <SettingsForm labels={formLabels(t)} state={state} onSave={props.save} onDiscard={props.discard}>
    <p className={css.note} role="status">{t('settings.reload')}</p>
    {state.error !== null && <p className={css.error} role="alert">{t(state.error.key, state.error.params)}</p>}

    <fieldset className={css.group}>
      <legend className={css.groupTitle}>{t('settings.repository.label')}</legend>
      <label className={css.field} htmlFor={fieldId('repository')}>
        <span className={css.fieldLabel}>{t('settings.repository.label')}</span>
        <input
          id={fieldId('repository')}
          className={css.input}
          aria-label={t('settings.repository.label')}
          value={draft.repository}
          disabled={disabled}
          onChange={(event) => { props.editRepository(event.target.value) }}
        />
        <span className={css.hint}>{t('settings.repository.hint')}</span>
      </label>
    </fieldset>

    <fieldset className={css.group}>
      <legend className={css.groupTitle}>{t('settings.applications.label')}</legend>
      <p className={css.hint}>{t('settings.applications.hint')}</p>
      {draft.applications.map((application, index) => <div className={css.applicationRow} key={index}>
        {APPLICATION_FIELDS.map(({ field, label }) => <label key={field} className={css.field} htmlFor={fieldId(`application-${index}-${field}`)}>
          <span className={css.fieldLabel}>{`${t(label)} ${index + 1}`}</span>
          <input
            id={fieldId(`application-${index}-${field}`)}
            className={css.input}
            value={application[field]}
            disabled={disabled}
            onChange={(event) => { props.editApplication(index, field, event.target.value) }}
          />
        </label>)}
        <label className={css.field} htmlFor={fieldId(`application-${index}-preset`)}>
          <span className={css.fieldLabel}>{`${t('settings.applications.preset')} ${index + 1}`}</span>
          <select
            id={fieldId(`application-${index}-preset`)}
            className={css.input}
            value={application.preset}
            disabled={disabled}
            onChange={(event) => { props.editApplication(index, 'preset', event.target.value) }}
          >
            <option value="">{t('settings.applications.presetDefault')}</option>
            {application.preset !== '' && !state.presets.ids.includes(application.preset)
              ? <option value={application.preset}>{application.preset}</option>
              : null}
            {state.presets.ids.map(preset => <option key={preset} value={preset}>{preset}</option>)}
          </select>
        </label>
        <button
          type="button"
          className={css.textAction}
          disabled={disabled}
          onClick={() => { props.removeApplication(index) }}
        >
          {t('settings.applications.remove')}
        </button>
      </div>)}
      <button type="button" className={css.textAction} disabled={disabled} onClick={props.addApplication}>
        {t('settings.applications.add')}
      </button>
      {state.presets.status === 'failed' && <div className={css.notice}>
        <p className={css.error} role="alert">{t('settings.error.presets')}</p>
        <button type="button" className={css.textAction} disabled={disabled} onClick={loadPresets}>
          {t('retry')}
        </button>
      </div>}
    </fieldset>

    <fieldset className={css.group}>
      <legend className={css.groupTitle}>{t('settings.roles.label')}</legend>
      {ROLES.map(({ role, label }) => <RoleRow
        key={role}
        role={role}
        label={t(label)}
        draft={draft.roles[role]}
        edit={props.editRole}
        t={t}
        disabled={disabled}
        id={field => fieldId(`role-${role}-${field}`)}
      />)}
    </fieldset>

    <fieldset className={css.group}>
      <legend className={css.groupTitle}>{t('settings.executor.label')}</legend>
      <label className={css.field} htmlFor={fieldId('sandboxMode')}>
        <span className={css.fieldLabel}>{t('settings.executor.sandboxMode')}</span>
        <select
          id={fieldId('sandboxMode')}
          className={css.input}
          value={draft.executor.sandboxMode}
          disabled={disabled}
          onChange={(event) => { props.setSandboxMode(sandboxModeOf(event.target.value)) }}
        >
          {SANDBOX_MODES.map(({ mode, label }) => <option key={mode} value={mode}>{t(label)}</option>)}
        </select>
      </label>
      <div className={css.limits}>
        <label className={css.field} htmlFor={fieldId('maxSteps')}>
          <span className={css.fieldLabel}>{t('settings.executor.maxSteps')}</span>
          <input
            id={fieldId('maxSteps')}
            className={css.input}
            type="text"
            inputMode="numeric"
            value={draft.executor.maxSteps}
            disabled={disabled}
            onChange={(event) => { props.editExecutor('maxSteps', event.target.value) }}
          />
        </label>
        <label className={css.field} htmlFor={fieldId('maxMinutes')}>
          <span className={css.fieldLabel}>{t('settings.executor.maxMinutes')}</span>
          <input
            id={fieldId('maxMinutes')}
            className={css.input}
            type="text"
            inputMode="numeric"
            value={draft.executor.maxMinutes}
            disabled={disabled}
            onChange={(event) => { props.editExecutor('maxMinutes', event.target.value) }}
          />
        </label>
      </div>
      <p className={css.hint}>{t('settings.executor.optional')}</p>
      <label className={css.field} htmlFor={fieldId('writableRoots')}>
        <span className={css.fieldLabel}>{t('settings.executor.writableRoots')}</span>
        <textarea
          id={fieldId('writableRoots')}
          className={css.textarea}
          aria-label={t('settings.executor.writableRoots')}
          rows={3}
          value={draft.executor.writableRoots}
          disabled={disabled}
          onChange={(event) => { props.editExecutor('writableRoots', event.target.value) }}
        />
        <span className={css.hint}>{t('settings.executor.lines')}</span>
      </label>
      <label className={css.field} htmlFor={fieldId('bootstrap')}>
        <span className={css.fieldLabel}>{t('settings.executor.bootstrap')}</span>
        <textarea
          id={fieldId('bootstrap')}
          className={css.textarea}
          aria-label={t('settings.executor.bootstrap')}
          rows={3}
          value={draft.executor.bootstrap}
          disabled={disabled}
          onChange={(event) => { props.editExecutor('bootstrap', event.target.value) }}
        />
        <span className={css.hint}>{t('settings.executor.argv')}</span>
      </label>
    </fieldset>

    <fieldset className={css.group}>
      <legend className={css.groupTitle}>{t('settings.pool.label')}</legend>
      <p className={css.hint}>{t('settings.pool.hint')}</p>
      {draft.validationPool.map((route, index) => <div className={css.routeRow} key={index}>
        <span className={css.rowLabel}>{`${index + 1}`}</span>
        <div className={css.routeFields}>
          {ROUTE_FIELDS.map(({ field, label }) => <label key={field} className={css.field} htmlFor={fieldId(`pool-${index}-${field}`)}>
            <span className={css.fieldLabel}>{`${t(label)} ${index + 1}`}</span>
            <input
              id={fieldId(`pool-${index}-${field}`)}
              className={css.input}
              value={route[field]}
              disabled={disabled}
              onChange={(event) => { props.editPoolRoute(index, field, event.target.value) }}
            />
          </label>)}
        </div>
        <button
          type="button"
          className={css.textAction}
          disabled={disabled}
          onClick={() => { props.removePoolRoute(index) }}
        >
          {t('settings.pool.remove')}
        </button>
      </div>)}
      <button type="button" className={css.textAction} disabled={disabled} onClick={props.addPoolRoute}>
        {t('settings.pool.add')}
      </button>
    </fieldset>
  </SettingsForm>
}
