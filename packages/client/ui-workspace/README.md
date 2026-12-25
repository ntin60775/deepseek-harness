---
description: "Shared Workspace surfaces for the dsh web client: the grouped Workspace sidebar, the left session panel, the open-session tab strip, the slot-composed Session row actions, and directory picking."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-workspace

English | [中文](README.zh.md)

Desktop product events use the optional [product analytics service](../product-analytics/README.md); ordinary Web interactions are excluded.

## Summary

This package composes the web client's Workspace surfaces: the `sidebar.workspaces` group browser, left `main.sessions` session panel, `main.tabs` open-session tab strip, hero Workspace picker, and synthetic No group and Ungrouped groups. Selecting a Workspace opens its session panel with search, new Session, archive toggle, inline rename, and always-visible row actions. Open Sessions appear as tab cards above every main panel page and stay open until closed; Session row actions stay visible, and plugins can add row action buttons and Session menu entries. Pending interactions show warning dots, hidden-origin Sessions stay hidden, and adding a Workspace requires a composed directory picker.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Use the sidebar to organize Workspaces into colored groups and browse their Sessions, the session panel to open and manage a space's Sessions, and the open-session tab strip to switch among open Sessions. Use the picker in the Session Intent hero to choose a Workspace for a new Session. **Search workspaces** appears above the list when the picker has at least two Workspaces. Opening with a mouse or keyboard focuses the field. On touch, tap the field to search. Every search term must match the displayed name or directory path. Names also match fuzzily from word starts. Search ignores case, character width, and diacritics. Results rank name prefixes, name substrings, fuzzy names, then path substrings. Press Enter in the field to choose the first available result. Delete the search text to restore the full list. Escape closes the picker even when the field has text. The next opening starts with an empty query. The list shows up to six rows at once and scrolls to show the rest. **Add workspace** stays below the list when available. Picker entries that share a name also show the shortest trailing path that tells each apart, and hovering one shows its full path.

### Groups and Workspaces in the sidebar

The sidebar lists the durable groups from `workspaceGroups` in their stored order, followed by the synthetic **No group** group with registered Workspaces outside every group, then **Ungrouped** with visible Sessions that belong to no Workspace. A real group header shows its color, collapse control, member count, drag handle, delete control, and title; double-clicking the title or choosing Rename edits it inline. Groups drag to reorder, empty groups stay until deleted, and deleting a group appends its Workspaces to the end of No group in their prior order. The synthetic groups cannot be renamed, reordered, or deleted; No group's header only collapses it. A Workspace card shows the Workspace title, a spinning activity indicator (without a number) when at least one visible Session is running or awaiting input, the count of its non-archived visible Sessions with a count tooltip, and its More menu. Selecting the card or pressing Enter or Space opens its session panel without selecting a Session; Workspaces drag between groups and within a group with an insertion marker. The card menu and the right-click context menu offer move to group, new group, new session, rename, directory reveal where `ui-open-in-app` contributes it, and delete, as access permits; New group creates the group with the client-generated temporary name New group or New group N and opens inline rename. The section header offers Session search, Add workspace, and New group. Adding a Workspace runs the directory flow and registers the picked directory through `workspace/create`, appended to the end of No group. Group commands fail with a localized notice and leave the layout unchanged.

### The session panel

Choosing a Workspace card or the Ungrouped header opens the left session panel over the main area without selecting a Session; the main Session, active tab, and open tab list stay unchanged. In narrow layouts, where the sidebar is a drawer, opening the panel closes that drawer so the panel stays visible. A row is selected only when it is the active tab: the main Session is an open tab and is not origin-hidden. Clicking a row opens or activates that Session's tab; middle click or `Ctrl`/`Cmd`+click on a row opens that Session's tab in the background at the end of the open list without changing the main Session or active tab; search results, New session, and startup restoration use the same open path. The panel header shows the space title, the count of the space's non-archived visible Sessions (or archive count in archive view), a name search, New session (not for Ungrouped), and close; a press outside the panel or the close button hides it. Sessions sort active first, then pinned rows before other rows within each partition, then newest update time; rows without a stored title show the localized Untitled label. The Archive N button switches to the space's archived Sessions and Back to sessions returns; Ungrouped has its own archive toggle for archived Sessions with no Workspace. Archived Sessions stay out of ordinary lists, open tabs, and search. Session and Workspace rename edit inline: Enter or blur commits through `session/rename` or `workspace/rename`, Escape cancels, an empty or unchanged value writes nothing, and a Host failure keeps the old title with a localized notice. Deleting a Workspace or Session keeps its existing confirmation, including the stop-and-archive dialog. A new Session opens or reuses the space's blank Session through the existing flow; Ungrouped has no new-session button.

### The open-session tab strip

The `main.tabs` slot always renders the open-session tab strip above the main panel, including in Conversation and on plugin and task pages. The frame places the strip in its first grid row over columns `2 / -1`, so the strip spans from the left sidebar track to the window's right edge and every right panel starts below it. The strip is 60px high with 2px top and bottom padding regardless of tab count, including zero tabs. Before the Session catalog reaches `ready` it shows an empty 60px surface; once ready with zero open tabs it shows the localized empty caption (`tab.empty`, "No open sessions" in English).

`uiWorkspace` owns the ordered list of open Session ids and persists it in `localStorage` under `dsh.sessionTabs.v1` as a JSON array of strings; an invalid shape reads as an empty list, and automatic list changes are neither cleared nor rewritten before both the Session catalog and Workspace list reach `ready`. Once both are ready, unknown, archived, and origin-hidden (`subagent`, `side`, `mission`; `rewind` stays visible) ids drop while valid tabs keep their order. A visible Session shown in the main area gains a tab in the default first-open order; reopening it activates its tab without moving it, and activity, `updatedAt`, pin, and reading changes never reorder tabs. Dragging a card's main button reorders the list: `reorderTabs` accepts only the current open id set with the same length, updates the list, and immediately writes `dsh.sessionTabs.v1` even before catalogs are ready, so startup reconciliation keeps the manual order. Middle click or `Ctrl`/`Cmd`+click on a session-panel row opens that Session's tab at the end in the background without changing the main Session or active tab; opening an already open Session appends nothing. When main area shows a hidden-origin Session, no tab is active and the other open tabs stay. Closing the last tab clears the main Session into an empty state that lasts only until reload: startup with an empty saved selection still opens a blank Session, which gains its tab by the ordinary rule.

Each tab card is 220×55px with two lines and a 1.5px group-colored border (`#6e6e76` for a Workspace in No group, `#8f7f6a` for Ungrouped). The first line holds a 10px status dot and the Session title clipped by `MarqueeText` with `useHoverMarquee`; the dot uses the theme warning color for waiting, business color for running, success color for unread completion on an inactive tab, and neutral idle color for idle, with no status pill, and the full status labels stay in the tooltip (`status.unread` for unread completion). The second line holds the owning space title (`group.loose` for a Session without a Workspace) and the updated-relative label. Inactive cards are dimmed; the active card follows `mainView` retention of the main Session without ancestor-row mapping and gets a lighter fill, a white title in dark themes, and a bottom line mixing 55% group color with 45% white in dark themes or 45% black in light themes (`light-dark()`).

The main selection button (`data-tab-main`) holds both text lines. The close button (`data-tab-close`, `tab.close`) is a separate control positioned at the top right over the first line. A non-blank card also renders a separate action container (`data-tab-actions`) at the bottom right over the second line for archive, delete, and the session menu `⋯`; archive requires `workspace/archiveSession` access, delete requires `session/delete` access and uses the danger color, and the menu button comes from `contextMenu.button` with the same opener as the card's right-click menu. A blank card renders only the close button; a card with no permitted action renders no empty action container. The action container is hidden at rest, becomes visible on hover or `:focus-within`, hides the time tail, and gives the second line a 68px end inset that leaves at least 130px for the space title. Archive and delete call the same shared callbacks and confirmations as the session panel and never call `closeTab`; a failed archive shows the `toast.archiveFailed` warning and keeps the tab open.

Clicking a tab card's main button opens its space and Session, returns the main area to Conversation, and does not open the session panel. Dragging a card's main button moves the card past its neighbors with local transforms and saves the new order on release; a press on the close button or action container never starts a drag, and Escape, pointer cancel, window blur, or an external open-tab change cancels the drag without saving. The localized close button (`tab.close`) and middle mouse click close only that open tab without archiving or deleting the Session: closing an active tab activates its right neighbor, then its left neighbor, and clears the main Session when none remain. Batch archive or deletion chooses the neighbor once after applying the whole batch. The strip scrolls horizontally with a hidden scrollbar, scrolls the active tab into view, and supports ArrowLeft, ArrowRight, Home, End, Enter, and Space on the tab buttons. The scrolling `.tabs` container is paged by edge arrows (`tab.scrollLeft`, `tab.scrollRight`) that render only when more content lies in that direction, by a vertical wheel converted to horizontal travel, and by the all-tabs menu (`tab.menu`) that lists every open tab in current order and activates a selection; the fixed right block sits outside the scrolling container and also holds the New Session button (`tab.new`) that starts a blank Session through the shared new-session path.

Tab switching and closing use shortcuts with defaults for all six `ShortcutProfile` keys, including `web:linux`, and the user can reassign them in the keyboard reference. `Mod+Alt+1` … `Mod+Alt+9` activate the open tab at that position; `Mod+Alt+]` and `Mod+Alt+[` cycle to the next and previous open tab with wrapping; `Mod+Alt+Shift+W` closes the active open tab without archiving or deleting its Session. The commands work in page and editable input regions on every profile; they pass through in terminals on all Web profiles and Linux Desktop, while Windows and macOS Desktop keep their existing binding priority. The first nine open tabs show their live `session.tab1` … `session.tab9` binding from the shortcut catalog in the all-tabs menu and in the card tooltip; a missing command or an empty key list adds no hint.

### Search

The search shortcut expands a closed sidebar before focusing the sidebar search field. Sidebar search matches Session titles locally and asks the Host for ranked content matches through `session/search` after a 250 ms pause; each new query aborts the preceding request. Local title matches lead in layout order, content-only matches follow the Host order, a duplicated row takes the Host snippet, results stop at 20, and the list never includes blank, archived, or origin-hidden Sessions. A failed content search keeps the title matches visible and shows a localized notice. Choosing a result opens its space and Session, and a search result replaces the group list while the query is non-blank. The Host content search requires a mounted `session-query` plugin.

### Managing sessions

Every non-blank Session row in the panel shows its action strip on the lower line at all times: the More menu trigger, Pin/Unpin, Archive/Unarchive, and Delete, in slot order following `useSessionAccess`. The action strip is the `sidebar.workspaces.session.row.action` slot list, so client plugins can contribute buttons. Blank Sessions show no actions. Opening a row activates its Session; the More trigger and the right-click context menu target that captured row. The Session menu keeps pin/unpin, rename, mark read/unread, fork, copy Session ID, archive/restore, delete, and plugin entries through the shared `session` context-menu target. Copy Session ID copies directly, shows the global toast, and never loads history. Fork uses the existing fork rules, offers the migration notice when the Host requires it, and places the child by the panel sort as an ordinary Session. Archive commits without confirmation for a quiet Session and retains the Session's account position; running work causes the Host refusal, and the stop-and-archive dialog lists that work by family — the turn in progress, running subagents, background jobs, scheduled reminders — and offers to stop it and archive. Delete permanently removes the Session's log, account slot, archive entry, and pin; a confirmation names the Session and stays open on failure, and running work offers Stop and delete. Deleted logs cannot be restored, and forked children, subagent Sessions, and stored attachments are not cascaded.

**Mark as read / Mark as unread** in each Session menu saves shared reading state on the Host; archived Sessions read as read and offer neither. Unread reminders survive browser reloads while the Host runs, and reset on Host restart or plugin reload, appear alongside live activity, and do not imply successful completion. Window focus confirms natural unread content. Manual unread stays until the main view switches to the Session or an explicit read mark arrives, and automatic confirmation always waits for the content to arrive. See [Session status](../ui-session-status/README.md) for synchronization and lifetime limits.

Session update times use the tertiary label color, including on archived rows. A Session title wider than its row is clipped with an ellipsis at rest. Hovering the row scrolls the title to its far edge — the incremented title of a fork, for example — and reveals it without the ellipsis; leaving the row returns the title to its start.

The keyboard reference exposes New Session, Search sessions, Add workspace, Rename session, Fork session, Archive session, Toggle read/unread, and the twelve open-tab commands (`session.tab1` … `session.tab9`, next, previous, and close). Desktop defaults use the platform's primary modifier, with Mod+K for search; Windows and macOS Web use the [shortcut service’s platform defaults](../shortcuts/README.md); Linux Web leaves these commands unbound until configured. Button tooltips and Session row menus display the effective bindings. Clicking a menu item targets that row; pressing its shortcut targets the main Session. Desktop and Windows/macOS Web rename use Mod+Alt+G, leaving Mod+Shift+R to browser reload. The navigation drawer allows these commands; other dialogs follow the command’s modal restrictions. Rename requires a nonblank main Conversation with no other modal obscuring it. Other Windows and macOS Desktop bindings also execute from terminal input and modal dialogs; other environments follow the command's region and modal restrictions. Search and rename requests belong to this package; input drafts remain in the browser. The directory picker rejects another open while selection or Workspace adoption is pending. Fork captures the retained main-view Session, for which navigation has requested history opening, and keeps automatic migration. It uses the row action's Host operation to select its last completed turn, without loading older Client history. Missing or blank Sessions are unavailable; the Host rejects a source with no completed turn. A rejected shortcut fork preserves the current selection, displays a localized notification, and can be retried; unexpected failures also retain diagnostic logging. Its notification shares the frame-wide Workspace notice channel: only the latest notice remains visible, and removing the browsing region does not dismiss it.

Toggle read/unread uses Command+Shift+U on macOS and Control+Shift+U on Windows in both Desktop and Web. Linux leaves it unbound for customization. It targets the nonblank main Conversation, requires synchronized reading state and permission, and does not run behind another main panel or a modal. Menu actions target their own row. Successful and stale reading changes remain silent; only a failed write raises a toast.

### Pending interactions

Session rows render the runtime's live `pendingInteraction` classification: approvals report **Waiting for approval**, plan reviews report **Plan awaiting review**, and ordinary questions report **Waiting for answer**. A row shows a primary state dot and a compact status pill for running or the pending interaction; the hover card lists every status label and the relative time. Pending interaction takes precedence over running and unread reminders. A failed turn uses a red reminder; other ended turns, including cancellation, use green. Opening the Session or marking it read clears either reminder. Marking a Session unread preserves its title weight and any pending-interaction dot. Idle rows have no state dot. The leading seat renders only while the row's primary status is idle, so an occupant there never appears beside the row's own status dot. An archived row keeps that cell blank: it shows neither a status dot nor the seat, and its live status appears on the hover card only.

### Active Schedule markers

Session rows show a clock mark when the Session has active scheduled tasks. It is an occupant of the row's `sidebar.session.row.leading` seat, so it renders only on a row whose primary status is idle and never beside the row's own status dot; an archived row keeps that cell blank, and a search result has no leading seat and shows no mark. It is not a button, has no tab stop, and a press on its area does not open the row. The mark's own read and the meaning of its active-task condition belong to [ui-schedule](../ui-schedule/README.md).

Workspace cards and Session rows share the declared `workspace` and `session` context-menu targets between right-click and the More button. Rename edits inline, and Delete opens the existing confirmation dialog after rechecking Workspace existence and access; native directory reveal is contributed by [ui-open-in-app](../ui-open-in-app/README.md). The Workspace menu remains available for native and plugin actions when mutation permissions are absent. Opening it changes neither collapse nor Session selection. Session rows share their action contributions between right-click and the ellipsis trigger through [ui-context-menu](../ui-context-menu/README.md). The captured Session stays the target without changing selection; `sidebar.workspaces.session.menu.item` remains the component extension position. The shipped groups are Pin, Rename, Fork; Copy session ID and the optional native directory reveal; then Archive, with separators before Copy session ID and Archive. The Session Header's More menu also offers Copy session ID after the export actions; both entries copy the same id and show the same feedback.

-----

`ctx.uiWorkspace.openSession(target)` synchronously replaces the owned `mainView` reference and returns the main area to Conversation without waiting for `reference.ready`, so history loading renders inside the selected Session view. The target may be a known Session id or a durable direct-parent subagent address; an explicit address does not require a preloaded parent catalog. `openWorkspace(id, beforeOpen?, options?)` opens a Workspace blank only if no later navigation has superseded the request; New Session opens the same blank as Workspace reopening, so it returns to that blank's unsent draft. `forkSession(id, onCreated?, options?)` creates the child without navigating or superseding a pending navigation; `allowMigration` carries the caller's migration permission, and `atSeq` selects an exact inclusive cut. The optional synchronous preparation callback runs after the target is retained and only for a current Workspace request, so superseded requests do not move composer drafts. Navigation or owner disposal suppresses the late UI commit, not the underlying Session creation.

The `mainView` reference retains the `conversation` facet. When the main view leaves a non-blank, unarchived Session, navigation first retains it as a `recentViews` reference without facets, so its history stays loaded and returning to it needs no history request, while Conversation assembly stops until it is shown again. A recent view that is running, awaits the user, or has an unread completion is always kept and does not count; up to `recentViewLimit` other recent views, 10 by default, are kept besides the main-view Session. `recentViewLimit` is a volatile field of the plugin's Host `Config`, set in its `cordis.yml` row and synced to the browser through [Client Modules](../modules/README.md#synced-plugin-configuration); a change takes effect without a page reload, releasing or keeping recent views by the new limit, and Sessions already released do not return. Until the browser receives a value, every counted recent view is kept. Beyond that the least recently left unpinned recent view is released first, then the least recently left pinned one; a released recent view returns only when the main view leaves that Session again. Returning a Session to the main view, removing or archiving it, or disposing the plugin releases its recent view.

Workspace cards and Session rows derive their affordances from the browser root's access Hooks: `useWorkspaceAccess` gates Workspace rename and the panel's new-session action, while `useSessionAccess` gates a Session row's rename, pin/unpin, archive/unarchive, and delete actions. The tab card's archive and delete controls use the same Session access Hooks. Context-menu entries and group controls check their access sources directly, including Workspace deletion, Workspace and group moves, fork, and mark read/unread. A refused verb is not rendered, while every Host request remains authoritative. Search results exclude archived Sessions, so they offer no restore action. The Ungrouped header offers no New Session. Startup restoration retains its main reference without changing the selected panel or cancelling a later navigation. Archiving the main Session removes its open tab and activates a surviving neighbor, releasing its main reference and clearing the main selection when no open tab remains. Selection failure leaves a global panel visible.

Navigation and startup restoration obtain the selected Session's projections from its `follow`; neither issues a separate projection refresh for that Session or its parent, except that restoring a saved blank first reloads that Session's projections, because listed values are cached hints that can lag its log after an unclean Host exit.

New Session, Workspace reopening, and explicit draft preparation name the first eligible blank in catalog order. A request that names a preset skips a blank whose listed preset is a different one, so a preset flow such as the creator entry does not take over another preset's draft; a request without a preset may name any eligible blank, which the Host switches to its default. A reused blank may keep the preset composition it was created with. Startup restoration names the saved blank. The Host reuses the named blank under the requested preset, or under its default when the request names none, and creates another Session when the blank has started, left the Workspace, or is held by another writer; navigation opens the returned Session without trying other blanks. `startSession` with draft options, `openWorkspace`, and `connectWorkspace` accept `{ agentPreset }` for a flow that knows its preset before it starts, such as the creator entry; a connection joins the latest in-flight connection to its Workspace only when both request the same preset, so the latest request always reaches the Host. Startup restoration passes the preset the saved blank's log recorded, so the draft keeps that preset; when the Host reports the preset as missing (`agent-preset/not-found`) or failing to activate (`agent-preset/invalid`), restoration asks again without a preset and the draft continues under the Host default. Other failures abort the request: an explicit New Session or hero Workspace pick shows the failure as a transient notice quoting the Host's code and message (for example a preset that fails to mount) or, for a failure that is not a Host refusal, that failure's own message; a request a later navigation or owner disposal superseded raises no notice, and startup restoration reports only to the console. Released blanks retain their slash-command state when reused. Later navigation cancels a pending startup selection and prevents failed restoration from retrying on later catalog updates.

Once both Workspace and Session startup baselines are ready, an empty installation calls `workspaces.initializeDefault` and creates or reuses its blank Session. The composer becomes editable when that Session is selected; no message is submitted automatically. Later navigation or owner disposal prevents startup from selecting its result. Ineligible first use leaves the folder picker available without an error. Default Workspace creation failure shows a transient notice directing the user to Choose workspace, and is not retried until the next startup. Session creation failures use the ordinary restoration error handling. The registered Workspace remains available if Session creation or later submission fails.

The first-use directory name and its stored title are fixed, so neither follows the reader's language: `workspaces.initializeDefault` carries no names, and one installation keeps one on-disk path and one stored title across language switches. A Workspace still carrying that automatic title is labeled with the localized default name wherever this package shows it — sidebar cards and their hover card, search result meta, the hero picker menu, the session panel title, the open-session tab strip, the inline rename field, and the delete dialog — through the controller's `workspaceDisplayTitle`. Inline rename starts from the displayed title, so confirming an unchanged automatic title writes the localized default as the stored title.

The package injects the Client `remoteAccess` service and provides the root standard Hook `useWorkspaceAccess(workspaceId, action)`, which answers whether the current Peer may call `action` on one Workspace resource, and `ctx.uiWorkspace.whenAccess(workspaceId, action, callback)`, which keeps the callback's effects installed while that answer is true, with the semantics of `ctx.remoteAccess.whenAccess`; snapshot semantics belong to [`dsh-api-remote-access`](../../api/remote-access/README.md#client-face).

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The package is one composition. `apply` uses `slots.inject()` for slots declared by other plugins: it registers for each declaration lifetime and re-registers after a declaring slot is restored. The browser entry registers `WorkspaceGroupsBrowser` into `sidebar.workspaces`, `SessionPanel` into `main.sessions`, `ActiveTabs` into `main.tabs`, `WorkspacePicker` into `conversation.hero.workspace`, a context-menu adapter for the `session` target, and the package's `sidebar.workspaces.session.row.action` entries.

`SessionPanel` fills the left overlay and declares the Session row action list and the three ambient row seats `sidebar.session.row.leading`, `sidebar.session.row.trailing`, and `sidebar.session.row.hover`. All receive only the row's Session identity, which occupants use to address their own data without creating a Session binding. A Session-scoped seat would activate and retain every listed Session. The leading seat occupies the status cell only while the row's primary status is idle and leaves archived rows blank. The trailing seat accepts non-interactive icons in ascending `order`, after the time label and before the pin marker. Blank rows omit the trailing seat; an empty seat adds no spacing. The hover seat mounts only while the row's hover card is open.

`WorkspaceGroupsBrowser` reads the layout from `ctx.workspaceGroups`, the Workspace rows from `ctx.workspaces`, and the Session catalog from `ctx.sessions`, and calls the group commands through `ctx.workspaceGroups`. It renders durable groups, their Workspace cards, No group, and Ungrouped; group and card drags call `moveGroup` and `moveWorkspace`. Group rename and delete, Workspace rename and delete, and the directory flow keep their existing Host commands and access checks. `SessionPanel` derives its visible rows from the selected Workspace's `sessionIds` via `workspaceSessionSummaries`, or from `orphanSessionSummaries` for Ungrouped, sorts active rows first, then pinned rows, then update time, and filters its local name search over those rows. Archived rows come from the archive set through the matching archived helpers and never enter normal lists. `ActiveTabs` maps `uiWorkspace.openTabs` through `openTabEntries` against the Session catalog and Workspaces without sorting by activity or update time, and finds the active tab from `mainView` retention.

The session row's status derives from the runtime status table: pending interaction first, then the row's own or descendants' running activity, then unread completion, then idle. A visible ordinary row shows the shared ongoing loader from running direct children in its loaded parent catalog, never from summary lineage. Child activity uses the latest UI status, falling back to the Session summary until that status is known. The sidebar and panel hide durable summaries with `origin: 'subagent'`, `origin: 'side'`, or `origin: 'mission'`; `rewind` stays visible. When the main view shows a hidden-origin Session, the panel selects no row because that Session carries no active tab.

Client callers can pass `prompt`, `whenDraftExists`, and `clearPreviousDraft` in the second argument to `uiWorkspace.startSession`. A prompt is plain text; structured drafts are handled internally during restoration and Workspace transfer. An empty draft adopts the prompt. When the target already has text or attachments, `whenDraftExists: 'keep'` (the default) preserves them, `'replace'` replaces only the target Session's text and inline references with the prompt or clears them without one, and `'append'` adds the prompt as new paragraphs after the existing text; attachments stay in every case. `clearPreviousDraft: true` acts as `'replace'` only when `whenDraftExists` is omitted. Option values are captured before asynchronous creation and applied to the exact retained binding before navigation commits. Superseded navigation does not write content; a submission-blocked input refuses preparation and keeps the previous selection. Calls with or without options open the blank Session chosen as described above, so New Session returns to its unsent draft. [ui-conversation](../ui-conversation/README.md) describes the input owner's draft persistence and restoration flow.

### The directory-flow hole

Each registration declares a **directory-flow child hole** (`single` kind: `conversation.hero.workspace.directoryFlow` / `sidebar.workspaces.directoryFlow`), and the `workspace.picker` Factory declares `workspace.picker.directoryFlow`; the composed picker package's client half fills all three with its picking interaction — the `-native` backend's renderless OS-chooser driver, an in-app browsing dialog under a `-browse` composition. The flat **Add workspace...** action renders only while the surface's hole is occupied; an empty hole means the composition has no picking affordance. The sidebar Add workspace action preserves an existing blank Session and its draft. This package owns the trigger and the adoption: the occupant reports one picked path per open through the hole's owner conversation (`open`/`busy`/`onPicked`/`onCancel`/`onError`), and the owner adopts it through the object layer, selecting the committed Workspace only after its list projection has refreshed.

### The reusable Workspace picker

Another plugin renders the hero's Workspace picker through the root-scoped `workspace.picker` Component Factory instead of importing this package's component. Its caller input, the type `WorkspacePickerInput` from `ui-workspace/client`, is the hero's owner props: `open`, `anchorRef`, `selectedId`, `onPick`, and `onClose`. The caller owns the anchor control, the open state, and what a pick means, and closes the menu in `onPick`. An occurrence lists the existing Workspaces and, while a directory-picker package occupies `workspace.picker.directoryFlow`, **Add workspace...**, which runs that flow, calls `workspaces.create({ path })`, and passes the new Workspace id to `onPick`; adoption failures stay in this package's folder-error dialog. The definition and its hole are registered directly in `apply`, because they depend on no other declaration, and leave with this plugin.

A caller needs only the standard `renderFactorySlot` prop that every registered component receives and the type-only `ui-workspace/client` import that loads the Factory declaration; its own registration declares nothing for the call. Without ui-workspace the call renders its optional `fallback`. The menu portals to the document body and positions against `anchorRef`, above a primitives `Modal`, so an occurrence may render inside the caller's dialog.

```tsx
import { useRef, useState } from 'react'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { PropsRenderFactories } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'

function WorkspaceField({ label, renderFactorySlot }: PropsRenderFactories & { label: string }) {
  const anchorRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [workspaceId, setWorkspaceId] = useState<WorkspaceId | undefined>(undefined)
  return (
    <>
      <button ref={anchorRef} type="button" onClick={() => { setOpen(value => !value) }}>{label}</button>
      {renderFactorySlot('workspace.picker', {
        open,
        anchorRef,
        selectedId: workspaceId,
        onPick: (picked) => {
          setOpen(false)
          setWorkspaceId(picked)
        },
        onClose: () => { setOpen(false) },
      })}
    </>
  )
}
```

### Session row actions

Built-in Session menu actions register structured contributions through `ctx.contextMenus`: pin (100), rename (200), read/unread (250), fork (300), copy ID (450), archive (600), and destructive delete (700). Native directory reveal belongs to ui-open-in-app (500). Rename, read/unread, fork, and archive associate existing command IDs for live shortcut display; clicks retain their captured Session and invoke the existing business callback. Pin, archive, and delete also register their row action Slot entries.

The legacy `sidebar.workspaces.session.menu.item` Slot remains for external React entries. It receives `sessionId`, `displayTitle`, and `useMenuOpenState` for dismissal. Legacy entries retain their own order and render together before Archive; their priority no longer replaces built-in data actions. New contributions use the [menu service](../ui-context-menu/README.md). Built-in visibility tracks permissions and pin/archive membership while open; the reading action also tracks reminders and synchronization readiness. Dialogs and notices remain frame-wide overlays.

The existing notice overlay dispatches `workspace.toast` by notice kind. Keyed registrations inject localized display mappings and their own actions; they render the package-local `workspace.toast.content` Factory, which reuses the Toast primitive once for all presentations. The existing notice state, display sequence, latest-notice replacement, and dismissal remain shared; locale changes do not restart the same notice's timer.

#### Packaged client plugin

Declare `ui-workspace`, `ui-slots`, `ui-renderer`, `client-locale`, and `ui-primitives` as browser/type development dependencies according to the Client dependency policy. The type-only `ui-workspace/client` import loads this package's `SlotMap` declaration; without it, an independently compiled plugin does not know the slot keys. Keep the Component at module scope and own visible copy in the contributing package's locale namespace.

```tsx
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { MenuItemButton } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  InjectFace, LocaleDictOf, PropsLocale, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import { exportSession } from './export-session.ts'

const NS = 'acme.sessionActions'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'acme.sessionActions': 'export'
  }
}

const en: LocaleDictOf<typeof NS> = { export: 'Export {title}' }
const zh: LocaleDictOf<typeof NS> = { export: '导出 {title}' }

interface ExportRowInjected {
  exportSession: (sessionId: SessionId) => void
}

type ExportRowProps =
  PropsRuntime<'sidebar.workspaces.session.menu.item'>
  & PropsLocale<typeof NS>
  & InjectFace<ExportRowInjected>

function ExportRow({ sessionId, displayTitle, useMenuOpenState, exportSession, t }: ExportRowProps) {
  const [, setMenuOpen] = useMenuOpenState()
  return (
    <MenuItemButton separatorBefore onSelect={() => { setMenuOpen(false); exportSession(sessionId) }}>
      {t('export', { title: displayTitle })}
    </MenuItemButton>
  )
}

export const inject = ['slots', 'locale']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'acme-session-actions: dictionaries')

  // Order 500 places the row after the shipped Archive (400); `separatorBefore` opens the plugin group.
  ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
    name: 'sidebar.workspaces.session.menu.item',
    id: 'acme.export-session',
    order: 500,
    locale: NS,
    inject: (): ExportRowInjected => ({ exportSession }),
  }, ExportRow))
}
```

`ctx.slots.inject()` is required even if the owner is normally present: it waits for the declaration, removes the contribution when that declaration collapses, and registers it again after restoration. The registration's `inject` factory may close over the plugin's declared Cordis services; the Component receives only the projected data and callbacks. A row action button registers into `sidebar.workspaces.session.row.action` the same way and renders one icon button.

#### Dynamic client package

A dynamically loaded browser half follows the same component contract; which modules it can reach depends on its lane. A Module Loader package (`factory(require)`, as in the real Loader/Web fixture) gets `@deepseek-ai/dsh-client-ui-primitives` as an implicit baseline external: resolve `MenuItemButton` through the loader's `require`, do not list the primitive as a runtime dependency or bundle another copy, and declare a development dependency only when source compilation needs its types. A `cordis-client-runner` closure (the audience of the generated Client Slot catalog) cannot import anything: it renders its own `role="menuitem"` `<button>` with `React.createElement`, styles it through `styles.insert`, and dismisses the menu through the same `useMenuOpenState` hook, as the catalog's example shows.

### View state

Workspace cards and Session rows are 32px high and share a 16px leading cell and 6px label gap, with 8px trailing padding. Cards use 4px gaps inside a group; Session rows use 2px row gaps. Built-in row action glyphs are 14px, and action centers are 28px apart, leaving 4px between their 24px targets. The time label has a -1px end margin. Session insertion markers compensate for the transparent side borders without moving row content. Session titles leave 12px before the resting timestamp and 14px between the title area and the first action SVG box. The sidebar fills the column height left by the pinned navigation, with a stable 36px section header; its list scrolls natively while the header stays in normal flow. The browser's section header carries `data-sidebar-workspace-header`, its scroll area `data-groups-scroll`, cards `data-space-id`, groups `data-group-id` or `data-group-key`, the session panel `data-workspace-session-panel`, and the tab strip `data-active-strip` with `data-active-tab` per tab.

`WorkspaceView.sessionIds` supplies a Workspace's Session membership, not its panel order. The panel sorts from current summaries and status without writing an order; active state, pin membership, update time, and Session id decide the row sequence. The open tab strip keeps the navigation service's open order from `dsh.sessionTabs.v1`, including manual reorders, without sorting by summaries or layout order. The browser still reads and writes its `dsh.workspace.view.v5` record: old group modes, manual Session order, and watermarks no longer affect the sidebar or Session lists, while the record's archive-filter flag still controls whether archive notices offer the filter action. Only the Host-durable group layout defines groups. Pin and archive changes write through the Workspace Controller; pin and fork also update the record's Session order accounts, and selecting a card or tab never writes layout state.

Row motion belongs to [AnimatedRows](../ui-primitives/src/client/AnimatedRows.tsx), used where a list changes membership or order. It measures keyed rows before and after React commits and uses native movement and opacity animations. The animator has no layout observers or polling and does not measure content-only updates or scrolling.

While expanded, the workspace browser fills the column height the pinned navigation leaves, so short or empty search results never shorten it. The toolbar stays in normal flow above the list area, which is the column's only vertical scroller, so rows end at the toolbar's bottom edge instead of passing under the transparent toolbar. The list scrolls natively by wheel, touch, and scrollbar drag, and its scrollbar stays drawn whenever the rows overflow. Opening search focuses the input without scrolling. The side rail shows search and Add workspace buttons while collapsed and expands the sidebar before focusing search.

### Hover cards

Workspace and Session hover cards copy the value their row clips: activating a Workspace card writes its full directory path, while activating a non-blank Session card writes its full display title. A provisional blank New Session card remains read-only because its localized label is a placeholder rather than session content. A Session card, including a blank New Session card, shows its working directory below the title, abbreviating a POSIX home prefix as `~`, and omits that line when the Host reports no directory or an empty one. A Session card also renders its `sidebar.session.row.hover` seat between the relative time and the trailing status lines whenever the card is open, independent of the row's own state. The first Workspace or Session card in a physical list waits 800ms; after a card is displayed, moving to another Workspace or Session in the same list replaces it immediately. The list and its active portaled card form one pointer interaction: entering the card to read or copy preserves immediate handoff to a neighboring Workspace or Session. After the pointer leaves both, the shared dwell resets when the active card closes through its existing pointer-grace and close lifecycle, with no separate group timer. Leaving a list with no active card resets the dwell immediately. Small action tooltips coexist with the right-side hover card; pin, archive, delete, Workspace new-session, and search-result unarchive tooltips use portals to stay above it. Hovering actions, including More, preserves the card; opening the More menu or starting a Session drag dismisses it.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

These pages cover the sidebar host, the layout frame, the hero surface, and the picking backends.

- [ui-sidebar](../ui-sidebar/README.md) — the sidebar shell hosting the `sidebar.workspaces` hole.
- [ui-layout](../ui-layout/README.md) — the frame declaring the `main.tabs` strip and `main.sessions` panel seats.
- [ui-conversation](../ui-conversation/README.md) — the chat surface hosting the Session Intent hero's picker hole.
- [directory-picker-native](../../host/directory-picker-native/README.md) — the OS-chooser backend filling the directory-flow hole.
- [Workspace Controller](../../api/workspace-controller/README.md) — the Host mutations and framework-neutral Client projection that own Workspaces, membership, group layout, and the workspaceGroups stream.

-----

`workspace/archive-notice` is a client waterfall supplying localized follow-up text and tone for the existing archive notice. `workspace/archive-followup-failed` replaces that notice after an admitted background operation fails, and `workspace/archive-followup-settled` returns to the plain notice when an announced follow-up ended without acting; both preserve undo. Archive all sessions shows only its count and then emits `workspace/sessions-archived` with the archived ids; a listener reports per-Session follow-up failures through `workspace/archive-followup-failed`.

<a id="model-experience"></a>
## Model Experience

None, as the package is a browser-side UI plugin layer that registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits cover search, navigation, archival, fork placement, and folder selection.

- **No fuzzy content search or event deep links** — the content backend uses literal token/phrase matching, and selecting a result opens the Session rather than the matching event.
- **A new Session can appear under Ungrouped briefly** — the Host announces a Session it creates in a Workspace before the Workspace membership change, and the two streams reach the Client in either order, so a fork or new Session can show under Ungrouped until its membership arrives.
- **Deletion does not cascade and cannot close an untracked Agent** — permanent deletion removes one Session's log and registry entries, but not its forked children, subagent Sessions, or content-addressed attachments; a live Agent the Session Controller did not create or resume must be closed before deletion.
- **Pending user interaction is not aggregated into collapsed groups** — a waiting row inside a collapsed group lights no group-header indicator and becomes visible only after that group is expanded.
- **Native folder selection depends on the local Host carrier** — under the `-native` composition, in-process or remote browser deployments cannot open a local operating-system dialog; remote-capable picking is the `-browse` composition's in-app flow.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
