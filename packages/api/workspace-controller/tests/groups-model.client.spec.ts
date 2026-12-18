/**
 * Client Workspace groups model and command facade.
 * spec: docs/plans/workspace-groups.md (Г2)
 */
import { describe, expect, it, vi } from 'vitest'
import {
  ClientWorkspaceGroupsModel, WorkspaceGroupsCommandError, WorkspaceGroupsController,
  type WorkspaceGroupsRemote,
} from '../src/client/index.ts'
import type {
  GroupId, WorkspaceGroupView, WorkspaceGroupsCreateRequest, WorkspaceGroupsCreateValue,
  WorkspaceGroupsDeleteRequest, WorkspaceGroupsDeleteValue, WorkspaceGroupsFollowFrame,
  WorkspaceGroupsLayout, WorkspaceGroupsMoveGroupRequest, WorkspaceGroupsMoveGroupValue,
  WorkspaceGroupsMoveWorkspaceRequest, WorkspaceGroupsMoveWorkspaceValue, WorkspaceGroupsRenameRequest,
  WorkspaceGroupsRenameValue, WorkspaceId,
} from '../src/types.ts'
import { RemoteError, type RemoteFailure, type RemoteResult, type RemoteStreamHandle } from '@deepseek-ai/dsh-typert-protocol'
import { streamHandle } from '@deepseek-ai/dsh-remote-mock'
import { Context } from '@deepseek-ai/cordis'

const wid = (id: string): WorkspaceId => id as WorkspaceId
const gid = (id: string): GroupId => id as GroupId

function group(id: string, workspaceIds: readonly WorkspaceId[] = []): WorkspaceGroupView {
  return { groupId: gid(id), title: id, color: '#e08b46', workspaceIds }
}

function layout(
  groups: readonly WorkspaceGroupView[] = [],
  ungrouped: readonly WorkspaceId[] = [],
): WorkspaceGroupsLayout {
  return { groups, ungroupedWorkspaceIds: ungrouped }
}

function remoteOk<T>(value: T): RemoteResult<T> {
  return { ok: true, value }
}

function remoteErr<T>(error: RemoteFailure): RemoteResult<T> {
  return { ok: false, error }
}

interface Deferred<T> {
  readonly promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept
    reject = fail
  })
  return { promise, resolve, reject }
}

class FakeGroupsRemote implements WorkspaceGroupsRemote {
  readonly calls: Array<{ readonly method: string; readonly request: unknown }> = []
  onCreate: (request: WorkspaceGroupsCreateRequest) => Promise<RemoteResult<WorkspaceGroupsCreateValue>> = request =>
    Promise.resolve(remoteOk({ group: group(request.title), layout: layout([group(request.title)]) }))
  onRename: (request: WorkspaceGroupsRenameRequest) => Promise<RemoteResult<WorkspaceGroupsRenameValue>> = request =>
    Promise.resolve(remoteOk({
      group: { ...group(String(request.groupId)), title: request.title },
      layout: layout([{ ...group(String(request.groupId)), title: request.title }]),
    }))
  onDelete: (_request: WorkspaceGroupsDeleteRequest) => Promise<RemoteResult<WorkspaceGroupsDeleteValue>> = () =>
    Promise.resolve(remoteOk({ layout: layout() }))
  onMoveWorkspace: (
    _request: WorkspaceGroupsMoveWorkspaceRequest,
  ) => Promise<RemoteResult<WorkspaceGroupsMoveWorkspaceValue>> = () =>
    Promise.resolve(remoteOk({ layout: layout([], [wid('w')]) }))
  onMoveGroup: (
    _request: WorkspaceGroupsMoveGroupRequest,
  ) => Promise<RemoteResult<WorkspaceGroupsMoveGroupValue>> = () =>
    Promise.resolve(remoteOk({ layout: layout([group('a'), group('b')]) }))

  create(request: WorkspaceGroupsCreateRequest): Promise<RemoteResult<WorkspaceGroupsCreateValue>> {
    this.record('create', request)
    return this.onCreate(request)
  }

  rename(request: WorkspaceGroupsRenameRequest): Promise<RemoteResult<WorkspaceGroupsRenameValue>> {
    this.record('rename', request)
    return this.onRename(request)
  }

  delete(request: WorkspaceGroupsDeleteRequest): Promise<RemoteResult<WorkspaceGroupsDeleteValue>> {
    this.record('delete', request)
    return this.onDelete(request)
  }

  moveWorkspace(request: WorkspaceGroupsMoveWorkspaceRequest): Promise<RemoteResult<WorkspaceGroupsMoveWorkspaceValue>> {
    this.record('moveWorkspace', request)
    return this.onMoveWorkspace(request)
  }

  moveGroup(request: WorkspaceGroupsMoveGroupRequest): Promise<RemoteResult<WorkspaceGroupsMoveGroupValue>> {
    this.record('moveGroup', request)
    return this.onMoveGroup(request)
  }

  follow(_signal?: AbortSignal): RemoteStreamHandle<WorkspaceGroupsFollowFrame, never> {
    return streamHandle<WorkspaceGroupsFollowFrame>((async function* () {})())
  }

  private record(method: string, request: unknown): void {
    this.calls.push({ method, request })
  }
}

function modelFor(remote = new FakeGroupsRemote()): ClientWorkspaceGroupsModel {
  return new ClientWorkspaceGroupsModel(remote)
}

describe('ClientWorkspaceGroupsModel', () => {
  it('replaces state from a baseline, applies full layouts, and keeps the last layout on stream failure', () => {
    const model = modelFor()
    expect(model.getSnapshot()).toMatchObject({ phase: 'pending', state: 'loading', error: null })
    model.replaceBaseline({ ...layout([group('one', [wid('w')])], [wid('u')]) })
    expect(model.getSnapshot()).toMatchObject({
      phase: 'ready', state: 'idle', layout: { groups: [{ groupId: 'one', workspaceIds: ['w'] }], ungroupedWorkspaceIds: ['u'] },
    })
    const replacement = layout([group('two')], [])
    model.replaceLayout(replacement)
    expect(model.getSnapshot().layout.groups.map(item => item.groupId)).toEqual(['two'])
    model.handleCarrierFailure()
    expect(model.getSnapshot()).toMatchObject({ state: 'loading', phase: 'ready', error: null })
    expect(model.getSnapshot().layout.groups.map(item => item.groupId)).toEqual(['two'])
    const failure = new RemoteError('gateway/internal', 'stream broke', {})
    model.handleStreamFailure(failure)
    expect(model.getSnapshot()).toMatchObject({ state: 'error', phase: 'ready', error: failure })
    // No hidden flat fallback: the last complete layout stays authoritative.
    expect(model.getSnapshot().layout.groups.map(item => item.groupId)).toEqual(['two'])
    expect(() => model.handleStreamFailure(new Error('not a remote failure'))).toThrow('not a remote failure')
  })

  it('merges unary command responses and resolves races against newer frames and requests', async () => {
    const remote = new FakeGroupsRemote()
    const model = modelFor(remote)
    model.replaceBaseline(layout())
    const created = await model.create('Alpha')
    expect(created.ok).toBe(true)
    expect(remote.calls.at(-1)).toEqual({ method: 'create', request: { title: 'Alpha' } })
    expect(model.getSnapshot().layout.groups.map(item => item.title)).toEqual(['Alpha'])

    const stale = deferred<RemoteResult<WorkspaceGroupsRenameValue>>()
    const staleCall = model.rename(gid('a'), 'Stale')
    remote.onRename = () => stale.promise
    // The first call used the default resolver; start a second pending rename instead.
    await staleCall
    const pending = model.rename(gid('a'), 'Winner')
    model.replaceLayout(layout([group('a')], []))
    stale.resolve(remoteOk({ group: group('a'), layout: layout([group('old')]) }))
    await pending
    expect(model.getSnapshot().layout.groups.map(item => item.title)).toEqual(['a'])

    const slow = deferred<RemoteResult<WorkspaceGroupsMoveWorkspaceValue>>()
    remote.onMoveWorkspace = () => slow.promise
    const slowMove = model.moveWorkspace(wid('w'), null, wid('anchor'))
    expect(remote.calls.at(-1)).toEqual({
      method: 'moveWorkspace', request: { workspaceId: 'w', groupId: null, beforeWorkspaceId: 'anchor' },
    })
    remote.onMoveGroup = () => Promise.resolve(remoteOk({ layout: layout([group('b'), group('a')]) }))
    const newer = model.moveGroup(gid('a'), gid('b'))
    await newer
    slow.resolve(remoteOk({ layout: layout([], [wid('stale')]) }))
    await slowMove
    expect(model.getSnapshot().layout.groups.map(item => item.groupId)).toEqual(['b', 'a'])

    remote.onDelete = () => Promise.resolve(remoteErr(new RemoteError('workspace-group/not-found', 'missing', { groupId: gid('x') })))
    const before = model.getSnapshot()
    const failed = await model.delete(gid('x'))
    expect(failed.ok).toBe(false)
    expect(model.getSnapshot().layout).toEqual(before.layout)
  })

  it('exposes commands, errors, and the stable layout source through the service', async () => {
    const remote = new FakeGroupsRemote()
    const model = modelFor(remote)
    const ctx = new Context()
    const service = new WorkspaceGroupsController(ctx, model)
    expect(service.list).toBe(model)
    await expect(service.create('Alpha')).resolves.toMatchObject({ title: 'Alpha' })
    await expect(service.rename(gid('Alpha'), 'Beta')).resolves.toMatchObject({ title: 'Beta' })
    await expect(service.moveGroup(gid('a'), gid('b'))).resolves.toBeUndefined()
    await expect(service.moveWorkspace(wid('w'), null)).resolves.toBeUndefined()
    expect(remote.calls.map(call => call.method)).toEqual(['create', 'rename', 'moveGroup', 'moveWorkspace'])

    remote.onDelete = () => Promise.resolve(remoteErr(new RemoteError(
      'workspace-group/not-found', 'missing', { groupId: gid('x') },
    )))
    await expect(service.delete(gid('x'))).rejects.toBeInstanceOf(WorkspaceGroupsCommandError)
    await expect(service.delete(gid('x'))).rejects.toMatchObject({
      operation: 'delete', rpcError: { code: 'workspace-group/not-found' },
    })

    const listener = vi.fn()
    const dispose = service.list.subscribe(listener)
    model.replaceLayout(layout([group('x')]))
    await Promise.resolve()
    expect(listener).toHaveBeenCalled()
    dispose()
    model.replaceLayout(layout())
    await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
