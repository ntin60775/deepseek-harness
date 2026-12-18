// @vitest-environment jsdom
/**
 * Workspace header actions under a non-owner access snapshot, through the assembled renderer.
 *
 * Hand-built row props spread allow-all access Hooks, so they cannot show that the browsing region
 * reads the Hooks a page actually binds. This spec replaces the runtime's allow-all access row with the
 * remote-access snapshot owner itself and renders the real slot tree, so the Workspace access Hooks
 * are the renderer's bindings over one non-owner snapshot.
 */
import { syncedConfig } from '@deepseek-ai/dsh-client-test-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, screen } from '@testing-library/react'
import type { AccessEffect, RemoteEndpoint, TypertResourceKind } from '@deepseek-ai/dsh-api-remote-access/client'
import { ClientAccessState } from '@deepseek-ai/dsh-api-remote-access/src/client/state.ts'
import { whenAllowed } from '@deepseek-ai/dsh-api-remote-access/src/client/when-allowed.ts'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import { allowAllAccessPlugin, SlotTestRuntime, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { apply as applyMenus, inject as injectMenus } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import { apply, inject } from '@deepseek-ai/dsh-client-ui-workspace/client'

usePinnedBrowserLanguages('zh-CN')

afterEach(cleanup)
beforeEach(() => { localStorage.clear() })

/** Test-owned sidebar shell role: declares and renders the browsing region. */
type FrameProps = PropsRenderSlots<'sidebar.workspaces'>
function SidebarFrame({ renderSlot }: FrameProps) {
  return <>{renderSlot('sidebar.workspaces', { wide: true, expandSidebar: () => {} })}</>
}

const WORKSPACE = 'w1' as WorkspaceId

/**
 * The assembled browsing region over one Workspace, answering access from one snapshot owner.
 * @param access - Snapshot owner the page's access Hooks read.
 * @returns The runtime.
 */
async function bench(access: ClientAccessState) {
  const runtime = await SlotTestRuntime.create()
  await Promise.all([...runtime.ctx.registry.get(allowAllAccessPlugin)?.fibers ?? []].map(fiber => fiber.dispose()))
  await runtime.ctx.plugin({
    name: 'access-assembly:snapshot-access',
    inject: ['slots'],
    apply(ctx) {
      ctx.provide('remoteAccess', {
        source: (kind: TypertResourceKind, id: string, action: string) => access.resource(kind, id, action),
        whenAccess: (action: RemoteEndpoint, callback: () => AccessEffect) =>
          whenAllowed(ctx, access.global(action), callback, `access-assembly: ${action}`),
      })
      ctx.slots.provideRoot({ keyedHooks: { remoteAccess: action => access.global(action) } })
    },
  }).await()
  runtime.ctx.provide('shortcuts', { register: () => () => {}, catalog: createSnapshotStore([]) })
  runtime.ctx.provide('uiConversation', {})
  runtime.ctx.provide('layout', { selectPanel: vi.fn(), beginNavigation: () => new AbortController().signal })
  runtime.releaseWorkspaceSource()
  runtime.remote.provideNamespaces({ directoryPicker: {} })
  const locale = new LocaleRuntime(runtime.ctx)
  runtime.ctx.provide('locale', locale)
  runtime.slots.installLocale(locale)
  await runtime.workspaces.update((draft) => {
    draft.items = [{
      workspaceId: WORKSPACE, title: 'Project', path: '/projects/project',
      sessionIds: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }] as never
  })
  await runtime.workspaceGroups.update((draft) => {
    draft.ungroupedWorkspaceIds = [WORKSPACE]
  })
  await runtime.root.declare(
    { 'sidebar.workspaces': { kind: 'single', scope: 'root' } } as never,
    SidebarFrame as never,
  )
  await runtime.mount({ inject: [...injectMenus], apply: applyMenus }, syncedConfig({ resolutionTimeoutMs: 1000 }))
  await runtime.mount({ inject: [...inject], apply }, syncedConfig({ recentViewLimit: 10 }))
  return runtime
}

describe('Workspace card actions under the page access snapshot', () => {
  it('offers Workspace menu actions and group mutations only where the snapshot grants them', async () => {
    const access = new ClientAccessState({
      type: 'baseline',
      owner: false,
      grants: [{ resource: { kind: 'workspace', id: WORKSPACE }, actions: ['workspace/follow'] }],
    })
    const runtime = await bench(access)
    try {
      runtime.renderRoot()
      const card = await screen.findByRole('button', { name: 'Project' })
      expect(screen.getByRole('button', { name: '工作区“Project”的操作' })).toBeTruthy()
      expect(screen.queryByLabelText('新分组')).toBeNull()
      const target = { kind: 'workspace' as const, value: { workspaceId: WORKSPACE, path: '/projects/project', displayTitle: 'Project' } }
      const deniedMenu = runtime.ctx.contextMenus.resolve(target)
      await deniedMenu.ready
      expect(deniedMenu.source.getSnapshot()).toEqual([])
      deniedMenu.dispose()
      expect(card.getAttribute('draggable')).toBe('false')

      // The Workspace's own grant moves its Workspace-scoped actions; group mutations stay owner-only.
      act(() => {
        access.update({
          type: 'upsert',
          grant: {
            resource: { kind: 'workspace', id: WORKSPACE },
            actions: ['session/create', 'workspace/follow', 'workspace/insertBefore', 'workspace/rename'],
          },
        })
      })
      expect(screen.getByRole('button', { name: '工作区“Project”的操作' })).toBeTruthy()
      expect(card.getAttribute('draggable')).toBe('false')

      const grantedMenu = runtime.ctx.contextMenus.resolve(target)
      await grantedMenu.ready
      expect(grantedMenu.source.getSnapshot().map(item => item.id)).toEqual([
        'workspace.newSession/newSession', 'workspace.rename/rename',
      ])
      act(() => { access.replace({ type: 'baseline', owner: false, grants: [] }) })
      grantedMenu.select('workspace.rename/rename')
      expect(screen.queryByRole('dialog')).toBeNull()
      grantedMenu.dispose()

      // The owner's snapshot answers group mutations and makes cards draggable.
      act(() => { access.replace({ type: 'baseline', owner: true }) })
      expect(card.getAttribute('draggable')).toBe('true')
      expect(screen.getByLabelText('新分组')).toBeTruthy()
    } finally {
      await runtime.dispose()
    }
  })
})
