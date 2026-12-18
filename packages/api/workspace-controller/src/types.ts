/**
 * Browser-safe request, result, and state-stream vocabulary for the Workspace
 * and directory-picking Remote namespaces this package owns. The picking seam
 * declares its own listing types, so they are re-exported here rather than
 * restated: a browser consumer reads the very declaration the backend answers.
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { GroupColor, GroupId, SessionActivity, WorkspaceId } from '@deepseek-ai/dsh-workspace/types'

export type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
export type { GroupColor, GroupId } from '@deepseek-ai/dsh-workspace/types'
export { GROUP_TITLE_MAX_LENGTH, SYNTHETIC_GROUP_COLORS } from '@deepseek-ai/dsh-workspace/types'
export type {
  SessionActivity, SessionActivityItem, SessionActivityKind, SessionActivityKindMap,
} from '@deepseek-ai/dsh-workspace/types'
export type { DirectoryEntry, DirectoryListing } from '@deepseek-ai/dsh-host-directory-picker/types'

/** One durable Workspace projected for browser consumers. */
export interface WorkspaceView {
  readonly workspaceId: WorkspaceId
  /** Canonical host directory path. */
  readonly path: string
  /** User-visible title. */
  readonly title: string
  /** Sessions accounted to this Workspace in manual order. */
  readonly sessionIds: readonly SessionId[]
  /** ISO-8601 creation instant. */
  readonly createdAt: string
  /** ISO-8601 last-mutation instant. */
  readonly updatedAt: string
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The requested directory cannot back a Workspace. */
    'workspace/invalid-path': { readonly path: string }
    /** Another Workspace already uses the requested name. */
    'workspace/name-conflict': { readonly name: string }
    /**
     * The Session still has running work — its own turn, a subagent, a
     * background job, or an active schedule — so archiving was refused
     * without a write; `activity` names what must stop first.
     */
    'workspace/session-active': {
      readonly sessionId: SessionId
      readonly activity: readonly SessionActivity[]
    }
    /**
     * At least one of the Workspace's unarchived Sessions still has running
     * work, so archiving its Sessions was refused without a write; `sessions`
     * names every active Session and what must stop first.
     */
    'workspace/sessions-active': {
      readonly workspaceId: WorkspaceId
      readonly sessions: readonly {
        readonly sessionId: SessionId
        readonly activity: readonly SessionActivity[]
      }[]
    }
    /** The Session or its anchor is not in the Workspace's manual order. */
    'workspace/move-invalid': {
      readonly workspaceId: WorkspaceId
      readonly sessionId: SessionId
      readonly beforeSessionId?: SessionId
    }
    /** No durable group carries that identity. */
    'workspace-group/not-found': { readonly groupId: GroupId }
    /** The requested title is blank, longer than 40 code points, or reserved for a synthetic group. */
    'workspace-group/invalid-title': { readonly title: string; readonly maxLength: 40 }
    /** Another durable group already uses the trimmed title. */
    'workspace-group/name-conflict': { readonly title: string }
    /** The Workspace, target group, or anchor cannot satisfy the move. */
    'workspace-group/move-invalid': {
      readonly workspaceId: WorkspaceId
      readonly groupId: GroupId | null
      readonly beforeWorkspaceId?: WorkspaceId
    }
    /** The group or its anchor cannot satisfy the reorder. */
    'workspace-group/group-move-invalid': {
      readonly groupId: GroupId
      readonly beforeGroupId?: GroupId
    }
    /** The verb needs an interaction the composed backend does not serve. */
    'directory-picker/unavailable': { readonly capability: string }
    /** The target is not fully qualified, or the backend cannot list it. */
    'directory-picker/unreadable': { readonly path: string }
    /** A child of that name is already there. */
    'directory-picker/exists': { readonly path: string }
    /** The parent is not fully qualified, the name is not one segment, or creation failed. */
    'directory-picker/create-failed': { readonly path: string }
  }
}

/** Existing directory requested for Workspace adoption. */
export interface WorkspaceCreateRequest {
  readonly path: string
}

/** Created or previously registered Workspace. */
export interface WorkspaceCreateValue {
  readonly workspace: WorkspaceView
  readonly created: boolean
}

/** Workspace title mutation. */
export interface WorkspaceRenameRequest {
  readonly workspaceId: WorkspaceId
  readonly title: string
}

/** Workspace mutation returning the complete changed row. */
export interface WorkspaceValue {
  readonly workspace: WorkspaceView
}

/** Workspace registration deletion. */
export interface WorkspaceDeleteRequest {
  readonly workspaceId: WorkspaceId
}

/** Receipt after one Workspace registration is deleted. */
export interface WorkspaceDeleteValue {
  readonly deleted: true
}

/** DOM-insertBefore-like Workspace order mutation. */
export interface WorkspaceInsertBeforeRequest {
  readonly workspaceId: WorkspaceId
  readonly beforeWorkspaceId?: WorkspaceId
}

/** Complete Workspace registry order after a mutation. */
export interface WorkspaceOrderValue {
  readonly workspaceIds: readonly WorkspaceId[]
}

/** DOM-insertBefore-like Session membership order mutation. */
export interface WorkspaceInsertSessionBeforeRequest {
  readonly workspaceId: WorkspaceId
  readonly sessionId: SessionId
  readonly beforeSessionId?: SessionId
}

/** Session requested for archival from Workspace grouping surfaces. */
export interface WorkspaceArchiveSessionRequest {
  readonly sessionId: SessionId
  /**
   * Stop the Session's running work — its turn, subagent descendants, owned
   * background jobs, and active schedules — instead of refusing the archive
   * as `workspace/session-active`. The stops are requested before the
   * archive write and are not awaited; the response arrives once the archive
   * set is durable.
   */
  readonly stopActivity?: boolean
}

/** Session requested for restoration from the archived Session list. */
export interface WorkspaceUnarchiveSessionRequest {
  readonly sessionId: SessionId
}

/** Complete archived Session set after a mutation. */
export interface WorkspaceArchiveValue {
  readonly archivedSessionIds: readonly SessionId[]
}

/** Workspace whose unarchived Sessions are requested for archival. */
export interface WorkspaceArchiveAllSessionsRequest {
  readonly workspaceId: WorkspaceId
}

/** Archive result for one Workspace's Sessions. */
export interface WorkspaceArchiveAllSessionsValue extends WorkspaceArchiveValue {
  /** Sessions this call archived, in Workspace order; empty when every member was already archived. */
  readonly newlyArchivedSessionIds: readonly SessionId[]
}

/** Session requested for pinning ahead of unpinned Sessions on grouping surfaces. */
export interface WorkspacePinSessionRequest {
  readonly sessionId: SessionId
}

/** Session requested for removal from the pin set. */
export interface WorkspaceUnpinSessionRequest {
  readonly sessionId: SessionId
}

/** Complete pinned Session set after a mutation, most recently pinned first. */
export interface WorkspacePinValue {
  readonly pinnedSessionIds: readonly SessionId[]
}

/** Complete reconnect baseline for Workspace browser state. */
export interface WorkspaceBaseline {
  readonly items: readonly WorkspaceView[]
  readonly archivedSessionIds: readonly SessionId[]
  /** Registry-global pin set, most recently pinned first. */
  readonly pinnedSessionIds: readonly SessionId[]
}

/**
 * One ordered Workspace change after a generation's baseline. `replace`
 * carries the complete state that supersedes everything delivered before it
 * in the generation; it is a change, not a new generation's opening frame.
 */
export type WorkspaceFollowIncrement =
  | { readonly type: 'replace'; readonly value: WorkspaceBaseline }
  | { readonly type: 'upsert'; readonly workspace: WorkspaceView }
  | { readonly type: 'remove'; readonly workspaceId: WorkspaceId }
  | { readonly type: 'order'; readonly workspaceIds: readonly WorkspaceId[] }
  | { readonly type: 'archived'; readonly archivedSessionIds: readonly SessionId[] }
  | { readonly type: 'pinned'; readonly pinnedSessionIds: readonly SessionId[] }

/** Workspace state stream; every generation starts with exactly one baseline. */
export type WorkspaceFollowFrame =
  | { readonly type: 'baseline'; readonly value: WorkspaceBaseline }
  | WorkspaceFollowIncrement

/** One durable group projected for browser consumers. */
export interface WorkspaceGroupView {
  readonly groupId: GroupId
  /** Trimmed title, 1..40 Unicode code points, unique among groups. */
  readonly title: string
  /** Host-assigned color fixed at creation. */
  readonly color: GroupColor
  /** Ordered Workspace members. */
  readonly workspaceIds: readonly WorkspaceId[]
}

/** Complete durable group layout. */
export interface WorkspaceGroupsLayout {
  readonly groups: readonly WorkspaceGroupView[]
  readonly ungroupedWorkspaceIds: readonly WorkspaceId[]
}

/** Workspace group layout stream; every generation starts with exactly one baseline. */
export type WorkspaceGroupsFollowFrame =
  | { readonly type: 'baseline'; readonly value: WorkspaceGroupsLayout }
  | { readonly type: 'layout'; readonly value: WorkspaceGroupsLayout }

/** Group creation request; the host assigns identity and color. */
export interface WorkspaceGroupsCreateRequest {
  readonly title: string
}

/** Created group and the complete resulting layout. */
export interface WorkspaceGroupsCreateValue {
  readonly group: WorkspaceGroupView
  readonly layout: WorkspaceGroupsLayout
}

/** Group title mutation. */
export interface WorkspaceGroupsRenameRequest {
  readonly groupId: GroupId
  readonly title: string
}

/** Renamed group and the complete resulting layout. */
export interface WorkspaceGroupsRenameValue {
  readonly group: WorkspaceGroupView
  readonly layout: WorkspaceGroupsLayout
}

/** Group deletion request. */
export interface WorkspaceGroupsDeleteRequest {
  readonly groupId: GroupId
}

/** Complete layout after deleting a group. */
export interface WorkspaceGroupsDeleteValue {
  readonly layout: WorkspaceGroupsLayout
}

/** Workspace move request within the group layout. */
export interface WorkspaceGroupsMoveWorkspaceRequest {
  readonly workspaceId: WorkspaceId
  /** Target group, or null for the synthetic ungrouped list. */
  readonly groupId: GroupId | null
  /** Optional anchor in the target list; omitted appends. */
  readonly beforeWorkspaceId?: WorkspaceId
}

/** Complete layout after moving a Workspace. */
export interface WorkspaceGroupsMoveWorkspaceValue {
  readonly layout: WorkspaceGroupsLayout
}

/** Group reorder request. */
export interface WorkspaceGroupsMoveGroupRequest {
  readonly groupId: GroupId
  /** Optional anchor group; omitted appends. */
  readonly beforeGroupId?: GroupId
}

/** Complete layout after reordering a group. */
export interface WorkspaceGroupsMoveGroupValue {
  readonly layout: WorkspaceGroupsLayout
}
