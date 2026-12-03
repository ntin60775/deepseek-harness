/** Missions page body: the mission list, the selected design, execution, and merge cards, and the create form. */
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import type { ModelCatalog, ModelCatalogModel, ModelProviderGroup } from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionStatusSnapshot, UseSessionStatus } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  MissionCreateRequest, MissionDetail, MissionExecutor, MissionId, MissionMergeStepState, MissionPass,
  MissionPassReviewRequest, MissionPhase, MissionRouteChangeRequest, MissionTicketAcceptRequest, MissionTicketStatus,
} from '@deepseek-ai/dsh-mission/types'
import type {
  MissionCatalogState, MissionCreateOutcome, MissionExecutorState, MissionReviewFailure, MissionRouteFailure,
  MissionRouteRole, MissionSnapshot, MissionTicketFailure,
} from './mission-source.ts'
import type { MissionPageKey } from './locales.ts'
import css from './MissionPage.module.css'

/** Injected mission state and the operations the page invokes. */
export interface MissionPageInjected {
  /** Mission list, detail, catalog, and route state shared with the page render. */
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
  /**
   * Read the model catalog the route pickers offer.
   * @returns Resolution after the catalog read settled.
   */
  readonly onLoadCatalog: () => Promise<void>
  /**
   * Move the architect Session of one Mission to another route.
   * @param request - Mission identity plus the route the operator picked.
   * @returns Whether the Host stored the route.
   */
  readonly onSetArchitectRoute: (request: MissionRouteChangeRequest) => Promise<boolean>
  /**
   * Move the lead Session of one Mission to another route.
   * @param request - Mission identity plus the route the operator picked.
   * @returns Whether the Host stored the route.
   */
  readonly onSetLeadRoute: (request: MissionRouteChangeRequest) => Promise<boolean>
  /**
   * Accept one sliced ticket of a Mission.
   * @param request - Mission identity plus the ticket the operator accepted.
   * @returns Whether the Host recorded the acceptance.
   */
  readonly onAcceptTicket: (request: MissionTicketAcceptRequest) => Promise<boolean>
  /**
   * Record the operator's verdict on one executor pass.
   * @param request - Mission, application, decision, and the return remark.
   * @returns Whether the Host recorded the review.
   */
  readonly onReviewPass: (request: MissionPassReviewRequest) => Promise<boolean>
  /**
   * Show one executor Session in the ordinary conversation view.
   * @param session - executor Session to open.
   */
  readonly onOpenSession: (session: SessionId) => void
}

/** Props of the Missions page: locale, injected operations, and the global Session status hook. */
export type MissionPageProps = PropsLocale<'mission.page'> & InjectFace<MissionPageInjected> & {
  /** Live Session status the executor cards read running state from. */
  readonly useSessionStatus: UseSessionStatus
}

/** Executor state one card shows: the recorded stall or pass wins, live running comes next. */
type MissionExecutorView = 'running' | 'idle' | 'stalled' | 'ready'

/** Locale key of each executor state the card shows. */
const EXECUTOR_STATUS_KEYS: Record<MissionExecutorView, MissionPageKey> = {
  running: 'execution.status.running',
  idle: 'execution.status.idle',
  stalled: 'execution.status.stalled',
  ready: 'execution.status.ready',
}

/** Locale key of each ticket execution state. */
const TICKET_STATUS_KEYS: Record<MissionTicketStatus, MissionPageKey> = {
  pending: 'slicing.status.pending',
  running: 'slicing.status.running',
  ready: 'slicing.status.ready',
  merged: 'slicing.status.merged',
  returned: 'slicing.status.returned',
}

/** Locale key of each ticket-acceptance failure. */
const TICKET_FAILURE_KEYS: Record<MissionTicketFailure, MissionPageKey> = {
  'ticket-not-found': 'slicing.failedTicket',
  'not-found': 'slicing.failedMissing',
  'host': 'slicing.failed',
}

/** Locale key of each workflow phase the list shows. */
const PHASE_KEYS: Record<MissionPhase, MissionPageKey> = {
  design: 'phase.design',
  gates: 'phase.gates',
  slicing: 'phase.slicing',
  execution: 'phase.execution',
  merge: 'phase.merge',
  closed: 'phase.closed',
}

/** Locale key of each merge-step state. */
const MERGE_STATE_KEYS: Record<MissionMergeStepState, MissionPageKey> = {
  pending: 'merge.state.pending',
  ready: 'merge.state.ready',
  accepted: 'merge.state.accepted',
  merged: 'merge.state.merged',
  conflict: 'merge.state.conflict',
}

/** Locale key of each pass-review failure. */
const REVIEW_FAILURE_KEYS: Record<MissionReviewFailure, MissionPageKey> = {
  'pass-not-found': 'merge.failedPass',
  'invalid': 'merge.failedInvalid',
  'not-found': 'merge.failedMissing',
  'host': 'merge.failed',
}

/** Locale key of each architect-route failure the picker reports. */
const ROUTE_FAILURE_KEYS: Record<MissionRouteFailure, MissionPageKey> = {
  'architect-unavailable': 'route.failedUnavailable',
  'lead-unavailable': 'leadRoute.failedUnavailable',
  'not-found': 'route.failedMissing',
  'model-unavailable': 'route.failedModel',
  'host': 'route.failed',
}

/** Localized captions one role's route row renders. */
interface RouteCopy {
  /** Row label naming the role. */
  readonly label: MissionPageKey
  /** Action that opens the picker. */
  readonly change: MissionPageKey
  /** Heading of the inline picker. */
  readonly form: MissionPageKey
  /** Note shown while the role records no route. */
  readonly none: MissionPageKey
}

/** Captions of each role's route row. */
const ROUTE_COPY: Record<MissionRouteRole, RouteCopy> = {
  architect: {
    label: 'route.label', change: 'route.change', form: 'route.form', none: 'route.none',
  },
  lead: {
    label: 'leadRoute.label', change: 'leadRoute.change', form: 'leadRoute.form', none: 'leadRoute.none',
  },
}

/** Data hooks one role's route row exposes to end-to-end tests. */
interface RouteHooks {
  readonly row: string
  readonly value: string
  readonly change: string
  readonly form: string
  readonly provider: string
  readonly model: string
  readonly effort: string
  readonly save: string
}

/** End-to-end hooks of each role's route row and picker. */
const ROUTE_HOOKS: Record<MissionRouteRole, RouteHooks> = {
  architect: {
    row: 'data-mission-route-row',
    value: 'data-mission-route',
    change: 'data-mission-route-change',
    form: 'data-mission-route-form',
    provider: 'data-mission-route-provider',
    model: 'data-mission-route-model',
    effort: 'data-mission-route-effort',
    save: 'data-mission-route-save',
  },
  lead: {
    row: 'data-mission-lead-route-row',
    value: 'data-mission-lead-route',
    change: 'data-mission-lead-route-change',
    form: 'data-mission-lead-route-form',
    provider: 'data-mission-lead-route-provider',
    model: 'data-mission-lead-route-model',
    effort: 'data-mission-lead-route-effort',
    save: 'data-mission-lead-route-save',
  },
}

/** Draft of the architect-route form: the provider, model, and effort the operator picked. */
interface RouteDraft {
  /** Provider id the picker shows. */
  readonly provider: string
  /** Model id inside that provider. */
  readonly model: string
  /** Effort id the picker shows; empty when the model declares no effort tiers. */
  readonly effort: string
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

/**
 * Provider groups the route picker offers, in catalog order.
 * @param catalog - catalog the Host returned.
 * @returns the groups the Host marks routable.
 */
function routableGroups(catalog: ModelCatalog): ModelProviderGroup[] {
  return catalog.groups.filter(group => catalog.routableProviders.includes(group.id))
}

/**
 * Effort the form starts on: the recorded one, the model default, or its first tier.
 * @param model - model the draft addresses, or `undefined` when the catalog no longer lists it.
 * @param recorded - effort the route recorded, absent before any selection.
 * @returns the effort id, or an empty string when the model declares no effort tiers.
 */
function initialEffort(model: ModelCatalogModel | undefined, recorded: string | undefined): string {
  if (recorded !== undefined) return recorded
  const reasoning = model?.reasoning
  if (reasoning === undefined) return ''
  return reasoning.defaultEffort ?? reasoning.efforts[0]?.id ?? ''
}

/**
 * Draft one route on a model, seeding the effort from the model metadata.
 * @param provider - provider id the model belongs to.
 * @param model - model the operator picked.
 * @returns the draft the form edits.
 */
function draftFor(provider: string, model: ModelCatalogModel): RouteDraft {
  return { provider, model: model.id, effort: initialEffort(model, undefined) }
}

/**
 * Draft the form opens on: the role route when the catalog lists it, otherwise
 * the first routable catalog route.
 * @param route - route the role records, or null when it records none.
 * @param catalog - catalog the picker offers.
 * @returns the draft the form starts from.
 */
function createRouteDraft(route: MissionDetail['architectRoute'], catalog: ModelCatalog): RouteDraft {
  const groups = routableGroups(catalog)
  const provider = route?.provider ?? groups[0]?.id ?? ''
  const models = groups.find(group => group.id === provider)?.models ?? []
  const model = route?.model ?? models[0]?.id ?? ''
  const effort = initialEffort(models.find(item => item.id === model), route?.reasoningEffort)
  return { provider, model, effort }
}

/** Props of one role's route row and its inline picker. */
interface RoleRouteProps {
  /** Role whose route the row shows and changes. */
  readonly role: MissionRouteRole
  /** Mission whose route the picker changes. */
  readonly id: MissionId
  /** Route the Mission recorded for this role, or null when it records none. */
  readonly route: MissionDetail['architectRoute']
  /** Whether the Mission has a Session of this role to change the route on. */
  readonly sessionAvailable: boolean
  /** Model catalog state the picker reads. */
  readonly catalog: MissionCatalogState
  /** Whether a route change is in flight. */
  readonly saving: boolean
  /** Why the latest route change failed, or `null` when it did not. */
  readonly failure: MissionRouteFailure | null
  /** Read the catalog when the picker opens without one. */
  readonly onLoadCatalog: () => Promise<void>
  /** Save one route change. */
  readonly onSave: (request: MissionRouteChangeRequest) => Promise<boolean>
  /** Localized copy. */
  readonly t: MissionPageProps['t']
}

/**
 * Render one role's route of the selected Mission and the inline picker that
 * changes it.
 * @param props - the role, its recorded route, catalog state, save state, and localized copy.
 * @returns the route row with its open picker.
 */
function RoleRoute({
  role, id, route, sessionAvailable, catalog, saving, failure, onLoadCatalog, onSave, t,
}: RoleRouteProps) {
  const [open, setOpen] = useState(false)
  const [edited, setEdited] = useState<RouteDraft | undefined>(undefined)
  const headingId = useId()
  const providerId = useId()
  const modelId = useId()
  const effortId = useId()
  const copy = ROUTE_COPY[role]
  const hooks = ROUTE_HOOKS[role]
  const picker = catalog.status === 'ready'
    ? { draft: edited ?? createRouteDraft(route, catalog.value), catalog: catalog.value }
    : undefined
  const draft = picker?.draft
  const groups = picker === undefined ? [] : routableGroups(picker.catalog)
  const group = draft === undefined ? undefined : groups.find(item => item.id === draft.provider)
  const models = group?.models ?? []
  const model = draft === undefined ? undefined : models.find(item => item.id === draft.model)
  const efforts = model?.reasoning?.efforts ?? []
  const canSave = draft !== undefined && draft.model !== '' && !saving

  const openForm = (): void => {
    setOpen(true)
    setEdited(undefined)
    if (catalog.status !== 'ready') void onLoadCatalog()
  }
  const closeForm = (): void => {
    setOpen(false)
    setEdited(undefined)
  }
  const selectProvider = (provider: string): void => {
    const selected = groups.find(item => item.id === provider)
    /* v8 ignore next -- the provider select only lists catalog groups */
    if (selected === undefined) return
    const first = selected.models[0]
    /* v8 ignore next -- the catalog builder drops provider groups without models */
    if (first === undefined) return
    setEdited(draftFor(provider, first))
  }
  const selectModel = (current: RouteDraft, model: string): void => {
    const selected = models.find(item => item.id === model)
    /* v8 ignore next -- the model select only lists the current provider's models */
    if (selected === undefined) return
    setEdited(draftFor(current.provider, selected))
  }
  const selectEffort = (current: RouteDraft, effort: string): void => {
    setEdited({ provider: current.provider, model: current.model, effort })
  }
  const save = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (draft === undefined || draft.model === '' || saving) return
    const request: MissionRouteChangeRequest = {
      id,
      provider: draft.provider,
      model: draft.model,
      ...(draft.effort === '' ? {} : { reasoningEffort: draft.effort }),
    }
    void onSave(request).then((stored) => {
      if (stored) closeForm()
    })
  }

  return (
    <>
      <div className={css.routeRow} {...{ [hooks.row]: '' }}>
        <span className={css.detailLabel}>{t(copy.label)}</span>
        <div className={css.routeLine}>
          <span
            className={css.routeValue}
            {...{ [hooks.value]: route === null ? 'none' : 'selected' }}
          >
            {route === null && t(copy.none)}
            {route !== null && (
              <>
                {`${route.provider} / ${route.model}`}
                {route.reasoningEffort !== undefined && ` · ${route.reasoningEffort}`}
              </>
            )}
          </span>
          {sessionAvailable && !open && (
            <button
              type="button"
              className={css.textAction}
              {...{ [hooks.change]: '' }}
              aria-label={role === 'lead' ? t(copy.form) : undefined}
              onClick={openForm}
            >
              {t(copy.change)}
            </button>
          )}
        </div>
      </div>
      {open && (
        <form className={css.routeForm} aria-labelledby={headingId} {...{ [hooks.form]: '' }} onSubmit={save} noValidate>
          <h3 id={headingId} className={css.routeHeading}>{t(copy.form)}</h3>
          {picker === undefined
            ? (catalog.status === 'failed'
              ? <p className={css.error} role="alert">{t('route.catalogFailed')}</p>
              : <p className={css.note} role="status">{t('route.loading')}</p>)
            : (
              <>
                <label className={css.field} htmlFor={providerId}>
                  <span className={css.fieldLabel}>{t('route.provider')}</span>
                  <select
                    id={providerId}
                    className={css.input}
                    {...{ [hooks.provider]: '' }}
                    value={picker.draft.provider}
                    onChange={(event) => { selectProvider(event.target.value) }}
                  >
                    {groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className={css.field} htmlFor={modelId}>
                  <span className={css.fieldLabel}>{t('route.model')}</span>
                  <select
                    id={modelId}
                    className={css.input}
                    {...{ [hooks.model]: '' }}
                    value={picker.draft.model}
                    onChange={(event) => { selectModel(picker.draft, event.target.value) }}
                  >
                    {models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                {efforts.length > 0 && (
                  <label className={css.field} htmlFor={effortId}>
                    <span className={css.fieldLabel}>{t('route.effort')}</span>
                    <select
                      id={effortId}
                      className={css.input}
                      {...{ [hooks.effort]: '' }}
                      value={picker.draft.effort}
                      onChange={(event) => { selectEffort(picker.draft, event.target.value) }}
                    >
                      {efforts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                )}
              </>
            )}
          {failure !== null && <p className={css.error} role="alert">{t(ROUTE_FAILURE_KEYS[failure])}</p>}
          <div className={css.actions}>
            <button type="submit" className={css.submit} {...{ [hooks.save]: '' }} disabled={!canSave}>
              {t(saving ? 'route.saving' : 'route.save')}
            </button>
            <button type="button" className={css.cancel} onClick={closeForm}>
              {t('cancel')}
            </button>
          </div>
        </form>
      )}
    </>
  )
}

/** Props of the slicing card. */
interface SlicingCardProps {
  /** Detail the Host returned for the selected Mission. */
  readonly detail: MissionDetail
  /** Ticket whose acceptance is in flight, or `null` when none is. */
  readonly accepting: string | null
  /** Why the latest ticket acceptance failed, or `null` when it did not. */
  readonly failure: MissionTicketFailure | null
  /** Accept one ticket of the selected Mission. */
  readonly onAccept: (request: MissionTicketAcceptRequest) => void
  /** Localized copy. */
  readonly t: MissionPageProps['t']
}

/**
 * Render the sliced tickets of the selected Mission grouped by application.
 * @param props - the Mission detail, acceptance state, and localized copy.
 * @returns the slicing card.
 */
function SlicingCard({ detail, accepting, failure, onAccept, t }: SlicingCardProps) {
  const groups = detail.applications
    .map(application => ({
      application: application.name,
      tickets: detail.tickets.filter(ticket => ticket.application === application.name),
    }))
    .filter(group => group.tickets.length > 0)
  return (
    <section className={css.slicing} aria-label={t('slicing.title')} data-mission-slicing="">
      <h2 className={css.formHeading}>{t('slicing.title')}</h2>
      {failure !== null && <p className={css.error} role="alert">{t(TICKET_FAILURE_KEYS[failure])}</p>}
      {detail.tickets.length === 0 && <p className={css.note}>{t('slicing.empty')}</p>}
      {groups.map(group => (
        <div key={group.application} className={css.slicingGroup}>
          <h3 className={css.applicationName}>{group.application}</h3>
          <ul className={css.ticketList} aria-label={group.application}>
            {group.tickets.map(ticket => (
              <li key={ticket.id} className={css.ticket} data-mission-ticket={ticket.id}>
                <h4 className={css.ticketTitle}>{ticket.title}</h4>
                <div className={css.ticketFields}>
                  <span className={css.ticketLabel}>{t('slicing.id')}</span>
                  <p className={css.ticketValue}>{ticket.id}</p>
                  <span className={css.ticketLabel}>{t('slicing.demo')}</span>
                  <p className={css.ticketValue}>{ticket.demoPath}</p>
                  <span className={css.ticketLabel}>{t('slicing.blockers')}</span>
                  {ticket.blockers.length === 0
                    ? <p className={css.ticketValue}>{t('slicing.blockers.none')}</p>
                    : (
                      <ul className={css.ticketBlockers}>
                        {ticket.blockers.map(blocker => (
                          <li key={blocker} className={css.entryPoint}>{blocker}</li>
                        ))}
                      </ul>
                    )}
                  <span className={css.ticketLabel}>{t('slicing.status')}</span>
                  <p className={css.ticketValue}>{t(TICKET_STATUS_KEYS[ticket.status])}</p>
                </div>
                {ticket.accepted
                  ? <span className={css.accepted} data-mission-ticket-accepted="">{t('slicing.accepted')}</span>
                  : (
                    <button
                      type="button"
                      className={css.textAction}
                      data-mission-ticket-accept=""
                      aria-label={`${t('slicing.accept')}: ${ticket.title}`}
                      disabled={accepting !== null}
                      onClick={() => { onAccept({ id: detail.id, ticket: ticket.id }) }}
                    >
                      {t('slicing.accept')}
                    </button>
                  )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/** Props of the execution card. */
interface ExecutionCardProps {
  /** Detail the Host returned for the selected Mission. */
  readonly detail: MissionDetail
  /** Last-line state of the selected Mission's executors. */
  readonly lines: MissionExecutorState
  /** Live Session status table. */
  readonly statuses: SessionStatusSnapshot
  /** Open one executor Session in the ordinary conversation view. */
  readonly onOpen: (session: SessionId) => void
  /** Localized copy. */
  readonly t: MissionPageProps['t']
}

/**
 * Resolve the state one executor card shows: the recorded stall and recorded
 * pass outlive a Host restart, so they win over the live reading.
 * @param executor - recorded executor row.
 * @param running - live running state, absent until a status fact arrived.
 * @returns the state the card renders.
 */
function executorView(executor: MissionExecutor, running: boolean | undefined): MissionExecutorView {
  if (executor.status === 'stalled') return 'stalled'
  if (executor.status === 'ready') return 'ready'
  return running === true ? 'running' : 'idle'
}

/**
 * Render the executor Sessions of the selected Mission with their branch,
 * state, last assistant line, and the action that opens one.
 * @param props - the Mission detail, line state, live statuses, and localized copy.
 * @returns the execution card.
 */
function ExecutionCard({ detail, lines, statuses, onOpen, t }: ExecutionCardProps) {
  const ready = lines.status === 'ready' && lines.mission === detail.id ? lines.lines : []
  return (
    <section className={css.slicing} aria-label={t('execution.title')} data-mission-execution="">
      <h2 className={css.formHeading}>{t('execution.title')}</h2>
      {lines.status === 'failed' && lines.mission === detail.id && (
        <p className={css.error} role="alert">{t('execution.linesFailed')}</p>
      )}
      <ul className={css.ticketList} aria-label={t('execution.title')}>
        {detail.executors.map((executor) => {
          const line = ready.find(entry => entry.session === executor.session)?.line
          const view = executorView(executor, statuses.get(executor.session)?.running)
          return (
            <li key={executor.session} className={css.ticket} data-mission-executor={executor.application}>
              <h3 className={css.applicationName}>{executor.application}</h3>
              <div className={css.ticketFields}>
                <span className={css.ticketLabel}>{t('execution.branch')}</span>
                <p className={css.ticketValue} data-mission-executor-branch="">{executor.branch}</p>
                <span className={css.ticketLabel}>{t('execution.status')}</span>
                <p className={css.ticketValue} data-mission-executor-status={view}>{t(EXECUTOR_STATUS_KEYS[view])}</p>
                <span className={css.ticketLabel}>{t('execution.line')}</span>
                <p className={css.ticketValue} data-mission-executor-line={line === undefined ? 'none' : 'text'}>
                  {line ?? t('execution.noLine')}
                </p>
              </div>
              <button
                type="button"
                className={css.textAction}
                data-mission-executor-open=""
                onClick={() => { onOpen(executor.session) }}
              >
                {t('execution.open')}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Props of the merge card. */
interface MergeCardProps {
  /** Detail the Host returned for the selected Mission. */
  readonly detail: MissionDetail
  /** Application whose pass review is in flight, or `null` when none is. */
  readonly reviewing: string | null
  /** Why the latest pass review failed, or `null` when it did not. */
  readonly failure: MissionReviewFailure | null
  /** Record one pass review. */
  readonly onReview: (request: MissionPassReviewRequest) => void
  /** Localized copy. */
  readonly t: MissionPageProps['t']
}

/**
 * Render the operator's pass review of the execution: each executor's tests and
 * diff with the actions that accept or return it, and the edge-ordered merge
 * steps with their state.
 * @param props - the Mission detail, review state, and localized copy.
 * @returns the merge card.
 */
function MergeCard({ detail, reviewing, failure, onReview, t }: MergeCardProps) {
  const [remarks, setRemarks] = useState<Record<string, string>>({})
  const remarkId = useId()
  const reviewOf = (application: string) => detail.reviews.find(review => review.application === application)
  /**
   * Read the remark the operator typed for one pass.
   * @param application - application whose remark field is read.
   * @returns the trimmed remark, empty when the operator typed none.
   */
  const remarkOf = (application: string): string => (remarks[application] ?? '').trim()
  return (
    <section className={css.slicing} aria-label={t('merge.title')} data-mission-merge="">
      <h2 className={css.formHeading}>{t('merge.title')}</h2>
      {failure !== null && <p className={css.error} role="alert">{t(REVIEW_FAILURE_KEYS[failure])}</p>}
      {detail.marks.reason !== undefined && (
        <div className={css.detailField} data-mission-merge-return="">
          <span className={css.detailLabel}>{t('merge.returnMark')}</span>
          <p className={css.detailText}>{detail.marks.reason}</p>
        </div>
      )}
      <div className={css.slicingGroup}>
        <h3 className={css.applicationName}>{t('merge.step')}</h3>
        <ol className={css.ticketList} aria-label={t('merge.title')}>
          {detail.mergeSteps.map(step => (
            <li key={step.step} className={css.ticket} data-mission-merge-step={step.state}>
              <h4 className={css.ticketTitle}>{step.step}</h4>
              <div className={css.ticketFields}>
                <span className={css.ticketLabel}>{t('merge.branch')}</span>
                <p className={css.ticketValue} data-mission-merge-branch="">{step.branch}</p>
                <span className={css.ticketLabel}>{t('merge.state')}</span>
                <p className={css.ticketValue} data-mission-merge-state={step.state}>
                  {t(MERGE_STATE_KEYS[step.state])}
                </p>
              </div>
              {step.reason !== undefined && <p className={css.error}>{step.reason}</p>}
            </li>
          ))}
        </ol>
      </div>
      {detail.passes.map((pass: MissionPass) => {
        const review = reviewOf(pass.application)
        const accepted = review?.decision === 'accepted'
        const remark = remarkOf(pass.application)
        return (
          <article key={pass.application} className={css.slicingGroup} data-mission-pass={pass.application}>
            <h3 className={css.applicationName}>{pass.application}</h3>
            <div className={css.ticketFields}>
              <span className={css.ticketLabel}>{t('merge.tickets')}</span>
              <p className={css.ticketValue} data-mission-pass-tickets="">{pass.tickets.join(', ')}</p>
              <span className={css.ticketLabel}>{t('merge.tests')}</span>
              <ul className={css.entryPoints} aria-label={t('merge.tests')}>
                {pass.tests.map(test => <li key={test} className={css.entryPoint} data-mission-pass-test="">{test}</li>)}
              </ul>
              <span className={css.ticketLabel}>{t('merge.diff')}</span>
              <pre className={css.diff} data-mission-pass-diff="">{pass.diff}</pre>
            </div>
            {accepted
              ? <span className={css.accepted} data-mission-pass-accepted="">{t('merge.accepted')}</span>
              : review?.decision === 'returned' && (
                <div className={css.detailField} data-mission-pass-returned="">
                  <span className={css.detailLabel}>{t('merge.returned')}</span>
                  <p className={css.detailText}>{review.remark}</p>
                </div>
              )}
            {!accepted && (
              <>
                <label className={css.field} htmlFor={`${remarkId}-${pass.application}`}>
                  <span className={css.fieldLabel}>{t('merge.remark')}</span>
                  <input
                    id={`${remarkId}-${pass.application}`}
                    className={css.input}
                    data-mission-pass-remark=""
                    value={remarks[pass.application] ?? ''}
                    onChange={(event) => {
                      const value = event.target.value
                      setRemarks(current => ({ ...current, [pass.application]: value }))
                    }}
                  />
                </label>
                <div className={css.actions}>
                  <button
                    type="button"
                    className={css.submit}
                    data-mission-pass-accept=""
                    disabled={reviewing !== null}
                    onClick={() => {
                      onReview({ id: detail.id, application: pass.application, decision: 'accepted' })
                    }}
                  >
                    {t('merge.accept')}
                  </button>
                  <button
                    type="button"
                    className={css.cancel}
                    data-mission-pass-return=""
                    disabled={reviewing !== null || remark === ''}
                    onClick={() => {
                      onReview({
                        id: detail.id, application: pass.application, decision: 'returned', remark,
                      })
                    }}
                  >
                    {t('merge.return')}
                  </button>
                </div>
              </>
            )}
          </article>
        )
      })}
    </section>
  )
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
  /** Sections the page composes between the verdict and the gate. */
  readonly children?: ReactNode
}

/**
 * Render one Mission's task, phase, and verdict, plus the single plan gate while
 * the Mission is still in design.
 * @param props - the Mission detail, gate state, and localized copy.
 * @returns the design card body.
 */
function DesignCard({ detail, confirming, gateFailed, onConfirm, t, children }: DesignCardProps) {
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
      {children}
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
 * closes the form and shows the returned row without a reload, a confirmed
 * design gate updates the row and the card in place, and a saved role route
 * republishes the returned detail the same way.
 * @param props - localized copy, the mission snapshot hook, and the list, detail, gate, and route callbacks.
 * @returns the Missions page body.
 */
export function MissionPage({
  t,
  useMissions,
  onCreate,
  onRetry,
  onClearFailure,
  onSelect,
  onConfirmDesign,
  onLoadCatalog,
  onSetArchitectRoute,
  onSetLeadRoute,
  onAcceptTicket,
  onReviewPass,
  onOpenSession,
  useSessionStatus,
}: MissionPageProps) {
  const snapshot = useMissions(value => value)
  const statuses = useSessionStatus(value => value)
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
              >
                <RoleRoute
                  key={`architect:${detail.value.id}`}
                  role="architect"
                  id={detail.value.id}
                  route={detail.value.architectRoute}
                  sessionAvailable={detail.value.architectSession !== undefined}
                  catalog={snapshot.catalog}
                  saving={snapshot.routes.architect.saving}
                  failure={snapshot.routes.architect.failure}
                  onLoadCatalog={onLoadCatalog}
                  onSave={onSetArchitectRoute}
                  t={t}
                />
                <RoleRoute
                  key={`lead:${detail.value.id}`}
                  role="lead"
                  id={detail.value.id}
                  route={detail.value.leadRoute}
                  sessionAvailable={detail.value.leadSession !== undefined}
                  catalog={snapshot.catalog}
                  saving={snapshot.routes.lead.saving}
                  failure={snapshot.routes.lead.failure}
                  onLoadCatalog={onLoadCatalog}
                  onSave={onSetLeadRoute}
                  t={t}
                />
              </DesignCard>
            )}
          </section>
        )}
        {detail.status === 'ready' && detail.value.executors.length > 0 && (
          <ExecutionCard
            key={`execution:${detail.value.id}`}
            detail={detail.value}
            lines={snapshot.executors}
            statuses={statuses}
            onOpen={onOpenSession}
            t={t}
          />
        )}
        {detail.status === 'ready' && detail.value.mergeSteps.length > 0 && (
          <MergeCard
            key={`merge:${detail.value.id}`}
            detail={detail.value}
            reviewing={snapshot.reviewing}
            failure={snapshot.reviewFailure}
            onReview={(request) => { void onReviewPass(request) }}
            t={t}
          />
        )}
        {detail.status === 'ready' && (detail.value.tickets.length > 0 || detail.value.phase === 'slicing') && (
          <SlicingCard
            key={`slicing:${detail.value.id}`}
            detail={detail.value}
            accepting={snapshot.acceptingTicket}
            failure={snapshot.acceptFailure}
            onAccept={(request) => { void onAcceptTicket(request) }}
            t={t}
          />
        )}
      </div>
    </section>
  )
}
