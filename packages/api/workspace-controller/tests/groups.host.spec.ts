/**
 * Host `workspaceGroups` Remote namespace: layout stream, every command and
 * error code, frame/no-op/invalid behavior, serialization, and access filter.
 * spec: docs/plans/workspace-groups.md (Г1, Г2, Г7)
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { RemoteError, type PeerId, type Principal, type RemoteInvocation } from '@deepseek-ai/dsh-typert-protocol'
import WorkspaceRegistry from '@deepseek-ai/dsh-workspace'
import type { GroupId, WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import RemoteAccessService, { type RemoteAccessRole } from '@deepseek-ai/dsh-api-remote-access'
import WorkspaceController from '../src/index.ts'
import type { WorkspaceGroupsFollowFrame } from '../src/types.ts'
import { MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

const roots: Context[] = []
const tempDirs: string[] = []

/** Palette fixed by the mockup contract; expectations are spec values, not imported constants. */
const SPEC_PALETTE = [
  '#e08b46', '#4fb3a5', '#6b9ff0', '#b07cf0', '#4ea86b', '#e0729a', '#e6c15a', '#52b8d8',
] as const
/** Synthetic group colors fixed by the spec. */
const SPEC_SYNTHETIC_COLORS = ['#6e6e76', '#8f7f6a'] as const
/** Reserved localized names of the synthetic groups across all eight shipped dictionaries. */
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

afterEach(async () => {
  await Promise.all(roots.splice(0).map(ctx => ctx.fiber.dispose()))
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

async function harness() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'dsh-workspace-groups-controller-')))
  tempDirs.push(root)
  const ctx = new Context()
  roots.push(ctx)
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend())
  const storageDomain = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', storageDomain)
  ctx.provide('storageDomain', storageDomain)
  ctx.provide('sessionPersistence', { list: () => Promise.resolve([]) } as never)
  await ctx.plugin(WorkspaceRegistry)
  const dispose = (): void => {}
  ctx.provide('typert', {
    lookups: { configure: () => dispose },
    contexts: { configureHost: () => dispose },
    resources: { register: vi.fn(() => dispose) },
  } as never)
  new RemoteAccessService(ctx)
  const workspaceController = new WorkspaceController(ctx, { documentsDirectory: root })
  await vi.waitFor(() => {
    if (ctx.get('workspaceGroupsController') === undefined) throw new Error('groups controller is still pending')
  })
  return {
    ctx, root, registry: ctx.workspaceRegistry,
    workspaceController, controller: ctx.workspaceGroupsController,
  }
}

function stageDir(root: string, name: string): string {
  const path = join(root, name)
  mkdirSync(path, { recursive: true })
  return path
}

async function nextFrame(iterator: AsyncIterator<WorkspaceGroupsFollowFrame>): Promise<WorkspaceGroupsFollowFrame> {
  const next = await iterator.next()
  if (next.done === true) throw new Error('Workspace groups stream ended before the expected frame')
  return next.value
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap {
    /** Test-only non-owner caller for group layout access filtering. */
    'test-group-guest': { readonly kind: 'test-group-guest'; readonly guest: string }
  }
}

const FOLLOWER: RemoteAccessRole<'global'> = {
  name: 'test:groups-follower', resource: 'global', actions: ['workspaceGroups/follow', 'workspace/follow'],
}
const WORKSPACE_VIEWER: RemoteAccessRole<'workspace'> = {
  name: 'test:groups-workspace-viewer',
  resource: 'workspace',
  actions: ['workspaceGroups/follow', 'workspace/follow'],
}

/** The Context a Gateway dispatch of one `workspaceGroups` method binds for `principal`. */
function followerContext(ctx: Context, principal: Principal, method = 'follow'): Context {
  const invocation: RemoteInvocation = {
    request: { namespace: 'workspaceGroups', method, args: {} },
    service: 'workspaceGroupsController',
    peer: {
      id: 'groups-access-peer' as PeerId,
      ctx,
      principal,
      interactions: 'answer',
      signal: new AbortController().signal,
      dispose: async () => {},
    },
    signal: new AbortController().signal,
    uplink: <In>(): AsyncIterable<In> => ({
      [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true, value: undefined }) }),
    }),
  }
  return ctx.extend({ invocation })
}

async function refused(call: Promise<unknown>): Promise<{ code: string; details: object }> {
  try {
    await call
  } catch (error: unknown) {
    if (error instanceof RemoteError) return { code: error.code, details: error.details as object }
    throw error
  }
  throw new Error('the call was expected to be refused')
}

describe('workspaceGroups controller commands', () => {
  it('creates, renames, moves, reorders, and deletes while emitting one full layout per state change', async () => {
    const { controller, registry, root } = await harness()
    const first = await registry.create(stageDir(root, 'first'))
    const second = await registry.create(stageDir(root, 'second'))
    const abort = new AbortController()
    const iterator = controller.follow(abort.signal)[Symbol.asyncIterator]()
    await expect(nextFrame(iterator)).resolves.toEqual({
      type: 'baseline',
      value: { groups: [], ungroupedWorkspaceIds: [first.id, second.id] },
    })

    const created = await controller.create({ title: '  Alpha  ' })
    expect(created.group).toMatchObject({ title: 'Alpha', color: SPEC_PALETTE[0], workspaceIds: [] })
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: created.layout })

    const beta = await controller.create({ title: 'Beta' })
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: beta.layout })

    const moved = await controller.moveWorkspace({ workspaceId: first.id, groupId: created.group.groupId })
    expect(moved.layout.groups[0]?.workspaceIds).toEqual([first.id])
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: moved.layout })

    const renamed = await controller.rename({ groupId: created.group.groupId, title: 'Renamed' })
    expect(renamed.group).toMatchObject({ title: 'Renamed', color: SPEC_PALETTE[0], workspaceIds: [first.id] })
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: renamed.layout })

    const reordered = await controller.moveGroup({
      groupId: beta.group.groupId, beforeGroupId: created.group.groupId,
    })
    expect(reordered.layout.groups.map(group => group.title)).toEqual(['Beta', 'Renamed'])
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: reordered.layout })

    const deleted = await controller.delete({ groupId: created.group.groupId })
    expect(deleted.layout.groups.map(group => group.title)).toEqual(['Beta'])
    expect(deleted.layout.ungroupedWorkspaceIds).toEqual([second.id, first.id])
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: deleted.layout })

    abort.abort()
    await expect(iterator.next()).resolves.toEqual({ done: true, value: undefined })
  })

  it('appends a newly created Workspace and removes a deleted Workspace from the layout', async () => {
    const { controller, workspaceController, root } = await harness()
    const abort = new AbortController()
    const iterator = controller.follow(abort.signal)[Symbol.asyncIterator]()
    await expect(nextFrame(iterator)).resolves.toMatchObject({ type: 'baseline' })
    const created = await controller.create({ title: 'Group' })
    await expect(nextFrame(iterator)).resolves.toMatchObject({ type: 'layout' })
    const workspace = await workspaceController.create({ path: stageDir(root, 'project') })
    // The workspace controller command emits its own layout frame, from the same write.
    await expect(nextFrame(iterator)).resolves.toMatchObject({
      type: 'layout',
      value: {
        groups: [expect.objectContaining({ groupId: created.group.groupId })],
        ungroupedWorkspaceIds: [workspace.workspace.workspaceId],
      },
    })
    await workspaceController.delete({ workspaceId: workspace.workspace.workspaceId })
    await expect(nextFrame(iterator)).resolves.toEqual({
      type: 'layout',
      value: { groups: [expect.objectContaining({ groupId: created.group.groupId })], ungroupedWorkspaceIds: [] },
    })
    abort.abort()
  })

  it('returns the current layout and emits no frame for a no-op or invalid call', async () => {
    const { controller, registry, root } = await harness()
    const one = await registry.create(stageDir(root, 'one'))
    const two = await registry.create(stageDir(root, 'two'))
    const group = (await controller.create({ title: 'Group' })).group
    await controller.moveWorkspace({ workspaceId: one.id, groupId: group.groupId })
    const abort = new AbortController()
    const iterator = controller.follow(abort.signal)[Symbol.asyncIterator]()
    await expect(nextFrame(iterator)).resolves.toMatchObject({ type: 'baseline' })

    const before = (await controller.rename({ groupId: group.groupId, title: 'Group' })).layout
    expect(before.groups[0]?.title).toBe('Group')
    // A same-position move is a successful no-op and publishes nothing.
    const noop = await controller.moveWorkspace({ workspaceId: one.id, groupId: group.groupId })
    expect(noop.layout.groups[0]?.workspaceIds).toEqual([one.id])
    const failure = await refused(controller.create({ title: '   ' }))
    expect(failure.code).toBe('workspace-group/invalid-title')
    await expect(refused(controller.moveWorkspace({ workspaceId: two.id, groupId: null, beforeWorkspaceId: two.id })))
      .resolves.toMatchObject({ code: 'workspace-group/move-invalid' })
    const real = await controller.moveWorkspace({ workspaceId: two.id, groupId: group.groupId })
    expect(real.layout.groups[0]?.workspaceIds).toEqual([one.id, two.id])
    await expect(nextFrame(iterator)).resolves.toEqual({ type: 'layout', value: real.layout })
    abort.abort()
  })

  it('maps every typed group failure to its stable Remote code and details', async () => {
    const { controller, registry, root } = await harness()
    const workspace = await registry.create(stageDir(root, 'workspace'))
    const group = (await controller.create({ title: 'Taken' })).group

    expect(await refused(controller.create({ title: 'x'.repeat(41) }))).toEqual({
      code: 'workspace-group/invalid-title',
      details: { title: 'x'.repeat(41), maxLength: 40 },
    })
    for (const reserved of SPEC_RESERVED_TITLES) {
      expect((await refused(controller.create({ title: reserved }))).code).toBe('workspace-group/invalid-title')
    }
    expect(await refused(controller.create({ title: '  Taken  ' }))).toEqual({
      code: 'workspace-group/name-conflict', details: { title: 'Taken' },
    })
    expect(await refused(controller.rename({ groupId: brandString<GroupId>('missing'), title: 'x' }))).toEqual({
      code: 'workspace-group/not-found', details: { groupId: 'missing' },
    })
    expect((await refused(controller.rename({ groupId: group.groupId, title: '  ' }))).code)
      .toBe('workspace-group/invalid-title')
    const otherGroup = (await controller.create({ title: 'Other' })).group
    expect(await refused(controller.rename({ groupId: group.groupId, title: ' Other ' }))).toEqual({
      code: 'workspace-group/name-conflict', details: { title: 'Other' },
    })
    expect(await refused(controller.moveGroup({ groupId: brandString<GroupId>('missing') }))).toEqual({
      code: 'workspace-group/not-found', details: { groupId: 'missing' },
    })
    expect(await refused(controller.moveGroup({
      groupId: otherGroup.groupId,
      beforeGroupId: brandString<GroupId>('missing'),
    }))).toEqual({
      code: 'workspace-group/group-move-invalid',
      details: { groupId: otherGroup.groupId, beforeGroupId: 'missing' },
    })
    expect(await refused(controller.delete({ groupId: brandString<GroupId>('missing') }))).toEqual({
      code: 'workspace-group/not-found', details: { groupId: 'missing' },
    })
    expect(await refused(controller.moveWorkspace({
      workspaceId: brandString<WorkspaceId>('missing'), groupId: null,
    }))).toEqual({
      code: 'workspace-group/move-invalid',
      details: { workspaceId: 'missing', groupId: null },
    })
    expect(await refused(controller.moveWorkspace({
      workspaceId: workspace.id,
      groupId: brandString<GroupId>('missing'),
      beforeWorkspaceId: workspace.id,
    }))).toEqual({
      code: 'workspace-group/move-invalid',
      details: { workspaceId: workspace.id, groupId: 'missing', beforeWorkspaceId: workspace.id },
    })
    expect(await refused(controller.moveWorkspace({
      workspaceId: workspace.id, groupId: null, beforeWorkspaceId: workspace.id,
    }))).toEqual({
      code: 'workspace-group/move-invalid',
      details: { workspaceId: workspace.id, groupId: null, beforeWorkspaceId: workspace.id },
    })
    expect(await refused(controller.moveGroup({
      groupId: group.groupId, beforeGroupId: group.groupId,
    }))).toEqual({
      code: 'workspace-group/group-move-invalid',
      details: { groupId: group.groupId, beforeGroupId: group.groupId },
    })
  })

  it('serializes concurrent mutations and keeps every committed layout consistent', async () => {
    const { controller, registry, root } = await harness()
    const workspaces = await Promise.all([1, 2, 3].map(async index =>
      await registry.create(stageDir(root, `w${index}`))))
    const results = await Promise.allSettled([
      controller.create({ title: 'Same' }),
      controller.create({ title: 'Same' }),
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
    const created = results.find(result => result.status === 'fulfilled')!.value
    const settled = await Promise.all(
      workspaces.map(workspace => controller.moveWorkspace({
        workspaceId: workspace.id, groupId: created.group.groupId,
      })),
    )
    for (const result of settled) {
      const members = result.layout.groups[0]?.workspaceIds ?? []
      expect(new Set(members).size).toBe(members.length)
      expect(new Set([...members, ...result.layout.ungroupedWorkspaceIds]).size).toBe(workspaces.length)
    }
    const final = await controller.rename({ groupId: created.group.groupId, title: 'Same' })
    expect(new Set(final.layout.groups[0]?.workspaceIds)).toEqual(new Set(workspaces.map(workspace => workspace.id)))
    expect(final.layout.ungroupedWorkspaceIds).toEqual([])
  })

  it('assigns only palette colors, wraps after eight groups, and never assigns synthetic colors', async () => {
    const { controller } = await harness()
    const groups = []
    for (let index = 0; index < 10; index += 1) {
      groups.push((await controller.create({ title: `Group ${index}` })).group)
    }
    expect(groups.slice(0, 8).map(group => group.color)).toEqual([...SPEC_PALETTE])
    expect(groups[8]?.color).toBe(SPEC_PALETTE[0])
    expect(groups.every(group => !(SPEC_SYNTHETIC_COLORS as readonly string[]).includes(group.color))).toBe(true)
  })
})

describe('workspaceGroups mutation ownership', () => {
  it('refuses every mutation for a non-owner caller without changing the layout', async () => {
    const { ctx, controller, registry, root } = await harness()
    const workspace = await registry.create(stageDir(root, 'owned'))
    const group = (await controller.create({ title: 'Owner group' })).group
    const before = registry.layout()
    const principal: Principal = { kind: 'test-group-guest', guest: 'mutations' }
    const guest = (method: string): Context => followerContext(ctx, principal, method)
    await expect(guest('create').workspaceGroupsController.create({ title: 'Guest group' }))
      .rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(guest('rename').workspaceGroupsController.rename({ groupId: group.groupId, title: 'Guest' }))
      .rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(guest('delete').workspaceGroupsController.delete({ groupId: group.groupId }))
      .rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(guest('moveWorkspace').workspaceGroupsController.moveWorkspace({
      workspaceId: workspace.id, groupId: group.groupId,
    })).rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(guest('moveGroup').workspaceGroupsController.moveGroup({
      groupId: group.groupId, beforeGroupId: group.groupId,
    })).rejects.toMatchObject({ code: 'remote-access/denied' })
    expect(registry.layout()).toEqual(before)
    expect(registry.layout()).toEqual({
      groups: [{ ...group, workspaceIds: [] }],
      ungroupedWorkspaceIds: [workspace.id],
    })
  })
})

describe('workspaceGroups follow access and generations', () => {
  it('filters the layout for a non-owner and omits groups with no visible Workspace', async () => {
    const { ctx, controller, registry, root } = await harness()
    const shown = await registry.create(stageDir(root, 'shown'))
    const hidden = await registry.create(stageDir(root, 'hidden'))
    const groupWithBoth = (await controller.create({ title: 'Mixed' })).group
    const groupHiddenOnly = (await controller.create({ title: 'Hidden' })).group
    await controller.moveWorkspace({ workspaceId: shown.id, groupId: groupWithBoth.groupId })
    await controller.moveWorkspace({ workspaceId: hidden.id, groupId: groupWithBoth.groupId })
    await controller.moveWorkspace({ workspaceId: hidden.id, groupId: groupHiddenOnly.groupId })
    ctx.remoteAccess.registerPolicy('test-group-guest', {
      bindings: () => [
        { role: FOLLOWER, resource: { kind: 'global' } },
        { role: WORKSPACE_VIEWER, resource: { kind: 'workspace', id: shown.id } },
      ],
    })
    const principal: Principal = { kind: 'test-group-guest', guest: 'groups' }
    const abort = new AbortController()
    const iterator = followerContext(ctx, principal)
      .workspaceGroupsController.follow(abort.signal)[Symbol.asyncIterator]()
    await expect(nextFrame(iterator)).resolves.toEqual({
      type: 'baseline',
      value: {
        groups: [expect.objectContaining({ groupId: groupWithBoth.groupId, workspaceIds: [shown.id] })],
        ungroupedWorkspaceIds: [],
      },
    })
    await controller.delete({ groupId: groupWithBoth.groupId })
    await expect(nextFrame(iterator)).resolves.toEqual({
      type: 'layout',
      value: { groups: [], ungroupedWorkspaceIds: [shown.id] },
    })
    abort.abort()
    await expect(iterator.next()).resolves.toEqual({ done: true, value: undefined })
  })

  it('starts a fresh baseline on reconnect and closes active followers on disposal', async () => {
    const { ctx, controller } = await harness()
    const group = await controller.create({ title: 'Group' })
    const abort = new AbortController()
    const first = controller.follow(abort.signal)[Symbol.asyncIterator]()
    await expect(nextFrame(first)).resolves.toMatchObject({ type: 'baseline' })
    abort.abort()
    await expect(first.next()).resolves.toEqual({ done: true, value: undefined })
    const second = new AbortController()
    const iterator = controller.follow(second.signal)[Symbol.asyncIterator]()
    await expect(nextFrame(iterator)).resolves.toEqual({
      type: 'baseline',
      value: { groups: [group.group], ungroupedWorkspaceIds: [] },
    })
    const closing = iterator.next()
    await ctx.fiber.dispose()
    roots.splice(roots.indexOf(ctx), 1)
    await expect(closing).resolves.toEqual({ done: true, value: undefined })
    second.abort()
  })
})
