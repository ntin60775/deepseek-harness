/** Missions page body: the mission list, the selected design, execution, and merge cards, and the create form. */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { ModelCatalog, ModelCatalogModel, ModelProviderGroup } from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionStatusSnapshot, UseSessionStatus } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  MissionCreateRequest, MissionDetail, MissionExecutor, MissionId, MissionMergeStepState, MissionPass,
  MissionPassReviewRequest, MissionPhase, MissionRouteChangeRequest, MissionSummary, MissionTicketAcceptRequest,
  MissionTicketStatus,
} from '@deepseek-ai/dsh-mission/types'
import type {
  MissionCatalogState, MissionCreateOutcome, MissionExecutorState, MissionReviewFailure, MissionRouteFailure,
  MissionRouteRole, MissionSnapshot, MissionTicketFailure,
} from './mission-source.ts'
import type { MissionPageKey } from './locales.ts'
import {
  CONTEXT_ORDER, LEAD_TAB, MissionViewStore, PHASE_ORDER, type MissionContextTab, type MissionView,
} from './mission-view.ts'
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
  /**
   * Delete one Mission with its executor Sessions and checkouts.
   * @param id - stored identity of the Mission to delete.
   * @returns Whether the Host deleted the Mission.
   */
  readonly onDelete: (id: MissionId) => Promise<boolean>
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

/** Locale key of each context tab. */
const CONTEXT_KEYS: Record<MissionContextTab, MissionPageKey> = {
  lead: 'leadRoute.label',
  executors: 'execution.title',
  architect: 'route.label',
}

/**
 * Position of one phase in the workflow order.
 * @param phase - workflow phase.
 * @returns its index in {@link PHASE_ORDER}.
 */
function phaseRank(phase: MissionPhase): number {
  return PHASE_ORDER.indexOf(phase)
}

/**
 * Render the mission tab strip: the list tab and one tab per open Mission.
 * @param props - open tabs, the active tab, the rows naming them, and the tab callbacks.
 * @returns the tab strip.
 */
function MissionTabs({ tabs, active, missions, ready, onHome, onActivate, onClose, t }: {
  readonly tabs: readonly MissionId[]
  readonly active: MissionId | undefined
  readonly missions: readonly MissionSummary[]
  readonly ready: boolean
  readonly onHome: () => void
  readonly onActivate: (id: MissionId) => void
  readonly onClose: (id: MissionId) => void
  readonly t: MissionPageProps['t']
}) {
  return (
    <nav className={css.tabs} aria-label={t('tabs.label')} data-mission-tabs="">
      <button
        type="button"
        className={active === undefined ? `${css.tab} ${css.tabActive}` : css.tab}
        aria-current={active === undefined ? 'page' : undefined}
        onClick={onHome}
      >
        {t('tabs.home')}
      </button>
      {tabs.map((id) => {
        const title = !ready ? '…' : missions.find(row => row.id === id)?.title ?? t('tabs.missing')
        return (
          <span key={id} className={css.tabGroup} data-mission-tab={id}>
            <button
              type="button"
              className={active === id ? `${css.tab} ${css.tabActive}` : css.tab}
              aria-current={active === id ? 'page' : undefined}
              onClick={() => { onActivate(id) }}
            >
              {title}
            </button>
            <button
              type="button"
              className={css.tabClose}
              aria-label={`${t('tabs.close')}: ${title}`}
              data-mission-tab-close=""
              onClick={() => { onClose(id) }}
            >
              ×
            </button>
          </span>
        )
      })}
    </nav>
  )
}

/**
 * Render the phase tabs that place the view inside one Mission.
 * @param props - the phase the view shows and the callback that moves it.
 * @returns the phase tab strip.
 */
function PhaseTabs({ phase, onPhase, t }: {
  readonly phase: MissionPhase | undefined
  readonly onPhase: (phase: MissionPhase) => void
  readonly t: MissionPageProps['t']
}) {
  return (
    <div className={css.phases} role="group" aria-label={t('phases.label')} data-mission-phases="">
      {PHASE_ORDER.map(candidate => (
        <button
          key={candidate}
          type="button"
          className={candidate === phase ? `${css.phaseTab} ${css.phaseTabActive}` : css.phaseTab}
          aria-pressed={candidate === phase}
          data-mission-phase={candidate}
          onClick={() => { onPhase(candidate) }}
        >
          {t(PHASE_KEYS[candidate])}
        </button>
      ))}
    </div>
  )
}

/**
 * Render the right context of one Mission: the lead, its executors, and the
 * architect, each with the action that opens its Session.
 * @param props - the Mission detail, the active context tab, and the callbacks.
 * @returns the context panel.
 */
function ContextPanel({ detail, context, statuses, onContext, onOpen, t }: {
  readonly detail: MissionDetail
  readonly context: MissionContextTab
  readonly statuses: SessionStatusSnapshot
  readonly onContext: (tab: MissionContextTab) => void
  readonly onOpen: (session: SessionId) => void
  readonly t: MissionPageProps['t']
}) {
  return (
    <aside className={css.context} aria-label={t('context.label')} data-mission-context-panel="">
      <div className={css.contextTabs} role="group" aria-label={t('context.label')}>
        {CONTEXT_ORDER.map(tab => (
          <button
            key={tab}
            type="button"
            className={tab === context ? `${css.contextTab} ${css.contextTabActive}` : css.contextTab}
            aria-pressed={tab === context}
            data-mission-context={tab}
            onClick={() => { onContext(tab) }}
          >
            {t(CONTEXT_KEYS[tab])}
          </button>
        ))}
      </div>
      <div className={css.contextBody}>
        {context === 'lead' && (detail.leadSession === undefined
          ? <p className={css.note}>{t('context.leadEmpty')}</p>
          : (
            <div className={css.contextCard} data-mission-context-session={detail.leadSession}>
              <button type="button" className={css.textAction} onClick={() => { onOpen(detail.leadSession as SessionId) }}>
                {t('execution.open')}
              </button>
            </div>
          ))}
        {context === 'executors' && (detail.executors.length === 0
          ? <p className={css.note}>{t('context.executorsEmpty')}</p>
          : (
            <ul className={css.ticketList} aria-label={t('execution.title')}>
              {detail.executors.map((executor) => {
                const view = executorView(executor, statuses.get(executor.session)?.running)
                return (
                  <li key={executor.session} className={css.contextCard} data-mission-context-executor={executor.application}>
                    <span className={css.applicationName}>{executor.application}</span>
                    <span className={css.ticketLabel}>{t(EXECUTOR_STATUS_KEYS[view])}</span>
                    <button type="button" className={css.textAction} onClick={() => { onOpen(executor.session) }}>
                      {t('execution.open')}
                    </button>
                  </li>
                )
              })}
            </ul>
          ))}
        {context === 'architect' && (detail.architectSession === undefined
          ? <p className={css.note}>{t('context.architectEmpty')}</p>
          : (
            <div className={css.contextCard} data-mission-context-session={detail.architectSession}>
              <button type="button" className={css.textAction} onClick={() => { onOpen(detail.architectSession as SessionId) }}>
                {t('execution.open')}
              </button>
            </div>
          ))}
      </div>
    </aside>
  )
}

/**
 * Render the Missions page: the tab strip, the mission list or the active
 * Mission's phase and context tabs with its cards, and the create form. The
 * first subscriber reads the list; the tab stop and the place inside each
 * Mission are restored from browser storage, a successful creation closes the
 * form, and a confirmed design gate updates the row and the card in place.
 * @param props - localized copy, the mission snapshot hook, and the page callbacks.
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
  onDelete,
  useSessionStatus,
}: MissionPageProps) {
  const snapshot = useMissions(value => value)
  const statuses = useSessionStatus(value => value)
  const detail = snapshot.detail
  const [store] = useState(() => new MissionViewStore())
  const [restored] = useState(() => ({ tabs: store.readTabs(), active: store.readActive() }))
  const [tabs, setTabs] = useState<MissionId[]>(restored.tabs)
  const [active, setActive] = useState<MissionId | undefined>(restored.active)
  const [view, setView] = useState<MissionView | undefined>(
    restored.active === undefined ? undefined : store.readView(restored.active),
  )
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [task, setTask] = useState('')
  const headingId = useId()
  const formHeadingId = useId()
  const titleId = useId()
  const taskId = useId()
  const canSubmit = title.trim() !== '' && task.trim() !== '' && !snapshot.submitting
  const card = active !== undefined && detail.status === 'ready' && detail.selected === active
    ? detail.value
    : undefined
  const cardFailed = active !== undefined && detail.status === 'failed' && detail.selected === active
  const cardLoading = active !== undefined && card === undefined && !cardFailed
  const restoredSelection = useRef(false)
  // An async completion (a delete round trip) must act on the tabs the operator
  // has now, not on the ones the click that started it saw.
  const latestTabs = useRef(tabs)
  const latestActive = useRef(active)
  useEffect(() => {
    latestTabs.current = tabs
    latestActive.current = active
  }, [tabs, active])

  // The stored tab strip survives a reload, but a Mission deleted elsewhere is
  // pruned once the list proves it gone, together with its stored view.
  useEffect(() => {
    if (snapshot.status !== 'ready') return
    const known = new Set(snapshot.missions.map(row => row.id))
    const kept = tabs.filter(id => known.has(id))
    if (kept.length !== tabs.length) {
      latestTabs.current = kept
      setTabs(kept)
      store.writeTabs(kept)
      for (const id of tabs) if (!known.has(id)) store.forget(id)
    }
    if (active !== undefined && !known.has(active)) {
      latestActive.current = undefined
      setActive(undefined)
      setView(undefined)
      setDeleteOpen(false)
      store.writeActive(undefined)
    }
  }, [snapshot.status, snapshot.missions, tabs, active, store])

  // The first successful list read restores the stored mission tab: its card
  // is read only once the list proves the Mission still exists.
  useEffect(() => {
    if (restoredSelection.current || snapshot.status !== 'ready') return
    restoredSelection.current = true
    if (active !== undefined && snapshot.missions.some(row => row.id === active)) void onSelect(active)
  }, [snapshot.status, snapshot.missions, active, onSelect])

  const activate = (id: MissionId | undefined): void => {
    latestActive.current = id
    setActive(id)
    setDeleteOpen(false)
    store.writeActive(id)
    setView(id === undefined ? undefined : store.readView(id))
    if (id !== undefined) void onSelect(id)
  }
  const openMission = (id: MissionId): void => {
    if (!latestTabs.current.includes(id)) {
      const next = [...latestTabs.current, id]
      latestTabs.current = next
      setTabs(next)
      store.writeTabs(next)
    }
    activate(id)
  }
  const closeTab = (id: MissionId): void => {
    const open = latestTabs.current
    const next = open.filter(tab => tab !== id)
    latestTabs.current = next
    setTabs(next)
    store.writeTabs(next)
    if (latestActive.current !== id) return
    const index = open.indexOf(id)
    const fallback = open[index - 1] ?? open[index + 1]
    if (fallback === undefined) {
      activate(undefined)
      return
    }
    activate(fallback)
  }
  const movePhase = (id: MissionId, phase: MissionPhase): void => {
    const next: MissionView = { phase, context: view?.context ?? LEAD_TAB }
    setView(next)
    store.writeView(id, next)
  }
  const moveContext = (id: MissionId, phase: MissionPhase, context: MissionContextTab): void => {
    const next: MissionView = { phase, context }
    setView(next)
    store.writeView(id, next)
  }
  const removeMission = (id: MissionId): void => {
    void onDelete(id).then((ok) => {
      if (!ok) return
      store.forget(id)
      setDeleteOpen(false)
      closeTab(id)
    })
  }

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

  const viewPhase = view?.phase ?? card?.phase
  const shows = (phase: MissionPhase): boolean =>
    viewPhase !== undefined && phaseRank(viewPhase) >= phaseRank(phase)

  return (
    <section className={css.page} aria-labelledby={headingId} data-missions-page="">
      <MissionTabs
        tabs={tabs}
        active={active}
        missions={snapshot.missions}
        ready={snapshot.status === 'ready'}
        onHome={() => { activate(undefined) }}
        onActivate={openMission}
        onClose={closeTab}
        t={t}
      />
      <div className={css.content}>
        <header className={css.heading}>
          <h1 id={headingId} className={css.title}>{t('title')}</h1>
          {active === undefined && <p className={css.subtitle}>{t('subtitle')}</p>}
        </header>
        {snapshot.failure === 'load' && (
          <div className={css.notice} role="alert">
            <p className={css.noticeText}>{t('loadFailed')}</p>
            <button type="button" className={css.retry} onClick={() => { void onRetry() }}>
              {t('retry')}
            </button>
          </div>
        )}
        {active === undefined && (
          <>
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
            {snapshot.status === 'ready' && snapshot.missions.length === 0 && (
              <p className={css.empty} role="status">{t('empty')}</p>
            )}
            {snapshot.missions.length > 0 && (
              <ul className={css.list} aria-label={t('list.label')}>
                {snapshot.missions.map(mission => (
                  <li key={mission.id} className={css.card} data-mission-id={mission.id}>
                    <button
                      type="button"
                      className={css.cardSelect}
                      onClick={() => { openMission(mission.id) }}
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
                ))}
              </ul>
            )}
          </>
        )}
        {active !== undefined && (
          <>
            <div className={css.missionHead}>
              <PhaseTabs phase={viewPhase} onPhase={(phase) => { movePhase(active, phase) }} t={t} />
              {!deleteOpen && (
                <button
                  type="button"
                  className={css.cancel}
                  data-mission-delete=""
                  disabled={snapshot.deleting === active}
                  onClick={() => { setDeleteOpen(true) }}
                >
                  {t('delete.action')}
                </button>
              )}
            </div>
            {deleteOpen && (
              <div className={css.danger} role="alert" data-mission-delete-confirm="">
                <p className={css.noticeText}>{t('delete.ask')}</p>
                {snapshot.deleteFailure !== null && (
                  <p className={css.error}>{t(snapshot.deleteFailure === 'not-found' ? 'delete.failedMissing' : 'delete.failed')}</p>
                )}
                <div className={css.actions}>
                  <button
                    type="button"
                    className={css.submit}
                    data-mission-delete-yes=""
                    disabled={snapshot.deleting === active}
                    onClick={() => { removeMission(active) }}
                  >
                    {t(snapshot.deleting === active ? 'delete.deleting' : 'delete.confirm')}
                  </button>
                  <button
                    type="button"
                    className={css.cancel}
                    disabled={snapshot.deleting === active}
                    onClick={() => { setDeleteOpen(false) }}
                  >
                    {t('cancel')}
                  </button>
                </div>
              </div>
            )}
            {cardLoading && (
              <p className={css.note} role="status">{t('detail.loading')}</p>
            )}
            {cardFailed && (
              <p className={css.error} role="alert">{t('detail.failed')}</p>
            )}
            {card !== undefined && (
              <div className={css.missionBody}>
                <div className={css.cards}>
                  {shows('design') && (
                    <section className={css.detail} aria-label={t('detail.label')} data-mission-detail={card.id}>
                      <DesignCard
                        detail={card}
                        confirming={snapshot.confirming}
                        gateFailed={snapshot.gateFailed}
                        onConfirm={(id) => { void onConfirmDesign(id) }}
                        t={t}
                      >
                        <RoleRoute
                          key={`architect:${card.id}`}
                          role="architect"
                          id={card.id}
                          route={card.architectRoute}
                          sessionAvailable={card.architectSession !== undefined}
                          catalog={snapshot.catalog}
                          saving={snapshot.routes.architect.saving}
                          failure={snapshot.routes.architect.failure}
                          onLoadCatalog={onLoadCatalog}
                          onSave={onSetArchitectRoute}
                          t={t}
                        />
                        <RoleRoute
                          key={`lead:${card.id}`}
                          role="lead"
                          id={card.id}
                          route={card.leadRoute}
                          sessionAvailable={card.leadSession !== undefined}
                          catalog={snapshot.catalog}
                          saving={snapshot.routes.lead.saving}
                          failure={snapshot.routes.lead.failure}
                          onLoadCatalog={onLoadCatalog}
                          onSave={onSetLeadRoute}
                          t={t}
                        />
                      </DesignCard>
                    </section>
                  )}
                  {shows('slicing') && (card.tickets.length > 0 || card.phase === 'slicing') && (
                    <SlicingCard
                      key={`slicing:${card.id}`}
                      detail={card}
                      accepting={snapshot.acceptingTicket}
                      failure={snapshot.acceptFailure}
                      onAccept={(request) => { void onAcceptTicket(request) }}
                      t={t}
                    />
                  )}
                  {shows('execution') && card.executors.length > 0 && (
                    <ExecutionCard
                      key={`execution:${card.id}`}
                      detail={card}
                      lines={snapshot.executors}
                      statuses={statuses}
                      onOpen={onOpenSession}
                      t={t}
                    />
                  )}
                  {/* Passes are reviewed while the Mission executes, so the merge card starts with that view. */}
                  {shows('execution') && card.mergeSteps.length > 0 && (
                    <MergeCard
                      key={`merge:${card.id}`}
                      detail={card}
                      reviewing={snapshot.reviewing}
                      failure={snapshot.reviewFailure}
                      onReview={(request) => { void onReviewPass(request) }}
                      t={t}
                    />
                  )}
                </div>
                <ContextPanel
                  detail={card}
                  context={view?.context ?? 'lead'}
                  statuses={statuses}
                  onContext={(context) => { moveContext(active, view?.phase ?? card.phase, context) }}
                  onOpen={onOpenSession}
                  t={t}
                />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
