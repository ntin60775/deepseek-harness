/**
 * Durable group layout over the Workspace registry.
 * spec: docs/plans/workspace-groups.md (Г1, Г7)
 * invariant: each registered Workspace appears exactly once in the layout,
 * one group is non-synthetic, colors come from the fixed palette, and reserved
 * synthetic names/colors are rejected by the host.
 */
import { brandString } from '@deepseek-ai/dsh-brand'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { SESSION_FORMAT_VERSION, type SessionHeader } from '@deepseek-ai/dsh-session'
import type { SessionPersistenceSnapshot } from '@deepseek-ai/dsh-session-persistence'
import { MemoryMediaPool, MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'
import WorkspaceRegistry from '../src/index.ts'
import {
  WorkspaceGroupInvalidTitleError,
  WorkspaceGroupMoveInvalidError,
  WorkspaceGroupNameConflictError,
  WorkspaceGroupNotFoundError,
  WorkspaceGroupReorderInvalidError,
  type GroupId,
  type WorkspaceId,
} from '../src/index.ts'
import type { WorkspaceDomainState, WorkspaceRecord } from '../src/index.ts'

let base: string
const tempDirs: string[] = []

/** Fixed palette from docs/plans/workspace-groups.md and the mockup contract. */
const SPEC_PALETTE = [
  '#e08b46', '#4fb3a5', '#6b9ff0', '#b07cf0', '#4ea86b', '#e0729a', '#e6c15a', '#52b8d8',
] as const
/** Reserved synthetic colors from the spec. */
const SPEC_SYNTHETIC_COLORS = ['#6e6e76', '#8f7f6a'] as const
/** Reserved localized synthetic names across all eight shipped dictionaries. */
const SPEC_RESERVED_TITLES = [
  'Без группы', 'Разгруппированные',
  'No group', 'Ungrouped',
  '无分组', '未分组',
  'グループなし', '未グループ',
  'Sin grupo', 'Desagrupados',
  'Sans groupe', 'Non groupé',
  'Ohne Gruppe', 'Nicht gruppiert',
  'Sem grupo',
] as const

async function makeDir(name: string): Promise<string> {
  base ??= await realpath(await mkdtemp(join(tmpdir(), 'dsh-workspace-groups-')))
  if (tempDirs.length === 0) tempDirs.push(base)
  const dir = join(base, name)
  await mkdir(dir, { recursive: true })
  return dir
}

async function harness(options: { pool?: MemoryMediaPool; beforeStart?: (ctx: Context) => void } = {}) {
  const pool = options.pool ?? new MemoryMediaPool()
  const ctx = new Context()
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend(pool))
  const facility = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', facility)
  ctx.provide('storageDomain', facility)
  ctx.provide('sessionPersistence', {
    list: vi.fn(async (): Promise<SessionPersistenceSnapshot[]> => []),
  } as never)
  const changes: unknown[] = []
  ctx.on('domain/changed', (change) => { changes.push(change) })
  options.beforeStart?.(ctx)
  await ctx.plugin(WorkspaceRegistry)
  return { ctx, registry: ctx.workspaceRegistry, pool, changes }
}

function storedPool(entries: Array<[string, WorkspaceRecord]>, state: Partial<WorkspaceDomainState>): MemoryMediaPool {
  const pool = new MemoryMediaPool()
  pool.versions.set('workspace', 2)
  pool.media.set('workspace', {
    tables: new Map([['workspaces', new Map<string, unknown>(entries)]]),
    global: state,
  })
  return pool
}

function storedState(pool: MemoryMediaPool): WorkspaceDomainState {
  return pool.media.get('workspace')!.global as WorkspaceDomainState
}

function record(path: string): WorkspaceRecord {
  return {
    path,
    title: path.split('/').pop() ?? path,
    sessionIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const header = (id: string, cwd: string): SessionHeader => ({
  version: SESSION_FORMAT_VERSION,
  id: brandString(id as never),
  createdAt: 0,
  isSeeded: false,
  cwd,
})

describe('Workspace group layout durability', () => {
  it('derives empty groups and every Workspace in registry order when the stored layout is absent', async () => {
    const paths = await Promise.all(['one', 'two'].map(async name => await makeDir(name)))
    const ids = [brandString<WorkspaceId>('00000000-0000-4000-8000-000000000001'), brandString<WorkspaceId>('00000000-0000-4000-8000-000000000002')]
    const pool = storedPool(ids.map((id, index) => [id, record(paths[index]!)]), {
      initialized: true,
      workspaceIds: ids,
      archivedSessionIds: [],
      pinnedSessionIds: [],
    })
    const { registry } = await harness({ pool })
    expect(registry.layout()).toEqual({ groups: [], ungroupedWorkspaceIds: ids })
  })

  it('appends a new Workspace to ungrouped in the same stored record and removes a deleted Workspace from its list', async () => {
    const { registry, pool, changes } = await harness()
    const first = await registry.create(await makeDir('first'))
    const group = await registry.createGroup('Group')
    await registry.moveWorkspace(first.id, group.group.groupId)
    const second = await registry.create(await makeDir('second'))
    expect(registry.layout()).toEqual({
      groups: [{ ...group.group, workspaceIds: [first.id] }],
      ungroupedWorkspaceIds: [second.id],
    })
    const lastWrite = changes.at(-1) as { value: WorkspaceDomainState }
    expect(lastWrite.value.workspaceIds[0]).toBe(second.id)
    expect(lastWrite.value.ungroupedWorkspaceIds).toEqual([second.id])

    await registry.delete(first.id)
    expect(registry.layout()).toEqual({
      groups: [{ ...group.group, workspaceIds: [] }],
      ungroupedWorkspaceIds: [second.id],
    })
    expect(storedState(pool).ungroupedWorkspaceIds).toEqual([second.id])
  })

  it('keeps existing groups, order, and empty groups while repairing unknown and missing ids', async () => {
    const keptDir = await makeDir('kept')
    const missingDir = await makeDir('missing-registration')
    const keptId = brandString<WorkspaceId>('00000000-0000-4000-8000-000000000011')
    const missingId = brandString<WorkspaceId>('00000000-0000-4000-8000-000000000012')
    const unknownId = brandString<WorkspaceId>('00000000-0000-4000-8000-000000000013')
    const pool = storedPool([[keptId, record(keptDir)], [missingId, record(missingDir)]], {
      initialized: true,
      workspaceIds: [keptId, missingId],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      groups: [
        { groupId: brandString<GroupId>('g-keep'), title: 'Kept', color: SPEC_PALETTE[0], workspaceIds: [keptId, unknownId] },
        { groupId: brandString<GroupId>('g-empty'), title: 'Empty', color: SPEC_PALETTE[1], workspaceIds: [] },
      ],
      ungroupedWorkspaceIds: [unknownId],
    })
    let warn: ReturnType<typeof vi.spyOn> | undefined
    const { registry } = await harness({ pool, beforeStart: (ctx) => {
      warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    } })
    expect(registry.layout()).toEqual({
      groups: [
        { groupId: 'g-keep', title: 'Kept', color: SPEC_PALETTE[0], workspaceIds: [keptId] },
        { groupId: 'g-empty', title: 'Empty', color: SPEC_PALETTE[1], workspaceIds: [] },
      ],
      ungroupedWorkspaceIds: [missingId],
    })
    expect(storedState(pool).ungroupedWorkspaceIds).toEqual([missingId])
    expect(storedState(pool).groups?.map(group => group.title)).toEqual(['Kept', 'Empty'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('diverged'))
  })

  it('reconciles an interrupted delete layout in the same stored record as the pending marker', async () => {
    const dir = await makeDir('pending-delete')
    const deleteId = brandString<WorkspaceId>('00000000-0000-4000-8000-000000000021')
    const pool = storedPool([[deleteId, record(dir)]], {
      initialized: true,
      workspaceIds: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      pendingMutation: { operation: 'delete', workspaceId: deleteId },
      groups: [{ groupId: brandString<GroupId>('g'), title: 'Group', color: SPEC_PALETTE[0], workspaceIds: [deleteId] }],
      ungroupedWorkspaceIds: [],
    })
    const { registry } = await harness({ pool })
    expect(registry.layout()).toEqual({
      groups: [{ groupId: 'g', title: 'Group', color: SPEC_PALETTE[0], workspaceIds: [] }],
      ungroupedWorkspaceIds: [],
    })
    expect(storedState(pool).pendingMutation).toBeUndefined()
    expect(storedState(pool).groups?.[0]?.workspaceIds).toEqual([])
  })
})

describe('Workspace group layout bootstrap', () => {
  it('preserves stored group fields when bootstrap rewrites the registry order', async () => {
    const dirA = await makeDir('bootstrap-a')
    const dirB = await makeDir('bootstrap-b')
    const idA = brandString<WorkspaceId>('00000000-0000-4000-8000-000000000031')
    const idB = brandString<WorkspaceId>('00000000-0000-4000-8000-000000000032')
    const groupId = brandString<GroupId>('00000000-0000-4000-8000-000000000033')
    const recordA: WorkspaceRecord = { ...record(dirA), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
    const recordB: WorkspaceRecord = { ...record(dirB), createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' }
    const pool = storedPool([[idA, recordA], [idB, recordB]], {
      initialized: false,
      workspaceIds: [idA, idB],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      groups: [{ groupId, title: 'Stored', color: SPEC_PALETTE[0], workspaceIds: [idA] }],
      ungroupedWorkspaceIds: [idB],
    })
    const { registry } = await harness({ pool })
    expect(registry.layout()).toEqual({
      groups: [{ groupId, title: 'Stored', color: SPEC_PALETTE[0], workspaceIds: [idA] }],
      ungroupedWorkspaceIds: [idB],
    })
    expect(storedState(pool).groups?.[0]?.title).toBe('Stored')
    expect(storedState(pool).ungroupedWorkspaceIds).toEqual([idB])
  })
})

describe('Workspace group CRUD and ordering', () => {
  it('creates and renames groups with trimmed titles, appends at the end, and preserves color and order', async () => {
    const { registry } = await harness()
    const first = await registry.createGroup('  First  ')
    const second = await registry.createGroup('Second')
    expect(first.group).toMatchObject({ title: 'First', workspaceIds: [] })
    expect(second.layout.groups.map(group => group.title)).toEqual(['First', 'Second'])
    expect(second.group.color).not.toBe(first.group.color)

    const renamed = await registry.renameGroup(first.group.groupId, '  Renamed  ')
    expect(renamed.group).toEqual({ ...first.group, title: 'Renamed' })
    expect(renamed.layout.groups.map(group => group.groupId)).toEqual([first.group.groupId, second.group.groupId])
    expect(renamed.layout.groups[0]?.color).toBe(first.group.color)
    expect(renamed.group.workspaceIds).toEqual([])
  })

  it('rejects blank, overlong, and reserved titles and duplicate trimmed names', async () => {
    const { registry } = await harness()
    await registry.createGroup('Taken')
    await expect(registry.createGroup('   ')).rejects.toBeInstanceOf(WorkspaceGroupInvalidTitleError)
    await expect(registry.createGroup('x'.repeat(41))).rejects.toBeInstanceOf(WorkspaceGroupInvalidTitleError)
    await expect(registry.createGroup('😀'.repeat(41))).rejects.toBeInstanceOf(WorkspaceGroupInvalidTitleError)
    await expect(registry.createGroup('😀'.repeat(40))).resolves.toMatchObject({ group: { title: '😀'.repeat(40) } })
    for (const reserved of SPEC_RESERVED_TITLES) {
      await expect(registry.createGroup(reserved)).rejects.toBeInstanceOf(WorkspaceGroupInvalidTitleError)
    }
    await expect(registry.createGroup(' Taken ')).rejects.toBeInstanceOf(WorkspaceGroupNameConflictError)
    await expect(registry.createGroup('taken')).resolves.toMatchObject({ group: { title: 'taken' } })
  })

  it('deletes a group by appending its Workspaces to the end of ungrouped in prior order', async () => {
    const { registry } = await harness()
    const workspaces = await Promise.all(['a', 'b', 'c'].map(async name => await registry.create(await makeDir(name))))
    const group = await registry.createGroup('Group')
    await registry.createGroup('Other')
    await registry.moveWorkspace(workspaces[0]!.id, group.group.groupId)
    await registry.moveWorkspace(workspaces[1]!.id, group.group.groupId)
    const layout = await registry.deleteGroup(group.group.groupId)
    expect(layout.groups.map(item => item.title)).toEqual(['Other'])
    expect(layout.ungroupedWorkspaceIds).toEqual([workspaces[2]!.id, workspaces[0]!.id, workspaces[1]!.id])
    await expect(registry.deleteGroup(group.group.groupId)).rejects.toBeInstanceOf(WorkspaceGroupNotFoundError)
    await expect(registry.renameGroup(brandString<GroupId>('missing'), 'x')).rejects.toBeInstanceOf(WorkspaceGroupNotFoundError)
  })

  it('moves groups before an anchor or to the end and treats a current-position move as a write-free no-op', async () => {
    const { registry, changes } = await harness()
    const a = (await registry.createGroup('A')).group
    const b = (await registry.createGroup('B')).group
    const c = (await registry.createGroup('C')).group
    expect((await registry.moveGroup(c.groupId, a.groupId)).groups.map(group => group.title)).toEqual(['C', 'A', 'B'])
    expect((await registry.moveGroup(c.groupId)).groups.map(group => group.title)).toEqual(['A', 'B', 'C'])
    const before = changes.length
    const unchanged = await registry.moveGroup(a.groupId, b.groupId)
    expect(unchanged.groups.map(group => group.title)).toEqual(['A', 'B', 'C'])
    expect(changes.length).toBe(before)
    await expect(registry.moveGroup(a.groupId, a.groupId)).rejects.toBeInstanceOf(WorkspaceGroupReorderInvalidError)
    await expect(registry.moveGroup(a.groupId, brandString<GroupId>('missing'))).rejects.toBeInstanceOf(WorkspaceGroupReorderInvalidError)
  })

  it('moves Workspaces between groups and within a group with validation and no-op detection', async () => {
    const { registry, changes } = await harness()
    const w1 = await registry.create(await makeDir('w1'))
    const w2 = await registry.create(await makeDir('w2'))
    const w3 = await registry.create(await makeDir('w3'))
    const group = (await registry.createGroup('Group')).group
    await registry.moveWorkspace(w1.id, group.groupId)
    await registry.moveWorkspace(w2.id, group.groupId)
    await registry.moveWorkspace(w3.id, null)
    expect(registry.layout()).toEqual({
      groups: [{ ...group, workspaceIds: [w1.id, w2.id] }],
      ungroupedWorkspaceIds: [w3.id],
    })
    // Reordering within a group before an anchor.
    await registry.moveWorkspace(w2.id, group.groupId, w1.id)
    expect(registry.layout().groups[0]?.workspaceIds).toEqual([w2.id, w1.id])
    // Moving to another group before an anchor.
    await registry.moveWorkspace(w1.id, null, w3.id)
    expect(registry.layout().ungroupedWorkspaceIds).toEqual([w1.id, w3.id])
    const before = changes.length
    await registry.moveWorkspace(w1.id, null, w3.id)
    expect(changes.length).toBe(before)

    await expect(registry.moveWorkspace(brandString<WorkspaceId>('missing'), null)).rejects.toBeInstanceOf(WorkspaceGroupMoveInvalidError)
    await expect(registry.moveWorkspace(w1.id, brandString<GroupId>('missing'))).rejects.toBeInstanceOf(WorkspaceGroupMoveInvalidError)
    await expect(registry.moveWorkspace(w1.id, null, w1.id)).rejects.toBeInstanceOf(WorkspaceGroupMoveInvalidError)
    await expect(registry.moveWorkspace(w1.id, group.groupId, w3.id)).rejects.toBeInstanceOf(WorkspaceGroupMoveInvalidError)
    await expect(registry.moveWorkspace(w1.id, undefined)).rejects.toBeInstanceOf(WorkspaceGroupMoveInvalidError)
  })

  it('serializes concurrent mutations and assigns palette colors without touching reserved synthetic colors', async () => {
    const { registry } = await harness()
    const results = await Promise.allSettled([
      registry.createGroup('Same'),
      registry.createGroup('Same'),
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
    const groups = [results.find(result => result.status === 'fulfilled')!.value.group]
    for (let index = 1; index < 10; index += 1) {
      groups.push((await registry.createGroup(`Group ${index}`)).group)
    }
    expect(groups.slice(0, 8).map(group => group.color)).toEqual([...SPEC_PALETTE])
    expect(groups[8]?.color).toBe(SPEC_PALETTE[0])
    expect(groups.every(group => !(SPEC_SYNTHETIC_COLORS as readonly string[]).includes(group.color))).toBe(true)
  })

  it('persists the layout across a restart and leaves layout independent from registry order', async () => {
    const pool = new MemoryMediaPool()
    const first = await harness({ pool })
    const one = await first.registry.create(await makeDir('one'))
    const two = await first.registry.create(await makeDir('two'))
    const group = (await first.registry.createGroup('Persisted')).group
    await first.registry.moveWorkspace(one.id, group.groupId)
    await first.ctx.fiber.dispose()
    const restarted = await harness({ pool })
    expect(restarted.registry.layout()).toEqual({
      groups: [{ ...group, workspaceIds: [one.id] }],
      ungroupedWorkspaceIds: [two.id],
    })
    await restarted.registry.insertBefore(two.id, undefined)
    expect(restarted.registry.layout()).toEqual({
      groups: [{ ...group, workspaceIds: [one.id] }],
      ungroupedWorkspaceIds: [two.id],
    })
  })

  it('accepts Workspace sessions only when their cwd matches the Workspace and keeps groups attached across session changes', async () => {
    const dir = await makeDir('sessions')
    const otherDir = await makeDir('foreign-sessions')
    const ctx = new Context()
    await ctx.plugin(Storage)
    ctx.storage.backend.register('memory', new MemoryStorageBackend(new MemoryMediaPool()))
    const facility = new DomainFacility(ctx, { backend: 'memory', routes: {} })
    ctx.storage.mount('domain', facility)
    ctx.provide('storageDomain', facility)
    ctx.provide('sessionPersistence', {
      list: vi.fn(async (): Promise<SessionPersistenceSnapshot[]> => [
        { header: header('s1', dir), revision: brandString('rev') as never },
        { header: header('s2', otherDir), revision: brandString('rev') as never },
      ]),
    } as never)
    await ctx.plugin(WorkspaceRegistry)
    const workspace = await ctx.workspaceRegistry.create(dir)
    await workspace.attachSession(brandString('s1' as never))
    await expect(workspace.attachSession(brandString('s2' as never))).rejects.toThrow(
      /its cwd resolves to/,
    )
    expect(workspace.sessionIds).toEqual([brandString('s1' as never)])
    const group = (await ctx.workspaceRegistry.createGroup('Attached')).group
    await ctx.workspaceRegistry.moveWorkspace(workspace.id, group.groupId)
    expect(ctx.workspaceRegistry.layout().groups[0]?.workspaceIds).toEqual([workspace.id])
  })
})

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true })
  base = undefined as never
})
