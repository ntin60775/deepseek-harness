/** Shared persistence semantics and SQLite plugin activation. @module */
import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import { SessionPersistenceCorruptionError } from '@deepseek-ai/dsh-session-persistence'
import { createLiveSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { meta, oneTurnLog, runPersistenceContract } from '../../session-persistence/tests/contract.ts'
import { persistenceFixture } from './fixtures/persistence.ts'
import { headSegment, storedEvents } from './fixtures/store.ts'

runPersistenceContract('sqlite', async () => {
  const fixture = await persistenceFixture()
  const backend = await fixture.mount('sqlite')
  return {
    persistence: backend.persistence,
    dispose: () => backend.context.fiber.dispose(),
    reopen: async () => {
      const reopened = await fixture.mount('sqlite')
      return { persistence: reopened.persistence, dispose: () => reopened.context.fiber.dispose() }
    },
  }
})

describe('SQLite persistence plugin', () => {
  it('registers the service before creating the database and initializes on first create', async () => {
    const fixture = await persistenceFixture()
    const { persistence } = await fixture.mount('sqlite')
    expect(persistence).toBeDefined()
    expect(await persistence.list()).toEqual([])
    expect(await readdir(fixture.root)).toEqual([])
    const writer = await persistence.create(meta('first-create'))
    await writer.flush()
    await writer.close()
    expect(await readdir(join(fixture.root, '.segments'))).toContain('sessions.sqlite')
  })

  it('stores one complete logical event stream in an independent root segment', async () => {
    const fixture = await persistenceFixture()
    const { persistence, context } = await fixture.mount('sqlite')
    const header = meta('root-segment', '/workspace')
    const events = oneTurnLog()
    const writer = await persistence.create(header)
    await writer.append(events)
    await writer.close()
    await context.fiber.dispose()
    const db = new DatabaseSync(join(fixture.root, '.segments', 'sessions.sqlite'))
    try {
      const stored = db.prepare('SELECT header FROM sessions WHERE session_id = ?').get(header.id)
      expect(JSON.parse(String(stored?.header))).toEqual({ ...header, delegationDepth: 0 })
      const head = headSegment(db, header.id)
      expect(db.prepare('SELECT parent_id, base_seq FROM segments WHERE segment_id = ?').get(head)).toEqual({ parent_id: null, base_seq: 0 })
      expect(storedEvents(db, head)).toEqual(events)
    } finally {
      db.close()
    }
  })

  it('round trips a mission-origin header through SQLite storage', async () => {
    const fixture = await persistenceFixture()
    const { persistence, context } = await fixture.mount('sqlite')
    const header = { ...meta('mission-executor', '/workspace'), origin: 'mission' as const }
    const writer = await persistence.create(header)
    await writer.append(oneTurnLog())
    await writer.close()
    await context.fiber.dispose()

    const reopened = await fixture.mount('sqlite')
    try {
      const reader = await reopened.persistence.open(header.id, 'read')
      try {
        expect(reader.header).toEqual({ ...header, delegationDepth: 0 })
        expect((await reader.read()).events).toEqual(oneTurnLog())
      } finally { await reader.close() }
    } finally { await reopened.context.fiber.dispose() }
  })

  it('reads a stored V4 header under the current generation with its events intact', async () => {
    const fixture = await persistenceFixture()
    const { persistence, context } = await fixture.mount('sqlite')
    const header = meta('stored-v4', '/workspace')
    const events = oneTurnLog()
    const writer = await persistence.create(header)
    await writer.append(events)
    await writer.close()
    await context.fiber.dispose()

    // Rewrite the committed header to the generation a V4 writer left behind.
    const db = new DatabaseSync(join(fixture.root, '.segments', 'sessions.sqlite'))
    try {
      const row = db.prepare('SELECT header FROM sessions WHERE session_id = ?').get(header.id)
      const stored = JSON.parse(String(row?.header)) as Record<string, unknown>
      expect(stored['version']).toBe(SESSION_FORMAT_VERSION)
      db.prepare('UPDATE sessions SET header = ? WHERE session_id = ?')
        .run(JSON.stringify({ ...stored, version: 4 }), header.id)
    } finally {
      db.close()
    }

    const reopened = await fixture.mount('sqlite')
    try {
      const reader = await reopened.persistence.open(header.id, 'read')
      try {
        expect(reader.header).toEqual({ ...header, version: SESSION_FORMAT_VERSION, delegationDepth: 0 })
        expect((await reader.read()).events).toEqual(events)
      } finally { await reader.close() }
      expect((await reopened.persistence.stat(header.id))?.header.version).toBe(SESSION_FORMAT_VERSION)
      expect((await reopened.persistence.list()).find(row => row.header.id === header.id)?.header.version)
        .toBe(SESSION_FORMAT_VERSION)
    } finally { await reopened.context.fiber.dispose() }
  })

  it('refuses a stored V4 header that claims the mission origin', async () => {
    const fixture = await persistenceFixture()
    const { persistence, context } = await fixture.mount('sqlite')
    const header = meta('stored-v4-mission', '/workspace')
    const writer = await persistence.create(header)
    await writer.append(oneTurnLog())
    await writer.close()
    await context.fiber.dispose()

    const db = new DatabaseSync(join(fixture.root, '.segments', 'sessions.sqlite'))
    try {
      const row = db.prepare('SELECT header FROM sessions WHERE session_id = ?').get(header.id)
      const stored = JSON.parse(String(row?.header)) as Record<string, unknown>
      db.prepare('UPDATE sessions SET header = ? WHERE session_id = ?')
        .run(JSON.stringify({ ...stored, version: 4, origin: 'mission' }), header.id)
    } finally {
      db.close()
    }

    const reopened = await fixture.mount('sqlite')
    try {
      const refused = await reopened.persistence.open(header.id, 'read').catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(SessionPersistenceCorruptionError)
      expect(String((refused as Error).cause)).toContain('stored v4 Session header cannot carry the mission origin')
    } finally { await reopened.context.fiber.dispose() }
  })

  it('keeps the default JSONL provider independent of SQLite storage', async () => {
    const fixture = await persistenceFixture()
    const { persistence } = await fixture.mount('jsonl')
    const writer = await persistence.create(meta('default-jsonl', '/workspace'))
    await writer.append(oneTurnLog())
    await writer.close()
    expect(await readdir(fixture.root)).not.toContain('.segments')
  })

  it('drains live Session events before provider disposal', async () => {
    const fixture = await persistenceFixture()
    const { persistence, context } = await fixture.mount('sqlite')
    await context.plugin(MemorySessionDataService)
    const session = await createLiveSession(context, { id: meta('shutdown-drain').id })
    await persistence.create(session.header)
    const events = [
      session.append('turn/start', { turn: 1 }),
      session.append('turn/end', { turn: 1, reason: { kind: 'completed' } }),
    ]
    await context.fiber.dispose()
    const reopened = await fixture.mount('sqlite')
    const reader = await reopened.persistence.open(session.id, 'read')
    expect((await reader.read()).events).toEqual(events)
    await reader.close()
  })
})
