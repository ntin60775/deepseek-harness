/** Behavior of the Mission host service: durable design records, one-pass listing, and lifecycle. */
import { isAbsolute } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { missionDomain, missionRecordSchema, type MissionRecord } from '../src/spec.ts'
import type { MissionId } from '../src/types.ts'
import { missionHarness, type MissionHarness } from './harness.ts'

/** Domain handle opened by a harness, narrowed away from `undefined`. */
type OpenDomain = NonNullable<ReturnType<Context['storageDomain']['get']>>

const active: MissionHarness[] = []

afterEach(async () => {
  for (const harness of active.splice(0).reverse()) await harness.dispose()
})

/** Boot a harness whose cleanup survives a failing test. */
async function open(): Promise<MissionHarness> {
  const harness = await missionHarness()
  active.push(harness)
  return harness
}

/** The open Mission domain handle. */
function domainOf(harness: MissionHarness): OpenDomain {
  const domain = harness.ctx.storageDomain.get('mission')
  if (domain === undefined) throw new Error('mission domain is not open')
  return domain
}

/** One stored record read back through the durable schema. */
function recordOf(harness: MissionHarness, id: MissionId): MissionRecord {
  return missionRecordSchema.parse(domainOf(harness).table('missions').get(id))
}

/** A schema-valid record with the given write time and overrides. */
function seededRecord(updatedAt: number, overrides: Partial<MissionRecord> = {}): MissionRecord {
  return {
    title: 'Seeded mission',
    task: 'Seeded task',
    phase: 'design',
    applications: [],
    tickets: [],
    sessions: {},
    applicationBranches: {},
    marks: {},
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  }
}

describe('MissionService create', () => {
  it('stores a design record with the registry snapshot resolved to absolute paths', async () => {
    const harness = await open()
    const summary = await harness.service.remoteCreate({
      title: 'Alpha mission',
      task: 'Design the alpha application',
    })

    expect(summary.id).toMatch(/^mission-[0-9a-f-]{36}$/)
    expect(summary).toMatchObject({ title: 'Alpha mission', phase: 'design', applications: ['alpha', 'beta'] })
    expect(summary.updatedAt).toBeGreaterThan(0)

    const record = recordOf(harness, summary.id)
    expect(record.title).toBe('Alpha mission')
    expect(record.task).toBe('Design the alpha application')
    expect(record.phase).toBe('design')
    expect(record.applications).toEqual(harness.config.applications)
    expect(record.applications).toEqual([
      { name: 'alpha', path: `${harness.repository}/alpha` },
      { name: 'beta', path: `${harness.repository}/beta`, preset: 'ship' },
    ])
    expect(record.applications.every(application => isAbsolute(application.path))).toBe(true)
    expect(record.tickets).toEqual([])
    expect(record.executors ?? []).toEqual([])
    expect(record.sessions.architect).toBeDefined()
    expect(record.applicationBranches).toEqual({})
    expect(record.marks).toEqual({})
    expect(record.createdAt).toBe(record.updatedAt)
  })
})

describe('MissionService list', () => {
  it('reads every mission from one table pass and sorts newest first', async () => {
    const harness = await open()
    const table = domainOf(harness).table('missions')
    await table.put(brandString<MissionId>('mission-old'), seededRecord(1_000, { title: 'Old' }))
    await table.put(brandString<MissionId>('mission-new'), seededRecord(3_000, { title: 'New' }))
    await table.put(brandString<MissionId>('mission-mid'), seededRecord(2_000, { title: 'Mid' }))

    const tableSpy = vi.spyOn(domainOf(harness), 'table')
    const rows = await harness.service.remoteList()

    expect(tableSpy).toHaveBeenCalledTimes(1)
    expect(rows.map(row => row.id)).toEqual(['mission-new', 'mission-mid', 'mission-old'])
    expect(rows.map(row => row.title)).toEqual(['New', 'Mid', 'Old'])
    expect(rows.map(row => row.updatedAt)).toEqual([3_000, 2_000, 1_000])
    expect(rows.every(row => row.phase === 'design')).toBe(true)
  })

  it('reports an empty list before any mission is created', async () => {
    const harness = await open()
    await expect(harness.service.remoteList()).resolves.toEqual([])
  })
})

describe('Mission record vocabulary', () => {
  it('stores ticket indexes, blocker edges, branches, and return marks', async () => {
    const harness = await open()
    const id = brandString<MissionId>('mission-shaped')
    const record = seededRecord(1_000, {
      phase: 'execution',
      tickets: [
        {
          id: '01-domain', title: 'Domain', application: 'alpha', demoPath: 'probe alpha', accepted: true,
          status: 'merged', blockers: [],
        },
        {
          id: '02-page', title: 'Page', application: 'beta', demoPath: 'probe beta', accepted: false,
          status: 'pending', blockers: ['01-domain'],
        },
      ],
      sessions: {
        architect: 'architect-session',
        lead: 'lead-session',
      },
      executors: [
        {
          application: 'alpha', session: 'executor-alpha', branch: 'mission/mission-shaped-alpha',
          worktree: '/checkouts/alpha', baseCommit: 'a'.repeat(40), startedAt: 900, status: 'running',
        },
        {
          application: 'beta', session: 'executor-beta', branch: 'mission/mission-shaped-beta',
          worktree: '/checkouts/beta', baseCommit: 'b'.repeat(40), startedAt: 950, status: 'stalled',
        },
      ],
      specPath: 'tickets/mission-mode.md',
      branch: 'mission/mission-shaped',
      applicationBranches: {
        alpha: 'mission/mission-shaped-alpha',
        beta: 'mission/mission-shaped-beta',
      },
      marks: { application: 'beta', ticket: '02-page', reason: 'merge conflict' },
    })
    await domainOf(harness).table('missions').put(id, record)

    const stored = recordOf(harness, id)
    // Expected value written out by hand from the domain contract, not taken from
    // the record this test just stored: the schema, the store, and the read path
    // must all agree with the declared vocabulary.
    expect(stored).toEqual({
      title: 'Seeded mission',
      task: 'Seeded task',
      phase: 'execution',
      applications: [],
      tickets: [
        {
          id: '01-domain', title: 'Domain', application: 'alpha', demoPath: 'probe alpha', accepted: true,
          status: 'merged', blockers: [],
        },
        {
          id: '02-page', title: 'Page', application: 'beta', demoPath: 'probe beta', accepted: false,
          status: 'pending', blockers: ['01-domain'],
        },
      ],
      sessions: {
        architect: 'architect-session',
        lead: 'lead-session',
      },
      executors: [
        {
          application: 'alpha', session: 'executor-alpha', branch: 'mission/mission-shaped-alpha',
          worktree: '/checkouts/alpha', baseCommit: 'a'.repeat(40), startedAt: 900, status: 'running',
        },
        {
          application: 'beta', session: 'executor-beta', branch: 'mission/mission-shaped-beta',
          worktree: '/checkouts/beta', baseCommit: 'b'.repeat(40), startedAt: 950, status: 'stalled',
        },
      ],
      specPath: 'tickets/mission-mode.md',
      branch: 'mission/mission-shaped',
      applicationBranches: {
        alpha: 'mission/mission-shaped-alpha',
        beta: 'mission/mission-shaped-beta',
      },
      marks: { application: 'beta', ticket: '02-page', reason: 'merge conflict' },
      createdAt: 1_000,
      updatedAt: 1_000,
    })
    expect(stored.tickets).toHaveLength(2)
    expect(stored.tickets.at(0)).toMatchObject({ status: 'merged', blockers: [] })
    expect(stored.tickets.at(1)).toMatchObject({ status: 'pending', blockers: ['01-domain'] })
    expect(stored.applicationBranches).toEqual(record.applicationBranches)
    expect(stored.marks).toEqual(record.marks)

    const [row] = await harness.service.remoteList()
    expect(row).toEqual({
      id,
      title: 'Seeded mission',
      phase: 'execution',
      applications: [],
      updatedAt: 1_000,
    })
  })
})

describe('MissionService input validation', () => {
  it('rejects a blank title or task with mission/input-invalid before writing', async () => {
    const harness = await open()
    await expect(harness.service.remoteCreate({ title: '   ', task: 'task' }))
      .rejects.toMatchObject({ name: 'RemoteError', code: 'mission/input-invalid', details: { field: 'title' } })
    await expect(harness.service.remoteCreate({ title: 'title', task: '\t ' }))
      .rejects.toMatchObject({ name: 'RemoteError', code: 'mission/input-invalid', details: { field: 'task' } })
    await expect(harness.service.remoteCreate({ title: '', task: '' }))
      .rejects.toMatchObject({ name: 'RemoteError', code: 'mission/input-invalid', details: { field: 'title' } })
    expect([...domainOf(harness).table('missions').entries()]).toEqual([])
  })
})

describe('MissionService architect Session creation failure', () => {
  it('reports a failed Session creation as mission/session-failed and stores no record', async () => {
    const harness = await open()
    vi.spyOn(harness.sessionController, 'create').mockRejectedValueOnce(new Error('session store offline'))

    await expect(harness.service.remoteCreate({ title: 'Broken mission', task: 'Fail the Session.' }))
      .rejects.toMatchObject({
        name: 'RemoteError',
        code: 'mission/session-failed',
        details: { reason: 'session store offline' },
      })
    await expect(harness.service.remoteList()).resolves.toEqual([])
    expect(harness.liveSessions()).toEqual([])
  })
})

describe('MissionService lifecycle', () => {
  it('reopens a stored mission on the same backend after the service stops', async () => {
    const first = await open()
    const created = await first.service.remoteCreate({ title: 'Durable mission', task: 'Survive a restart' })
    await first.ctx.fiber.dispose()

    const second = await missionHarness({ backend: first.backend, repository: first.repository })
    active.push(second)
    await expect(second.service.remoteList()).resolves.toEqual([created])
    expect(recordOf(second, created.id)).toMatchObject({
      title: 'Durable mission',
      task: 'Survive a restart',
      phase: 'design',
    })
  })

  it('closes the domain when the plugin is disposed', async () => {
    const harness = await open()
    const facility = harness.ctx.storageDomain
    const domain = domainOf(harness)
    const close = vi.spyOn(domain, 'close')

    await harness.ctx.fiber.dispose()

    expect(close).toHaveBeenCalled()
    expect(facility.get(missionDomain.name)).toBeUndefined()
  })
})
