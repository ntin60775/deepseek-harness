import { IconEditOutlineRegular, IconTrashOutlineRegular, IconPinFillRegular, IconPinOutlineRegular, IconUnarchiveOutlineRegular, IconArchiveOutlineRegular, IconBranchOutlineRegular, IconCopyOutlineRegular, IconMailReadOutlineRegular, IconMailUnreadOutlineRegular, IconNewChatOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SessionMenu } from './session-actions/SessionMenu.tsx'
import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
/**
 * Workspace plugin, browser half. Four registrations: WorkspaceGroupsBrowser
 * fills the sidebar shell's `sidebar.workspaces` hole (the group and Workspace
 * browsing region), SessionPanel fills the left session-panel overlay hole
 * (`main.sessions`), ActiveTabs fills `main.tabs` above the selected main
 * panel, and WorkspacePicker fills the conversation hero's picker
 * hole (`conversation.hero.workspace` — both hero forms). The `workspace.picker`
 * Component Factory renders the same picker for other plugins. Each picker
 * surface declares its own `single` directory-flow child hole for the composed
 * picker package's client half. The sidebar registration additionally declares
 * the two Session row action lists and the Session-row seats consumed by the
 * packed row extensions. Built-in Session menu actions contribute structured
 * data to ctx.contextMenus, while external React entries retain the legacy
 * Slot. Dialogs and the row-action notice register in `shell.overlay` (see the
 * contract module doc). Export discipline: packages/client/AGENTS.md.
 */
import type {} from '@deepseek-ai/dsh-client-product-analytics/client'
import type { Context } from '@deepseek-ai/cordis'
import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'
import type { WorkspaceNavigationConfig } from '../types.ts'
import type { RemoteHostFacts } from '@deepseek-ai/dsh-api-remotes/client'
import type { ISessions, SessionForkError, SessionTarget } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  GroupId, IWorkspaces, IWorkspaceGroups, SessionActivity, WorkspaceArchiveError, WorkspaceId, WorkspaceSnapshot,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { RemoteEndpoint } from '@deepseek-ai/dsh-api-remote-access/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
// Type-only: pulls the Controller service merges.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the SlotRegistry service merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: pulls the Session root standard-hook merge.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Type-only: pulls the useSessionStatus root standard-hook merge.
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import {
  type ActiveTabsInjected,
  type ArchiveSessionInjected, type DeleteSessionInjected, type DirectoryFlowSlotName, type ForkSessionInjected,
  menuOpenStateFactory, type PinSessionInjected,
  type SessionArchiveConfirmInjected, type SessionArchiveConfirmRequest,
  type SessionDeleteConfirmInjected, type SessionDeleteConfirmRequest,
  type RenameSessionInjected, type RowToast, type RowToastInjected, type RowToastState,
  type SessionPanelInjected, type SessionPanelState, type WorkspaceActionRequest, type SessionIdInjected,
  type WorkspaceBrowserInjected, type WorkspaceGroupsBrowserInjected, type WorkspacePickerInjected,
} from './contract/slots.ts'
import { createWorkspaceShortcutControls, installWorkspaceShortcuts } from './shortcuts.ts'
import { UiWorkspaceService } from './navigation.ts'
import { createWorkspaceViewStore } from './stores.ts'
import { LOOSE_SPACE_KEY, nextGroupTitle } from './groups.ts'
import { WorkspaceGroupsBrowser } from './groups/GroupsBrowser.tsx'
import { ActiveTabs } from './groups/ActiveTabs.tsx'
import { SessionPanel } from './groups/SessionPanel.tsx'
import { ArchiveSessionRowButton, SessionArchiveConfirmDialog } from './session-actions/ArchiveSession.tsx'
import { DeleteSessionRowButton, SessionDeleteConfirmDialog } from './session-actions/DeleteSession.tsx'
import { derive } from './session-actions/derived.ts'
import { registerSessionMenus } from './session-actions/context-menus.tsx'
import { PinSessionRowButton } from './session-actions/PinSession.tsx'
import { RowActionToast } from './session-actions/RowActionToast.tsx'
import { registerToasts } from './toast/register.ts'
import { WorkspacePicker, WorkspacePickerFactory } from './WorkspacePicker.tsx'
import { en, ja, es, fr, de, ru, pt, zh, type WorkspaceKey } from './locales.ts'

export type { StartSessionOptions, UiWorkspace } from './navigation.ts'
export type {
  ActiveTabsInjected, ActiveTabsProps,
  DirectoryFlowOwnerProps, DirectoryFlowSlotName, DirectoryPickingHooks, DirectoryPickingInjected,
  MenuOpenState, RowToast, SessionDragType, SessionPanelInjected, SessionPanelProps, SessionPanelState,
  SessionRenameTarget, SessionRowOwnerProps, UseMenuOpenState, WorkspaceBrowserInjected,
  SessionRowScheduleOwnerProps,
  WorkspaceBrowserProps, WorkspaceGroupsBrowserInjected, WorkspaceGroupsBrowserProps,
  WorkspacePickerInjected, WorkspacePickerInput, WorkspacePickerProps,
} from './contract/slots.ts'
export type { WorkspaceKey } from './locales.ts'

/** Localized follow-up text for the existing archive notice. */
export interface ArchiveNotice {
  readonly text: string
  readonly tone: 'success' | 'warning'
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * Replace the archive notice with a localized follow-up description.
     * @param sessionId - Session whose archive has succeeded.
     * @param next - fallback to the remaining notice providers.
     * @mode waterfall
     */
    'workspace/archive-notice'(sessionId: SessionId, next: () => Promise<ArchiveNotice | undefined>): Promise<ArchiveNotice | undefined>
    /**
     * Replace the archive notice when an admitted background operation fails.
     * @param sessionId - Session whose successful archive remains in effect.
     * @param text - localized failure and recovery guidance.
     * @mode emit
     */
    'workspace/archive-followup-failed'(sessionId: SessionId, text: string): void
    /**
     * Restore the plain archive notice when an announced follow-up ended without acting.
     * @param sessionId - Session whose successful archive remains in effect.
     * @mode emit
     */
    'workspace/archive-followup-settled'(sessionId: SessionId): void
    /**
     * Announce the Sessions one Workspace archive action archived. The action's own notice reports
     * only the count; listeners own any per-Session follow-up and report failures through
     * `workspace/archive-followup-failed`.
     * @param sessionIds - Sessions this action archived, in Workspace order; never empty.
     * @mode emit
     */
    'workspace/sessions-archived'(sessionIds: readonly SessionId[]): void
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface GlobalStandardProps {
    /** Selector hook over the pure Workspace Controller snapshot. */
    useWorkspaces: SnapshotSelectorHook<WorkspaceSnapshot>
    /** Whether the current Peer may call `action` on one Workspace resource. */
    useWorkspaceAccess: (workspaceId: WorkspaceId, action: RemoteEndpoint) => boolean
  }

  interface LocaleNamespaceMap {
    /** The workspace browsing region and pick/create flow copy. */
    workspace: WorkspaceKey
  }
}

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    workspaceOperation: unknown
    /** Recently viewed Sessions kept receiving history after leaving the main view. */
    recentViews: unknown
  }
}

/** Dictionary namespace owned by this plugin. */
const NS = 'workspace'

/**
 * Required services (cordis fiber inject). The target slots are declared by
 * the ui-sidebar / ui-conversation applies, whose activation order relative
 * to this one is NOT constrained: dsh.client.inject edges are informational
 * (loading/prefetch metadata, never apply sequencing) and neither owner
 * provides a waitable service. apply therefore depends on each slot
 * declaration through `slots.inject()` instead of assuming order.
 * `uiSession.sessionStatus` provides the `useSessionStatus` hook the browser rows render with, so the plugin unloads
 * and reloads with it.
 */
export const inject = ['contextMenus',
  'slots', 'sessions', 'workspaces', 'workspaceGroups', 'locale', 'remote', 'remote.directoryPicker', 'layout', 'shortcuts',
  'remoteAccess', 'uiSession', 'uiSession.sessionStatus',
]

/**
 * Register the browser and picker once their slot declarations are on the
 * ledger. Inject factories return plain callbacks; data reads use the
 * framework's global hooks.
 * @param ctx - client root context.
 * @param config - Host-synced navigation configuration.
 */
export function apply(ctx: Context, config: SyncedConfig<WorkspaceNavigationConfig>): void {
  const sessions = ctx.get('sessions') as ISessions
  const workspaces = ctx.get('workspaces') as IWorkspaces
  const workspaceGroups = ctx.get('workspaceGroups') as IWorkspaceGroups
  // One viewing-store instance, created here as ui-layout does for its layout
  // store: the browser declares the handle, and the UiWorkspace service writes
  // view order through the same instance the renderer hands the browser.
  const viewHandle = createWorkspaceViewStore()
  const viewInstance = viewHandle.create()
  const viewStore: typeof viewHandle = { ...viewHandle, create: () => viewInstance }
  const rowToast = createSnapshotStore<RowToastState | null>(null)
  const sessionPanel = createSnapshotStore<SessionPanelState>({ spaceId: null, open: false })
  const groupEditTarget = createSnapshotStore<GroupId | null>(null)
  const workspaceEditTarget = createSnapshotStore<WorkspaceId | null>(null)
  let toastSeq = 0
  const notify = (toast: RowToast): void => { rowToast.set({ ...toast, seq: ++toastSeq }) }
  const uiWorkspace = new UiWorkspaceService(
    ctx, ctx.remote.directoryPicker, workspaces, sessions, viewInstance.actions, notify, config.recentViewLimit,
  )
  ctx.slots.provideRoot({
    hooks: { workspaces: workspaces.list },
    keyedHooks: {
      workspaceAccess: (workspaceId, action) => action === undefined
        ? undefined
        : ctx.remoteAccess.source('workspace', workspaceId, action),
    },
  })
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-workspace: dictionaries')
  const shortcutControls = createWorkspaceShortcutControls()

  const searchSessions: WorkspaceBrowserInjected['searchSessions'] = async (query, signal) => {
    const result = await sessions.search(query, signal)
    if (!result.ok) throw new Error(result.error.message)
    return result.value
  }

  // Stable per-surface occupancy sources (the renderer's hook cache keys by
  // source identity): true while the surface's directory-flow hole is filled.
  const flowSource = (hole: DirectoryFlowSlotName): HostObservable<boolean> => ({
    getSnapshot: () => ctx.slots.entries(hole).length > 0,
    subscribe: listener => ctx.slots.subscribe(hole, listener),
  })
  const browserFlowSource = flowSource('sidebar.workspaces.directoryFlow')
  const hostInfo: HostObservable<RemoteHostFacts> = {
    getSnapshot: () => ctx.remote.$host,
    subscribe: listener => ctx.on('connection/reset', listener),
  }
  const pickerFlowSource = flowSource('conversation.hero.workspace.directoryFlow')
  const factoryFlowSource = flowSource('workspace.picker.directoryFlow')
  const openSession: WorkspaceBrowserInjected['open'] = (sessionId) => {
    uiWorkspace.openSession(sessionId)
  }
  const closeSessionPanel = (): void => {
    const state = sessionPanel.getSnapshot()
    if (state.open) sessionPanel.set({ ...state, open: false })
  }
  const openSessionPanel: WorkspaceGroupsBrowserInjected['openSessionPanel'] = (spaceId, sessionId) => {
    // At narrow widths the sidebar is a drawer above the centre column and
    // hides the panel; closing it shows the panel the card just opened.
    if (typeof document !== 'undefined'
      && document.querySelector('[data-sidebar-drawer]:not([data-sidebar-collapsed])') !== null) {
      ctx.layout.toggleSidebar()
    }
    sessionPanel.set({ spaceId, open: true })
    if (sessionId !== undefined) uiWorkspace.openSession(sessionId)
  }
  const selectSessionSpace = (spaceId: Parameters<ActiveTabsInjected['selectSessionSpace']>[0]): void => {
    const state = sessionPanel.getSnapshot()
    if (state.spaceId !== spaceId) sessionPanel.set({ ...state, spaceId })
  }
  const openTab = (target: SessionTarget): void => {
    const sessionId = typeof target === 'string' ? target : target.childSessionId
    const workspace = workspaces.list.getSnapshot().items.find(row => row.sessionIds.includes(sessionId))
    selectSessionSpace(workspace?.workspaceId ?? LOOSE_SPACE_KEY)
    uiWorkspace.openSession(target)
  }
  const setGroupEditTarget: WorkspaceGroupsBrowserInjected['setGroupEditTarget'] = (groupId) => {
    groupEditTarget.set(groupId)
  }
  const setWorkspaceEditTarget: WorkspaceGroupsBrowserInjected['setWorkspaceEditTarget'] = (workspaceId) => {
    workspaceEditTarget.set(workspaceId)
  }
  // Registry-global sets as Sets, rebuilt only when the Workspace snapshot changes.
  const pinnedSet = derive(workspaces.list, snapshot => new Set<SessionId>(snapshot.pinnedSessionIds))
  const archivedSet = derive(workspaces.list, snapshot => new Set<SessionId>(snapshot.archivedSessionIds))
  const markSession = (sessionId: SessionId, unread: boolean): void => {
    ctx.uiSession.sessionStatus.mark(sessionId, unread).catch(() => { notify({ kind: 'readingFailed' }) })
  }
  // Plugin-private facts the row actions and their overlay surfaces share:
  // the pending rename request and the notice on display. Each business
  // writes through its own injected callback and the surface reads through
  // its bound hook.
  const renameRequest = derive(shortcutControls.state, state => state.renameTarget)
  const archiveRequest = createSnapshotStore<SessionArchiveConfirmRequest | null>(null)
  const deleteRequest = createSnapshotStore<SessionDeleteConfirmRequest | null>(null)
  const baseSessionRename = shortcutControls.rename
  const requestSessionRename: RenameSessionInjected['requestSessionRename'] = (sessionId, currentTitle) => {
    const workspace = workspaces.list.getSnapshot().items.find(row => row.sessionIds.includes(sessionId))
    const targetSpaceId = workspace?.workspaceId ?? LOOSE_SPACE_KEY
    const panel = sessionPanel.getSnapshot()
    if (!panel.open || panel.spaceId !== targetSpaceId) openSessionPanel(targetSpaceId)
    baseSessionRename(sessionId, currentTitle)
  }
  shortcutControls.rename = requestSessionRename
  const unarchiveSession = (sessionId: SessionId): void => {
    uiWorkspace.unarchiveSession(sessionId).catch((reason: unknown) => {
      console.warn('session unarchive rejected:', reason)
    })
  }
  const renameSession: SessionPanelInjected['renameSession'] = async (sessionId, title) => {
    const result = await sessions.using(
      sessionId,
      { source: 'workspaceOperation' },
      reference => reference.binding.session.rename(title),
    )
    if (!result.ok) throw new Error(result.error.message)
  }
  const pinInjected = (): PinSessionInjected => ({
    hooks: { pinned: pinnedSet, archived: archivedSet },
    // Pin failures surface as a notice: nothing else on the surface moves, so
    // a silent failure would read as a dead action.
    pinSession: (sessionId) => {
      uiWorkspace.pinSession(sessionId).catch(() => { notify({ kind: 'pinFailed' }) })
    },
    unpinSession: (sessionId) => {
      uiWorkspace.unpinSession(sessionId).catch(() => { notify({ kind: 'unpinFailed' }) })
    },
  })
  ctx.on('workspace/archive-followup-failed', (sessionId, text) => {
    if (archivedSet.getSnapshot().has(sessionId)) notify({ kind: 'archived', sessionId, message: text, tone: 'warning' })
  })
  ctx.on('workspace/archive-followup-settled', (sessionId) => {
    if (archivedSet.getSnapshot().has(sessionId)) notify({ kind: 'archived', sessionId })
  })
  const archiveNotice = async (sessionId: SessionId, kind: 'archived' | 'stoppedAndArchived'): Promise<void> => {
    let message: ArchiveNotice | undefined
    try {
      message = await ctx.waterfall('workspace/archive-notice', sessionId, () => Promise.resolve(undefined))
    } catch (error) {
      console.warn('session archive notice unavailable:', error)
    }
    notify({ kind, sessionId, ...message === undefined ? {} : { message: message.text, tone: message.tone } })
  }
  const archiveInjected = (): ArchiveSessionInjected => ({
    hooks: { archived: archivedSet },
    // Archive preserves the log and the account position, so a quiet Session
    // needs no confirmation; the notice offers undo and the archived filter.
    // The Host's refusal for running work is the one case that asks first:
    // the confirmation names that work and offers to stop it.
    archiveSession: (sessionId) => {
      uiWorkspace.archiveSession(sessionId).then(() => archiveNotice(sessionId, 'archived')).catch((reason: unknown) => {
        const activity = activeSessionRefusal(reason)
        if (activity === undefined) {
          console.warn('session archive rejected:', reason)
          notify({ kind: 'archiveFailed' })
          return
        }
        const displayTitle = sessions.list.getSnapshot().byId[sessionId]?.displayTitle ?? sessionId
        archiveRequest.set({ sessionId, displayTitle, activity })
      })
    },
    unarchiveSession,
  })
  // Permanent deletion always confirms: the log cannot come back, and the
  // Host may need this window to close the Session before it can remove it.
  const deleteInjected = (): DeleteSessionInjected => ({
    requestDeleteSession: (sessionId, displayTitle) => { deleteRequest.set({ sessionId, displayTitle }) },
  })
  installWorkspaceShortcuts(ctx, {
    startSession: (workspaceId, options) => { uiWorkspace.startSession(workspaceId, options) },
    forkSession: (sessionId, onCreated, options) => uiWorkspace.forkSession(sessionId, onCreated, options),
    openSession: openTab,
    openTabs: uiWorkspace.openTabs,
    closeTab: (sessionId) => { uiWorkspace.closeTab(sessionId) },
  }, shortcutControls, archiveInjected().archiveSession,
  (reason) => { notify({ kind: 'shortcutForkFailed', reason }) }, markSession)
  const archiveConfirmInjected = (): SessionArchiveConfirmInjected => ({
    hooks: { archiveRequest },
    settleSessionArchive: () => { archiveRequest.set(null) },
    stopAndArchiveSession: async (sessionId) => {
      await uiWorkspace.archiveSession(sessionId, { stopActivity: true })
      await archiveNotice(sessionId, 'stoppedAndArchived')
    },
  })
  const deleteConfirmInjected = (): SessionDeleteConfirmInjected => ({
    hooks: { deleteRequest },
    settleSessionDelete: () => { deleteRequest.set(null) },
    deleteSession: sessionId => uiWorkspace.deleteSession(sessionId),
    stopAndDeleteSession: sessionId => uiWorkspace.stopAndDeleteSession(sessionId),
  })
  const forkInjected = (): ForkSessionInjected => ({
    forkSession: (sessionId) => {
      uiWorkspace.forkSession(sessionId, (childId) => {
        ctx.get('productAnalytics')?.track('branch_session_click', { session_id: childId, parent_session_id: sessionId, click_position: 'sidebar' })
      }, { allowMigration: false }).catch((error: unknown) => {
        if (error instanceof Error && error.name === 'SessionForkError'
          && (error as SessionForkError).rpcError.code === 'session/migration-required') {
          notify({ kind: 'forkRequiresOpen', sessionId })
        }
      })
    },
  })
  const sessionIdInjected = (): SessionIdInjected => ({
    copySessionId: async (sessionId) => {
      const copied = await writeClipboard(sessionId)
      notify({ kind: copied ? 'sessionIdCopied' : 'sessionIdCopyFailed' })
    },
  })
  const renameInjected = (): RenameSessionInjected => ({ requestSessionRename })
  const toastActions = {
    undoArchive: unarchiveSession,
    showArchived: () => { viewInstance.actions.setArchivedFilter('show') },
    openForkSource: (sessionId: SessionId) => {
      if (workspaces.list.getSnapshot().archivedSessionIds.includes(sessionId)) {
        notify({ kind: 'archivedNotOpenable' })
        return
      }
      openSession(sessionId)
    },
  }
  registerToasts(ctx, viewStore, toastActions)
  const rowToastInjected = (): Pick<RowToastInjected, 'hooks' | 'dismissToast'> => ({
    hooks: { toast: rowToast },
    dismissToast: () => { rowToast.set(null) },
  })
  const workspaceActionRequest = createSnapshotStore<WorkspaceActionRequest | null>(null)
  const requestWorkspaceRename = (workspaceId: WorkspaceId): void => {
    const workspace = workspaces.list.getSnapshot().items.find(row => row.workspaceId === workspaceId)
    if (workspace === undefined || !ctx.remoteAccess.source('workspace', workspaceId, 'workspace/rename').getSnapshot()) return
    setWorkspaceEditTarget(workspaceId)
  }
  const requestWorkspaceDelete = (workspaceId: WorkspaceId, displayTitle: string): void => {
    const workspace = workspaces.list.getSnapshot().items.find(row => row.workspaceId === workspaceId)
    if (workspace === undefined || !ctx.remoteAccess.source('workspace', workspaceId, 'workspace/delete').getSnapshot()) return
    workspaceActionRequest.set({ action: 'delete', workspaceId, displayTitle })
  }
  ctx.slots.inject('contextMenu.icon', function* () {
    for (const [key, Icon] of Object.entries({
      'workspace.rename': IconEditOutlineRegular, 'workspace.delete': IconTrashOutlineRegular,
      'workspace.pin': IconPinOutlineRegular, 'workspace.unpin': IconPinFillRegular,
      'workspace.archive': IconArchiveOutlineRegular, 'workspace.unarchive': IconUnarchiveOutlineRegular,
      'workspace.fork': IconBranchOutlineRegular, 'workspace.copy': IconCopyOutlineRegular,
      'workspace.markRead': IconMailReadOutlineRegular, 'workspace.markUnread': IconMailUnreadOutlineRegular,
      'workspace.newSession': IconNewChatOutlineRegular,
    })) yield ctx.slots.register({ name: 'contextMenu.icon', key }, Icon)
  })
  ctx.effect(() => ctx.contextMenus.register({
    id: 'workspace.rename', target: 'workspace', order: 100,
    resolve: ({ workspaceId }) => ctx.remoteAccess.source('workspace', workspaceId, 'workspace/rename').getSnapshot()
      ? [{ id: 'rename', label: ctx.locale.bind(NS)('rename'), icon: { key: 'workspace.rename' }, run: () => { requestWorkspaceRename(workspaceId) } }] : [],
  }), 'workspace: rename menu action')
  ctx.effect(() => ctx.contextMenus.register({
    id: 'workspace.delete', target: 'workspace', order: 300,
    resolve: ({ workspaceId, displayTitle }) => ctx.remoteAccess.source('workspace', workspaceId, 'workspace/delete').getSnapshot()
      ? [{ id: 'delete', label: ctx.locale.bind(NS)('delete.workspace'), icon: { key: 'workspace.delete' }, danger: true, separatorBefore: true,
        run: () => { requestWorkspaceDelete(workspaceId, displayTitle) } }] : [],
  }), 'workspace: delete menu action')
  // Archives every unarchived Session of the Workspace regardless of the current
  // list filter; a Host refusal for running work archives none of them.
  const archiveAllSessions = (workspaceId: WorkspaceId): void => {
    uiWorkspace.archiveAllSessions(workspaceId).then((archived) => {
      notify({ kind: 'workspaceSessionsArchived', count: archived.length })
      if (archived.length > 0) ctx.emit('workspace/sessions-archived', archived)
    }).catch((reason: unknown) => {
      // Client plugin bundles do not share error-class identity, so the check goes by name.
      const failure = reason instanceof Error && reason.name === 'WorkspaceArchiveError'
        ? (reason as WorkspaceArchiveError).rpcError
        : undefined
      if (failure?.code === 'workspace/sessions-active') {
        notify({ kind: 'workspaceSessionsActive', count: failure.details.sessions.length })
        return
      }
      console.warn('workspace sessions archive rejected:', reason)
      notify({ kind: 'workspaceSessionsArchiveFailed' })
    })
  }
  ctx.effect(() => ctx.contextMenus.register({
    id: 'workspace.archiveAllSessions', target: 'workspace', order: 250,
    resolve: ({ workspaceId }) => {
      if (!ctx.remoteAccess.source('workspace', workspaceId, 'workspace/archiveAllSessions').getSnapshot()) return []
      const snapshot = workspaces.list.getSnapshot()
      const archived = new Set(snapshot.archivedSessionIds)
      const members = snapshot.items.find(row => row.workspaceId === workspaceId)?.sessionIds ?? []
      return [{ id: 'archiveAllSessions', label: ctx.locale.bind(NS)('menu.archiveAllSessions'),
        icon: { key: 'workspace.archive' }, disabled: members.every(id => archived.has(id)),
        run: () => { archiveAllSessions(workspaceId) } }]
    },
  }), 'workspace: archive sessions menu action')
  ctx.effect(() => ctx.contextMenus.register({
    id: 'workspace.group', target: 'workspace', order: 10,
    observe: ({ workspaceId }) => [
      workspaceGroups.list, ctx.locale,
      ctx.remoteAccess.source('workspace', workspaceId, 'workspaceGroups/moveWorkspace'),
    ],
    resolve: ({ workspaceId }) => {
      if (!ctx.remoteAccess.source('workspace', workspaceId, 'workspaceGroups/moveWorkspace').getSnapshot()) return []
      const layout = workspaceGroups.list.getSnapshot().layout
      const t = ctx.locale.bind(NS)
      const currentGroup = layout.groups.find(group => group.workspaceIds.includes(workspaceId))
      const inUngrouped = layout.ungroupedWorkspaceIds.includes(workspaceId)
      return [{
        id: 'group', label: t('group.moveTo'), children: [
          {
            id: 'ungrouped', label: t('group.noGroup'), disabled: currentGroup === undefined && inUngrouped,
            run: () => workspaceGroups.moveWorkspace(workspaceId, null),
          },
          ...layout.groups.map(group => ({
            id: `group:${group.groupId}`, label: group.title, disabled: currentGroup?.groupId === group.groupId,
            run: () => workspaceGroups.moveWorkspace(workspaceId, group.groupId),
          })),
        ],
      }]
    },
  }), 'workspace: move to group menu')
  ctx.effect(() => ctx.contextMenus.register({
    id: 'workspace.newGroup', target: 'workspace', order: 20,
    observe: ({ workspaceId }) => [
      workspaceGroups.list, ctx.locale,
      ctx.remoteAccess.source('workspace', workspaceId, 'workspaceGroups/moveWorkspace'),
    ],
    resolve: ({ workspaceId }) => ctx.remoteAccess.source('workspace', workspaceId, 'workspaceGroups/moveWorkspace').getSnapshot()
      ? [{
        id: 'newGroup', label: ctx.locale.bind(NS)('group.new'),
        run: async () => {
          const t = ctx.locale.bind(NS)
          const group = await workspaceGroups.create(nextGroupTitle(workspaceGroups.list.getSnapshot().layout.groups, t))
          try {
            await workspaceGroups.moveWorkspace(workspaceId, group.groupId)
          } catch (error) {
            try {
              await workspaceGroups.delete(group.groupId)
            } catch (rollbackError) {
              console.warn('workspace group rollback rejected:', rollbackError)
            }
            setGroupEditTarget(null)
            throw error
          }
          setGroupEditTarget(group.groupId)
        },
      }] : [],
  }), 'workspace: new group menu')
  ctx.effect(() => ctx.contextMenus.register({
    id: 'workspace.newSession', target: 'workspace', order: 30,
    observe: ({ workspaceId }) => [ctx.locale, ctx.remoteAccess.source('workspace', workspaceId, 'session/create')],
    resolve: ({ workspaceId }) => ctx.remoteAccess.source('workspace', workspaceId, 'session/create').getSnapshot()
      ? [{
        id: 'newSession', label: ctx.locale.bind(NS)('actions.newSession'), icon: { key: 'workspace.newSession' },
        run: () => { uiWorkspace.startSession(workspaceId) },
      }] : [],
  }), 'workspace: new session menu')
  const browserInjected = (): WorkspaceGroupsBrowserInjected => ({
    settleWorkspaceAction: () => { workspaceActionRequest.set(null) },
    // Explicit group actions keep their target; unscoped New Session inherits
    // the current Session Workspace before the recent-Workspace fallback.
    startSession: (workspaceId, options) => { uiWorkspace.startSession(workspaceId, options) },
    open: openSession,
    searchSessions,
    searchResultLimit: sessions.searchResultLimit,
    requestSessionRename,
    notifyArchivedNotOpenable: () => { notify({ kind: 'archivedNotOpenable' }) },
    renameWorkspace: async (workspaceId, title) => { await workspaces.rename(workspaceId, title) },
    deleteWorkspace: async (workspaceId) => { await workspaces.delete(workspaceId) },
    insertWorkspaceBefore: async (workspaceId, beforeWorkspaceId) => {
      await workspaces.insertBefore(workspaceId, beforeWorkspaceId)
    },
    unarchiveSession: async (sessionId) => { await uiWorkspace.unarchiveSession(sessionId) },
    createWorkspace: input => workspaces.create(input),
    createGroup: title => workspaceGroups.create(title),
    renameGroup: (groupId, title) => workspaceGroups.rename(groupId, title),
    deleteGroup: groupId => workspaceGroups.delete(groupId),
    moveWorkspaceToGroup: (workspaceId, groupId, beforeWorkspaceId) =>
      workspaceGroups.moveWorkspace(workspaceId, groupId, beforeWorkspaceId),
    moveGroup: (groupId, beforeGroupId) => workspaceGroups.moveGroup(groupId, beforeGroupId),
    openSessionPanel,
    closeSessionPanel,
    setGroupEditTarget,
    setWorkspaceEditTarget,
    notifyGroupFailed: () => { notify({ kind: 'groupFailed' }) },
    notifyWorkspaceRenameFailed: () => { notify({ kind: 'workspaceRenameFailed' }) },
    requestSearch: shortcutControls.search,
    requestAddWorkspace: shortcutControls.add,
    closeAddWorkspace: shortcutControls.closeAdd,
    setDirectoryBusy: shortcutControls.directoryBusy,
    hooks: { workspaceActionRequest, contextMenuOpener: ctx.contextMenus.opener, directoryFlow: browserFlowSource, hostInfo,
      workspaceShortcuts: shortcutControls.state, shortcuts: ctx.shortcuts.catalog,
      workspaceGroups: workspaceGroups.list, sessionPanel, groupEditTarget, workspaceEditTarget },
  })
  const pickerInjected = (directoryFlow: HostObservable<boolean>) => (): WorkspacePickerInjected => ({
    createWorkspace: input => workspaces.create(input),
    hooks: { directoryFlow },
  })
  const panelInjected = (): SessionPanelInjected => ({
    hooks: {
      sessionPanel, openTabs: uiWorkspace.openTabs, sessionRenameTarget: renameRequest,
      contextMenuOpener: ctx.contextMenus.opener, hostInfo,
    },
    closeSessionPanel,
    openSession,
    openTabInBackground: (sessionId) => { uiWorkspace.openTabInBackground(sessionId) },
    startSession: (workspaceId, options) => { uiWorkspace.startSession(workspaceId, options) },
    requestSessionRename,
    settleSessionRename: shortcutControls.closeRename,
    renameSession,
    notifySessionRenameFailed: () => { notify({ kind: 'sessionRenameFailed' }) },
    notifyArchivedNotOpenable: () => { notify({ kind: 'archivedNotOpenable' }) },
  })
  const activeTabsInjected = (): ActiveTabsInjected => ({
    hooks: { workspaceGroups: workspaceGroups.list, openTabs: uiWorkspace.openTabs, shortcuts: ctx.shortcuts.catalog },
    openSession,
    selectSessionSpace,
    closeTab: (sessionId) => { uiWorkspace.closeTab(sessionId) },
    reorderTabs: (nextOrder) => { uiWorkspace.reorderTabs(nextOrder) },
    archiveSession: archiveInjected().archiveSession,
    requestDeleteSession: deleteInjected().requestDeleteSession,
    startSession: (workspaceId) => { uiWorkspace.startSession(workspaceId) },
  })
  ctx.slots.inject('main.tabs', () => ctx.slots.register({
    name: 'main.tabs',
    locale: NS,
    inject: activeTabsInjected,
  }, ActiveTabs))
  ctx.slots.inject('main.sessions', () => ctx.slots.register({
    name: 'main.sessions',
    children: {
      'sidebar.workspaces.session.row.action': { kind: 'list', scope: 'root' },
      'sidebar.session.row.leading': { kind: 'list', scope: 'root', inline: true },
      'sidebar.session.row.trailing': { kind: 'list', scope: 'root', inline: true },
      'sidebar.session.row.hover': { kind: 'list', scope: 'root' },
    },
    locale: NS,
    inject: panelInjected,
  }, SessionPanel))
  // Each registration declares its owned children in the same call; slot
  // injection follows both the owner and declaration HMR lifetimes.
  ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register(
    {
      name: 'sidebar.workspaces',
      children: {
        'sidebar.workspaces.directoryFlow': { kind: 'single', scope: 'root' },
      },
      store: viewStore,
      inject: browserInjected,
      locale: NS,
    },
    WorkspaceGroupsBrowser,
  ))
  ctx.slots.inject('contextMenu.content', () => ctx.slots.register({
    name: 'contextMenu.content', key: 'session',
    children: { 'sidebar.workspaces.session.menu.item': {
      kind: 'list', scope: 'root', inject: { hooks: { menuOpenState: menuOpenStateFactory, shortcuts: ctx.shortcuts.catalog } },
    } },
  }, SessionMenu))
  registerSessionMenus(ctx, {
    ...pinInjected(), ...archiveInjected(), ...deleteInjected(), ...renameInjected(), ...forkInjected(), ...sessionIdInjected(),
    markSession,
  })
  ctx.slots.inject('sidebar.workspaces.session.row.action', function* () {
    yield ctx.slots.register({ name: 'sidebar.workspaces.session.row.action', id: 'pin', order: 100, locale: NS, inject: pinInjected }, PinSessionRowButton)
    yield ctx.slots.register({ name: 'sidebar.workspaces.session.row.action', id: 'archive', order: 200, locale: NS, inject: archiveInjected }, ArchiveSessionRowButton)
    yield ctx.slots.register({ name: 'sidebar.workspaces.session.row.action', id: 'delete', order: 300, locale: NS, inject: deleteInjected }, DeleteSessionRowButton)
  })
  // The surfaces the actions raise live in the frame-wide layer: they must
  // outlive the row menu the action sat in.
  ctx.slots.inject('shell.overlay', function* () {
    yield ctx.slots.register({
      name: 'shell.overlay', id: 'workspace.session-archive', locale: NS, inject: archiveConfirmInjected,
    }, SessionArchiveConfirmDialog)
    yield ctx.slots.register({
      name: 'shell.overlay', id: 'workspace.session-delete', locale: NS, inject: deleteConfirmInjected,
    }, SessionDeleteConfirmDialog)
    yield ctx.slots.register({
      name: 'shell.overlay', id: 'workspace.row-toast', inject: rowToastInjected,
      children: { 'workspace.toast': { kind: 'keyed', scope: 'root' } },
    }, RowActionToast)
  })
  ctx.slots.inject('conversation.hero.workspace', () => ctx.slots.register(
    {
      name: 'conversation.hero.workspace',
      children: { 'conversation.hero.workspace.directoryFlow': { kind: 'single', scope: 'root' } },
      inject: pickerInjected(pickerFlowSource),
      locale: NS,
    },
    WorkspacePicker,
  ))
  // The reusable picker depends on no other declaration, so the definition
  // and its directory-flow hole live for this plugin's lifetime.
  ctx.slots.registerFactory({
    name: 'workspace.picker',
    scope: 'root',
    children: { 'workspace.picker.directoryFlow': { kind: 'single', scope: 'root' } },
    inject: pickerInjected(factoryFlowSource),
    locale: NS,
  }, WorkspacePickerFactory)
}

/**
 * The activity a Host `workspace/session-active` refusal reported, or nothing
 * for any other failure. The class identity check goes by name: client plugin
 * bundles do not share error-class identity.
 */
function activeSessionRefusal(reason: unknown): readonly SessionActivity[] | undefined {
  if (!(reason instanceof Error) || reason.name !== 'WorkspaceArchiveError') return undefined
  const { rpcError } = reason as WorkspaceArchiveError
  return rpcError.code === 'workspace/session-active' ? rpcError.details.activity : undefined
}
