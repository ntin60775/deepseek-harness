/**
 * Slice validation: every ticket names a registered application, a demo path,
 * and blockers that exist in the same slice without cycles.
 * @module @deepseek-ai/dsh-mission/src/slice
 */

import { HarnessError } from '@deepseek-ai/dsh-error'
import type { MissionRecord } from './spec.ts'
import type { MissionApplication } from './types.ts'

/** The caller is not the lead Session of any Mission. */
export const SLICE_FOREIGN_SESSION = 'MISSION_SLICE_FOREIGN_SESSION'

/** The design gate has not run, so there is no approved design to slice. */
export const SLICE_WRONG_PHASE = 'MISSION_SLICE_WRONG_PHASE'

/** The Mission already has a recorded slice. */
export const SLICE_CLOSED = 'MISSION_SLICE_CLOSED'

/** The slice breaks the ticket, application, demo-path, or edge rules. */
export const SLICE_INVALID = 'MISSION_SLICE_INVALID'

/** Codes {@link MissionSliceError} carries. */
export type MissionSliceErrorCode =
  | typeof SLICE_FOREIGN_SESSION
  | typeof SLICE_WRONG_PHASE
  | typeof SLICE_CLOSED
  | typeof SLICE_INVALID

/** Rejection of a slice that does not satisfy the ticket-index rules. */
export class MissionSliceError extends HarnessError {
  /**
   * @param message - complete description naming the rejected entry.
   * @param code - stable refusal code the tool result carries.
   */
  constructor(message: string, code: MissionSliceErrorCode = SLICE_INVALID) {
    super(message, code)
    this.name = 'MissionSliceError'
  }
}

/** One ticket as the lead submits it. */
export interface SliceTicketInput {
  /** Ticket file stem inside the unit. */
  readonly id: string
  /** Operator-facing title. */
  readonly title: string
  /** Registered application the ticket belongs to. */
  readonly application: string
  /** Demo path the ticket must make walkable. */
  readonly demoPath: string
  /** Ticket ids this ticket waits for. */
  readonly blockers?: readonly string[]
}

/**
 * Validate a submitted slice against the Mission registry and return index rows.
 * @param applications - registry the Mission was opened against.
 * @param tickets - tickets the lead submitted.
 * @returns ticket index rows with pending status and no acceptance.
 * @throws MissionSliceError naming the rule the slice broke.
 */
export function validateSlice(
  applications: readonly MissionApplication[],
  tickets: readonly SliceTicketInput[],
): MissionRecord['tickets'] {
  if (tickets.length === 0) {
    throw new MissionSliceError('the slice must hold at least one ticket', SLICE_INVALID)
  }
  const known = new Set(applications.map(application => application.name))
  const ids = new Set<string>()
  for (const ticket of tickets) {
    const id = ticket.id.trim()
    const title = ticket.title.trim()
    const application = ticket.application.trim()
    const demoPath = ticket.demoPath.trim()
    if (id === '' || title === '' || demoPath === '') {
      throw new MissionSliceError('every ticket needs a non-empty id, title, and demo path', SLICE_INVALID)
    }
    if (ids.has(id)) {
      throw new MissionSliceError(`ticket "${id}" appears twice in the slice`, SLICE_INVALID)
    }
    if (!known.has(application)) {
      throw new MissionSliceError(
        `ticket "${id}" names application "${application}", which is not in the Mission registry`,
        SLICE_INVALID,
      )
    }
    ids.add(id)
  }
  const byId = new Map(tickets.map(ticket => [ticket.id.trim(), ticket]))
  for (const ticket of tickets) {
    const id = ticket.id.trim()
    const application = ticket.application.trim()
    for (const blocker of ticket.blockers ?? []) {
      const blocking = byId.get(blocker.trim())
      if (blocking === undefined) {
        throw new MissionSliceError(`ticket "${id}" waits for unknown ticket "${blocker}"`, SLICE_INVALID)
      }
      if (blocker.trim() === id) {
        throw new MissionSliceError(`ticket "${id}" waits for itself`, SLICE_INVALID)
      }
      // Tickets inside one application run sequentially in slice order; an edge
      // there would contradict that order, so edges only cross applications.
      if (blocking.application.trim() === application) {
        throw new MissionSliceError(
          `ticket "${id}" waits for ticket "${blocker.trim()}" in the same application; tickets inside one application run sequentially`,
          SLICE_INVALID,
        )
      }
    }
  }
  assertAcyclic(tickets)
  return tickets.map(ticket => ({
    id: ticket.id.trim(),
    title: ticket.title.trim(),
    application: ticket.application.trim(),
    demoPath: ticket.demoPath.trim(),
    accepted: false,
    status: 'pending' as const,
    blockers: [...new Set((ticket.blockers ?? []).map(blocker => blocker.trim()))],
  }))
}

/**
 * Reject a blocker cycle among submitted tickets.
 * @param tickets - tickets after the id, application, and blocker checks.
 * @throws MissionSliceError naming a ticket on a cycle.
 */
function assertAcyclic(tickets: readonly SliceTicketInput[]): void {
  const entries = tickets.map(ticket => ({
    id: ticket.id.trim(),
    blockers: [...new Set((ticket.blockers ?? []).map(blocker => blocker.trim()))],
  }))
  const visited = new Map<string, 'visiting' | 'done'>()
  const visit = (entry: { readonly id: string; readonly blockers: readonly string[] }): void => {
    const state = visited.get(entry.id)
    if (state === 'done') return
    if (state === 'visiting') {
      throw new MissionSliceError(`ticket "${entry.id}" is part of a blocker cycle`, SLICE_INVALID)
    }
    visited.set(entry.id, 'visiting')
    // Every blocker names a submitted ticket, so filtering the entries reaches it
    // without a lookup that could miss.
    for (const next of entries.filter(candidate => entry.blockers.includes(candidate.id))) visit(next)
    visited.set(entry.id, 'done')
  }
  for (const entry of entries) visit(entry)
}
