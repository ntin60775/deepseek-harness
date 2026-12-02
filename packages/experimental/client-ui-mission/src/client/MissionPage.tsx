/** Missions page body: the mission list and the create form. */
import { useId, useState, type FormEvent } from 'react'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { MissionCreateRequest, MissionPhase } from '@deepseek-ai/dsh-mission/types'
import type { MissionCreateOutcome, MissionSnapshot } from './mission-source.ts'
import type { MissionPageKey } from './locales.ts'
import css from './MissionPage.module.css'

/** Injected mission state and the operations the page invokes. */
export interface MissionPageInjected {
  /** Mission list state shared with the page render. */
  readonly hooks: { readonly missions: HostObservable<MissionSnapshot> }
  /**
   * Create one Mission from the form values.
   * @param request - title and task text the operator supplied.
   * @returns Whether the Host stored the Mission, or why it did not.
   */
  readonly onCreate: (request: MissionCreateRequest) => Promise<MissionCreateOutcome>
  /**
   * Read the mission list again.
   * @returns Resolution after the read settled.
   */
  readonly onRetry: () => Promise<void>
  /** Drop a stale create failure when the form reopens. */
  readonly onClearFailure: () => void
}

/** Props of the Missions page, from the locale and inject shares it reads. */
export type MissionPageProps = PropsLocale<'mission.page'> & InjectFace<MissionPageInjected>

/** Locale key of each workflow phase the list shows. */
const PHASE_KEYS: Record<MissionPhase, MissionPageKey> = {
  design: 'phase.design',
  gates: 'phase.gates',
  slicing: 'phase.slicing',
  execution: 'phase.execution',
  merge: 'phase.merge',
  closed: 'phase.closed',
}

/**
 * Render the mission list and the create form. The first subscriber reads the
 * list; a successful creation closes the form and shows the returned row
 * without a reload.
 * @param props - localized copy, the mission snapshot hook, and create/retry callbacks.
 * @returns the Missions page body.
 */
export function MissionPage({ t, useMissions, onCreate, onRetry, onClearFailure }: MissionPageProps) {
  const snapshot = useMissions(value => value)
  const [formOpen, setFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [task, setTask] = useState('')
  const headingId = useId()
  const formHeadingId = useId()
  const titleId = useId()
  const taskId = useId()
  const canSubmit = title.trim() !== '' && task.trim() !== '' && !snapshot.submitting

  const closeForm = (): void => {
    setFormOpen(false)
    setTitle('')
    setTask('')
  }
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (!canSubmit) return
    void onCreate({ title, task }).then((outcome) => {
      if (outcome.ok) closeForm()
    })
  }

  return (
    <section className={css.page} aria-labelledby={headingId} data-missions-page="">
      <div className={css.content}>
        <header className={css.heading}>
          <h1 id={headingId} className={css.title}>{t('title')}</h1>
          <p className={css.subtitle}>{t('subtitle')}</p>
        </header>
        {!formOpen && (
          <button type="button" className={css.create} onClick={() => {
            // A previous attempt's error copy belongs to the attempt, not to this form.
            onClearFailure()
            setFormOpen(true)
          }}>
            {t('create')}
          </button>
        )}
        {formOpen && (
          <form className={css.form} aria-labelledby={formHeadingId} onSubmit={submit} noValidate>
            <h2 id={formHeadingId} className={css.formHeading}>{t('form.heading')}</h2>
            <label className={css.field} htmlFor={titleId}>
              <span className={css.fieldLabel}>{t('form.title')}</span>
              <input
                id={titleId}
                className={css.input}
                value={title}
                onChange={(event) => { setTitle(event.target.value) }}
              />
            </label>
            <label className={css.field} htmlFor={taskId}>
              <span className={css.fieldLabel}>{t('form.task')}</span>
              <textarea
                id={taskId}
                className={css.textarea}
                rows={4}
                value={task}
                onChange={(event) => { setTask(event.target.value) }}
              />
            </label>
            {snapshot.failure === 'create' && (
              <p className={css.error} role="alert">{t('createFailed')}</p>
            )}
            <div className={css.actions}>
              <button type="submit" className={css.submit} disabled={!canSubmit}>
                {t(snapshot.submitting ? 'submitting' : 'submit')}
              </button>
              <button type="button" className={css.cancel} onClick={closeForm}>
                {t('cancel')}
              </button>
            </div>
          </form>
        )}
        {(snapshot.status === 'idle' || snapshot.status === 'loading') && (
          <p className={css.notice} role="status">{t('loading')}</p>
        )}
        {snapshot.failure === 'load' && (
          <div className={css.notice} role="alert">
            <p className={css.noticeText}>{t('loadFailed')}</p>
            <button type="button" className={css.retry} onClick={() => { void onRetry() }}>
              {t('retry')}
            </button>
          </div>
        )}
        {snapshot.status === 'ready' && snapshot.missions.length === 0 && (
          <p className={css.empty} role="status">{t('empty')}</p>
        )}
        {snapshot.missions.length > 0 && (
          <ul className={css.list} aria-label={t('list.label')}>
            {snapshot.missions.map(mission => (
              <li key={mission.id} className={css.card}>
                <div className={css.cardHeading}>
                  <h2 className={css.cardTitle}>{mission.title}</h2>
                  <span className={css.phase}>{t(PHASE_KEYS[mission.phase])}</span>
                </div>
                {mission.applications.length > 0 && (
                  <ul className={css.applications} aria-label={t('applications.label')}>
                    {mission.applications.map(application => (
                      <li key={application} className={css.application}>{application}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
