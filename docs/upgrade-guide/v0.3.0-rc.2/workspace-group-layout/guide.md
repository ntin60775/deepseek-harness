---
kind: upgrade-guide
description: "The workspace domain gains an additive group layout and the workspaceGroups namespace; old browser-local view settings are ignored, and a rollback may drop the layout."
---

# Workspace groups add a durable layout and the `workspaceGroups` namespace

English | [中文](guide.zh.md)

## Change

The workspace domain now stores an optional group layout in its global state: ordered groups of `{ groupId, title, color, workspaceIds }` and an ordered `ungroupedWorkspaceIds` list. These fields and the new `workspaceGroups` Remote namespace are additive: existing Workspace records, the `workspaceIds` registry order, and `workspace/follow` keep their meaning. An installation that has no stored layout needs no manual migration; it starts with no groups and every registered Workspace in the client's **No group** group.

The web client ignores the old browser-local view settings `dsh.workspace.view.v5` — the grouped, tree, and flat modes, manual Session order, watermarks, and archive filter no longer drive the sidebar or Session lists. The client still reads and writes that record for its archive-filter flag and stored Session order accounts. Old and new clients can share one Host; the old browser view ignores groups, and a new browser view shows every Workspace in No group until the Host layout is written.

An old release does not know the layout fields and can drop them when it writes Workspace state. Staying on that release, or deleting its Workspace registration, also loses group layout updates. When the new release returns, a missing layout is derived from registry order: every Workspace appears in **No group**. A stored layout that diverges from the registry is repaired rather than rejected: unknown and duplicate Workspace ids are removed, missing registered Workspaces are appended to the ungrouped list in registry order, and existing groups, their order, and empty groups remain. Groups and colors that survived in storage keep their identity; changes made during the rollback are not reflected in the repaired layout beyond that reconciliation.

## Migration

1. Start the release with the new `workspaceGroups` namespace. No file, key, or command needs editing; existing Workspaces and Sessions are unchanged.
2. Open the web client. Confirm that every Workspace appears under **No group** and that the old view options are gone.
3. Create groups, rename them, and move Workspaces through the sidebar; the layout is saved on the Host and appears in another browser on the same Host.
4. If you roll back and return to the new release, expect every Workspace to be in **No group** again unless its stored layout survived. Confirm that the Workspace and Session records themselves are still present; the layout repair keeps registered Workspaces and logs a warning when it removes unknown ids.
