/** Missions page body: the mission list, the selected design card, and the create form. */
import { useId, useState, type FormEvent } from 'react'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  MissionCreateRequest, MissionDetail, MissionId, MissionPhase,
} from '@deepseek-ai/dsh-mission/types'
import type { MissionCreateOutcome, MissionSnapshot } from './mission-source.ts'
import type { MissionPageKey } from './locales.ts'
import css from './MissionPage.module.css'

/** Injected mission state and the operations the page invokes. */
export interface MissionPageInjected {
  /** Mission list and detail state shared with the page render. */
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
  /**
   * Show one Mission's detail card.
   * @param id - stored identity of the Mission to show.
   * @returns Resolution after the detail read settled.
   */
  readonly onSelect: (id: MissionId) => Promise<void>
  /**
   * Confirm the design gate of one Mission.
   * @param id - stored identity of the Mission whose design the operator approves.
   * @returns Resolution after the gate settled.
   */
  readonly onConfirmDesign: (id: MissionId) => Promise<void>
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
 * Locale key naming one verdict; `waiting` before the architect answers.
 * @param preflight - recorded verdict, absent until the architect submits one.
 * @returns the verdict caption the card renders.
 */
function verdictKey(preflight: MissionDetail['preflight']): MissionPageKey {
  if (preflight === undefined) return 'detail.waiting'
  return preflight.verdict === 'applicable' ? 'detail.applicable' : 'detail.notApplicable'
}

/** Captions of the single plan gate: the resting action and its in-flight text. */
interface GateLabels {
  /** Caption of the resting gate button. */
  readonly action: MissionPageKey
  /** Caption shown while the gate call runs. */
  readonly busy: MissionPageKey
}

/**
 * Captions of the plan gate one verdict opens; absent before the architect answers.
 * @param preflight - recorded verdict, absent until the architect submits one.
 * @returns the resting and in-flight captions, or `undefined` without a verdict.
 */
function gateLabels(preflight: MissionDetail['preflight']): GateLabels | undefined {
  if (preflight === undefined) return undefined
  return preflight.verdict === 'applicable'
    ? { action: 'gate.confirm', busy: 'gate.confirming' }
    : { action: 'gate.close', busy: 'gate.closing' }
}

/** Props of the design card the page renders for the selected Mission. */
interface DesignCardProps {
  /** Detail the Host returned for the selected Mission. */
  readonly detail: MissionDetail
  /** Whether a design-gate call is in flight. */
  readonly confirming: boolean
  /** Whether the latest design-gate call failed. */
  readonly gateFailed: boolean
  /** Operator gate callback. */
  readonly onConfirm: (id: MissionId) => void
  /** Localized copy. */
  readonly t: MissionPageProps['t']
}

/**
 * Render one Mission's task, phase, and verdict, plus the single plan gate while
 * the Mission is still in design.
 * @param props - the Mission detail, gate state, and localized copy.
 * @returns the design card body.
 */
function DesignCard({ detail, confirming, gateFailed, onConfirm, t }: DesignCardProps) {
  const preflight = detail.preflight
  const gate = gateLabels(preflight)
  return (
    <>
      <div className={css.cardHeading}>
        <h2 className={css.cardTitle}>{detail.title}</h2>
        <span className={css.phase}>{t(PHASE_KEYS[detail.phase])}</span>
      </div>
      <div className={css.detailField}>
        <span className={css.detailLabel}>{t('detail.task')}</span>
        <p className={css.detailText}>{detail.task}</p>
      </div>
      <div className={css.detailField}>
        <span className={css.detailLabel}>{t('detail.verdict')}</span>
        <p className={css.detailText} data-mission-verdict={preflight?.verdict ?? 'waiting'}>
          {t(verdictKey(preflight))}
        </p>
      </div>
      {preflight === undefined && <p className={css.note}>{t('detail.waitingNote')}</p>}
      {preflight?.verdict === 'not_applicable' && (
        <>
          <div className={css.detailField}>
            <span className={css.detailLabel}>{t('detail.reason')}</span>
            <p className={css.detailText}>{preflight.reason}</p>
          </div>
          <p className={css.note}>{t('detail.closed')}</p>
        </>
      )}
      {preflight?.verdict === 'applicable' && (
        <ul className={css.verdictApplications} aria-label={t('applications.label')}>
          {preflight.applications.map(application => (
            <li key={application.application} className={css.verdictApplication}>
              <h3 className={css.applicationName}>{application.application}</h3>
              <div className={css.detailField}>
                <span className={css.detailLabel}>{t('detail.entryPoints')}</span>
                <ul className={css.entryPoints}>
                  {application.entryPoints.map(entry => (
                    <li key={entry} className={css.entryPoint}>{entry}</li>
                  ))}
                </ul>
              </div>
              <div className={css.detailField}>
                <span className={css.detailLabel}>{t('detail.result')}</span>
                <p className={css.detailText}>{application.result}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {detail.phase === 'design' && gate !== undefined && (
        <button
          type="button"
          className={css.submit}
          data-mission-gate=""
          disabled={confirming}
          onClick={() => { onConfirm(detail.id) }}
        >
          {t(confirming ? gate.busy : gate.action)}
        </button>
      )}
      {gateFailed && <p className={css.error} role="alert">{t('gate.refused')}</p>}
    </>
  )
}

/**
 * Render the mission list, the design card of the selected Mission, and the
 * create form. The first subscriber reads the list; a successful creation
 * closes the form and shows the returned row without a reload, and a confirmed
 * design gate updates the row and the card in place.
 * @param props - localized copy, the mission snapshot hook, and the list, detail, and gate callbacks.
 * @returns the Missions page body.
 */
export function MissionPage({
  t, useMissions, onCreate, onRetry, onClearFailure, onSelect, onConfirmDesign,
}: MissionPageProps) {
  const snapshot = useMissions(value => value)
  const detail = snapshot.detail
  // A card exists only after a selection; the idle state carries no Mission.
  const selectedId = detail.status === 'idle' ? undefined : detail.selected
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
            {snapshot.missions.map((mission) => {
              const selected = selectedId === mission.id
              return (
                <li
                  key={mission.id}
                  className={selected ? `${css.card} ${css.selected}` : css.card}
                  data-mission-id={mission.id}
                >
                  <button
                    type="button"
                    className={css.cardSelect}
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => { void onSelect(mission.id) }}
                  >
                    <span className={css.cardTitle}>{mission.title}</span>
                    <span className={css.phase}>{t(PHASE_KEYS[mission.phase])}</span>
                  </button>
                  {mission.applications.length > 0 && (
                    <ul className={css.applications} aria-label={t('applications.label')}>
                      {mission.applications.map(application => (
                        <li key={application} className={css.application}>{application}</li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {selectedId !== undefined && (
          <section
            className={css.detail}
            aria-label={t('detail.label')}
            data-mission-detail={selectedId}
          >
            {detail.status === 'loading' && (
              <p className={css.note} role="status">{t('detail.loading')}</p>
            )}
            {detail.status === 'failed' && (
              <p className={css.error} role="alert">{t('detail.failed')}</p>
            )}
            {detail.status === 'ready' && (
              <DesignCard
                detail={detail.value}
                confirming={snapshot.confirming}
                gateFailed={snapshot.gateFailed}
                onConfirm={(id) => { void onConfirmDesign(id) }}
                t={t}
              />
            )}
          </section>
        )}
      </div>
    </section>
  )
}
