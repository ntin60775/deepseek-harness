/** Test-owned Workspace groups face: layout observable plus recorded commands. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  GroupId, IWorkspaceGroups, WorkspaceGroupValue, WorkspaceGroupsSnapshot, WorkspaceId,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { Stabilizer } from './fixtures.ts'

/** Callable command names on the production Workspace groups service face. */
type GroupsAction = {
  [Key in keyof IWorkspaceGroups]: IWorkspaceGroups[Key] extends (...args: never[]) => unknown ? Key : never
}[keyof IWorkspaceGroups]

/** Test replacement retaining one command's parameters and result. */
type GroupsStub<Key extends GroupsAction> = (
  ...args: Parameters<IWorkspaceGroups[Key]>
) => ReturnType<IWorkspaceGroups[Key]>

const COLORS = ['#e08b46', '#4fb3a5', '#6b9ff0', '#b07cf0', '#4ea86b', '#e0729a', '#e6c15a', '#52b8d8'] as const

/** Mutable draft shape of the layout for test-owned updates. */
export interface MutableWorkspaceGroupsLayout {
  groups: { groupId: GroupId; title: string; color: WorkspaceGroupValue['color']; workspaceIds: WorkspaceId[] }[]
  ungroupedWorkspaceIds: WorkspaceId[]
}

/**
 * Workspace groups test double. Implements the production `IWorkspaceGroups`
 * face features receive as `ctx.workspaceGroups`.
 */
export class TestWorkspaceGroups implements IWorkspaceGroups {
  /** The injected layout snapshot source. */
  readonly list: SnapshotStore<WorkspaceGroupsSnapshot>
  /** Calls observed on the action face, newest last. */
  readonly calls: { method: string; args: unknown[] }[] = []
  private readonly stubs = new Map<GroupsAction, (...args: unknown[]) => unknown>()

  /** @param stabilize - the owning runtime's act wrapper. */
  constructor(private readonly stabilize: Stabilizer) {
    this.list = createSnapshotStore<WorkspaceGroupsSnapshot>({
      layout: { groups: [], ungroupedWorkspaceIds: [] },
      state: 'idle',
      phase: 'ready',
      error: null,
    })
  }

  /**
   * Update the layout through an immer draft.
   * @param mutate - draft mutator.
   */
  async update(mutate: (draft: MutableWorkspaceGroupsLayout) => void): Promise<void> {
    await this.stabilize(() => { this.list.update((draft) => { mutate(draft.layout as MutableWorkspaceGroupsLayout) }) })
  }

  /**
   * Replace one command's behavior; the call is still recorded.
   * @param method - command name.
   * @param impl - replacement behavior.
   */
  stub<Key extends GroupsAction>(method: Key, impl: GroupsStub<Key>): void {
    this.stubs.set(method, impl as (...args: unknown[]) => unknown)
  }

  /**
   * Create a group (recorded). The default appends a group with the next palette color.
   * @param title - proposed title.
   * @returns the created group.
   */
  async create(title: string): Promise<WorkspaceGroupValue> {
    this.calls.push({ method: 'create', args: [title] })
    const stub = this.stubs.get('create')
    if (stub !== undefined) return await (stub(title) as Promise<WorkspaceGroupValue>)
    const state = this.list.getSnapshot().layout as MutableWorkspaceGroupsLayout
    const group = {
      groupId: `group-${state.groups.length + 1}` as GroupId,
      title,
      color: COLORS.at(state.groups.length % COLORS.length) ?? '#e08b46',
      workspaceIds: [],
    }
    await this.update((layout) => { layout.groups.push(group) })
    return group
  }

  /**
   * Rename a group (recorded). The default updates its title in the layout.
   * @param groupId - target group.
   * @param title - new title.
   * @returns the renamed group.
   */
  async rename(groupId: GroupId, title: string): Promise<WorkspaceGroupValue> {
    this.calls.push({ method: 'rename', args: [groupId, title] })
    const stub = this.stubs.get('rename')
    if (stub !== undefined) return await (stub(groupId, title) as Promise<WorkspaceGroupValue>)
    await this.update((layout) => {
      const group = layout.groups.find(item => item.groupId === groupId)
      if (group !== undefined) group.title = title
    })
    const group = this.list.getSnapshot().layout.groups.find(item => item.groupId === groupId)
    return group ?? { groupId, title, color: COLORS[0], workspaceIds: [] }
  }

  /**
   * Delete a group (recorded). The default removes it and appends its members to ungrouped.
   * @param groupId - target group.
   */
  async delete(groupId: GroupId): Promise<void> {
    this.calls.push({ method: 'delete', args: [groupId] })
    const stub = this.stubs.get('delete')
    if (stub !== undefined) {
      await (stub(groupId) as Promise<void>)
      return
    }
    await this.update((layout) => {
      const group = layout.groups.find(item => item.groupId === groupId)
      if (group === undefined) return
      layout.groups = layout.groups.filter(item => item.groupId !== groupId)
      layout.ungroupedWorkspaceIds = [...layout.ungroupedWorkspaceIds, ...group.workspaceIds]
    })
  }

  /**
   * Move one Workspace (recorded). The default applies the move in the layout.
   * @param workspaceId - moved Workspace.
   * @param groupId - target group, or null for ungrouped.
   * @param beforeWorkspaceId - optional anchor.
   */
  async moveWorkspace(workspaceId: WorkspaceId, groupId: GroupId | null, beforeWorkspaceId?: WorkspaceId): Promise<void> {
    this.calls.push({ method: 'moveWorkspace', args: [workspaceId, groupId, beforeWorkspaceId] })
    const stub = this.stubs.get('moveWorkspace')
    if (stub !== undefined) {
      await (stub(workspaceId, groupId, beforeWorkspaceId) as Promise<void>)
      return
    }
    await this.update((layout) => {
      const removeFrom = (list: WorkspaceId[]): WorkspaceId[] => list.filter(id => id !== workspaceId)
      layout.groups = layout.groups.map(group => ({ ...group, workspaceIds: removeFrom([...group.workspaceIds]) }))
      layout.ungroupedWorkspaceIds = removeFrom([...layout.ungroupedWorkspaceIds])
      const target = groupId === null
        ? layout.ungroupedWorkspaceIds
        : layout.groups.find(group => group.groupId === groupId)?.workspaceIds
      if (target === undefined) return
      const at = beforeWorkspaceId === undefined ? target.length : target.indexOf(beforeWorkspaceId)
      if (at === -1) target.push(workspaceId)
      else target.splice(at, 0, workspaceId)
    })
  }

  /**
   * Reorder a group (recorded). The default applies the order in the layout.
   * @param groupId - moved group.
   * @param beforeGroupId - optional anchor group.
   */
  async moveGroup(groupId: GroupId, beforeGroupId?: GroupId): Promise<void> {
    this.calls.push({ method: 'moveGroup', args: [groupId, beforeGroupId] })
    const stub = this.stubs.get('moveGroup')
    if (stub !== undefined) {
      await (stub(groupId, beforeGroupId) as Promise<void>)
      return
    }
    await this.update((layout) => {
      const group = layout.groups.find(item => item.groupId === groupId)
      if (group === undefined) return
      const without = layout.groups.filter(item => item.groupId !== groupId)
      const at = beforeGroupId === undefined ? without.length : without.findIndex(item => item.groupId === beforeGroupId)
      const index = at === -1 ? without.length : at
      layout.groups = [...without.slice(0, index), group, ...without.slice(index)]
    })
  }
}
