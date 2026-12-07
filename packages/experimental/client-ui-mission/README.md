---
description: "Missions sidebar entry and page for the opt-in mission mode: tabs, list, design card, design gate, executor cards, pass review with the merge card, deletion, and creation over the mission Remote."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mission

English | [中文](README.zh.md)

## Summary

The optional Missions page adds a sidebar entry and a main-panel page for Mission mode. It lists the durable Missions the Host returns; a row opens in its own tab at the last-used phase and context tab. It shows the design card, runs its plan gate, changes the architect and lead routes, accepts sliced tickets, shows executor cards with branch, state, last assistant line, and open-session action, reviews each executor pass against the edge-ordered merge card, and deletes a Mission with its Sessions and checkouts. It mounts its own `mission` Remote and works outside the default Remote assembly.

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

Mount this package beside the [Mission Host package](../mission/README.md) in a Web profile. It requires the Workspace navigation service (`uiWorkspace`) that opens a Session in the conversation view; without it the page does not mount. The sidebar entry opens the Missions page in the main column without selecting or activating a Session, and the page addresses the Host through the `mission` Remote namespace that the Host package provides.

The page reads the stored Missions once when it first renders and lists the newest first. A loading line shows while the read runs. A failed read keeps the rows already shown, states that missions could not be loaded, and offers Retry. An empty list states that no missions exist yet.

New mission reveals a form with a title field and a task text area. Submit stays disabled while either field is blank and while a create call runs, when it reads Creating…. Cancel closes the form and clears both fields. A successful creation closes the form and adds the returned mission to the list immediately without reading the list again; a failed creation keeps the form and its values, states the failure, and allows another attempt.

A tab strip above the page keeps the list behind the Missions tab and every opened Mission in its own tab. Opening a row moves to that Mission's tab, and closing a tab falls back to the previous open tab or to the list. The open tabs, the active tab, and the phase and context tab of each Mission are kept in browser storage under `dsh.missions.*`, so a reload restores the place the operator left; a stored tab whose Mission the list no longer returns is pruned together with its stored view. The phase tab itself is view state only: the Mission's phase stays domain data.

The design card shows the task text, the workflow phase, and the architect's verdict. An applicable verdict lists every application the change touches with its entry points and the verifiable result it must produce. A not-applicable verdict shows the reason and states that no later stages follow. A mission without a verdict states that the architect has not answered yet.

The single plan gate appears for every mission in the design phase that carries a verdict. It reads Approve design for an applicable verdict and Close mission for a not-applicable one, and stays disabled while the call runs, reading Approving… or Closing…. A successful approval moves the row and the card to Gates; a successful close moves both to Closed and preserves the recorded reason. Neither action reads the list again. A refused gate states that the mission is unchanged and keeps the card and its phase.

The design card also shows the architect's route: the provider, the model, and the reasoning effort when the route records one. The row has two states: the route the architect Session records, or a note that no route is selected. Change route appears whenever the Mission has an architect Session. It opens an inline picker with the provider, the model, and — when the chosen model declares tiers — the reasoning effort. The picker reads the model catalog once and offers only the providers the Host marks routable. Save sends the picked route, and the card shows the returned route immediately without reading the list again. A refused change keeps the old route and names the failure; Cancel closes the picker without a call.

Below the architect row, the lead row shows the lead Session's route in the same way from the same catalog. A Mission without a lead Session states that no route is selected and offers no change; once the architect hands the Mission over, Change route opens the same picker and Save calls `setLeadRoute`. A refused lead change keeps the old route and names a missing lead Session or an unavailable model.

The executor card appears below the design card while the Mission carries executors. Each card names its application and application branch, its state, and its last assistant line: the recorded stall wins over the live reading, a Session the Host reports running reads Running, and any other state reads Idle. The last line comes from the Host's bounded read through the Session state controller; a Session whose read failed or returned no assistant record reads that no assistant output exists yet. A failed read states that the last lines are unavailable and keeps every card. Open session leaves the page for the ordinary conversation view of that executor Session, which the sidebar's Session list does not show.

The slicing card appears below the design card once the Mission carries tickets or enters the slicing phase. It groups tickets by application in registry order and shows each ticket's title, id, demo path, blockers, and status. Accept ticket records the operator's acceptance through `acceptTicket`, and the card marks the row Accepted in place without reading the list again. A refused acceptance keeps the row and names the failure; an accepted ticket shows no action.

The merge card appears with the execution view once the Mission carries merge steps, which the Host records when the executors start. It lists every step with its number, application branch, and state: Planned, Awaiting acceptance, Accepted, Merged, or Conflict. A conflict also shows the recorded return mark, so the operator sees why the Mission went back to design. Below the steps, every recorded pass shows its application, ticket ids, the test lines the executor reported, and the diff the Host read from the application branch. Accept pass records an acceptance through `reviewPass`, and the card shows the step as accepted without reading the list again; once every step is accepted the row and the card read Merge. Return pass needs a remark: the button stays disabled until one is typed, and the review delivers it to the executor while the pass shows as returned with that remark. A refused review names a missing pass, a missing remark, or a Host failure and keeps the card.

The phase tabs place the view inside one Mission: choosing a phase shows that phase's cards and the cards before it, and the Mission's own phase is the default. The right context has three tabs — the lead, the executors, and the architect — and each shows the recorded role Sessions with the action that opens one in the conversation view.

Delete mission asks for confirmation and then calls the Host's `delete`: the Mission record, its executor Sessions, and their checkouts go, while the application branches and their history stay. A successful deletion removes the row, closes the Mission's tab, and drops its stored view; a failure keeps the tab and names the failure, including a Mission deleted in another browser.

The Plugins page draws a Configure page for the Mission mode bundle's `mission` row while that row runs: the five configuration groups — repository, applications, role routes, executor policy, and validation pool — as one form. The application rows offer the registered agent presets. Save validates the draft and writes the profile in one fenced mutation; a refused draft names its cause — an empty repository, overlapping application paths, an unknown preset, or an empty validation pool — and writes nothing. The feature reads its configuration when the plugin loads, so a saved change takes effect after a reload.

Every visible string, including the sidebar label, form labels, phase names, verdict names, configuration labels, refusals, and failure messages, follows the application language: Chinese, English, Japanese, Spanish, French, German, Russian, or Portuguese.

## Understand the implementation

<a id="understand-the-implementation"></a>

`src/client/index.ts` registers the `mission.page` dictionaries, mounts the generated Remote contribution on a child fiber, and registers the row configuration while the Host serves the `mission` settings namespace. The namespace that contribution installs is read on a further child scope, which owns the observable source and both slot contributions: the `main` entry keyed by the Missions panel id and the matching `sidebar.panellist` row. Disposing the plugin fiber removes the Remote namespace, the page, the sidebar entry, and the row configuration together.

`src/client/mission-source.ts` is the page's only data path. Its first framework subscriber starts the initial read, and the last unsubscriber ends the subscription set. Each list read carries an ordinal: a read superseded by a later read or by a successful creation never publishes. A Remote failure and a rejected call both publish the load failure; `mission/input-invalid` maps to a validation failure, and every other create failure maps to a Host failure. A successful creation appends the returned summary, so the list updates without a reload.

The route pickers read the session-controller model catalog on demand and publish it with the mission state. Architect and lead keep separate save state. A route change shares the detail ordinal, so a result addressed to a Mission the operator has left never replaces the newer card; `mission/architect-unavailable`, `mission/lead-unavailable`, `mission/not-found`, and `session/model-unavailable` map to distinct failures, and every other code maps to a generic Host failure.

Accepting a ticket shares the detail ordinal with the other card operations: the card updates from the returned detail, and a result addressed to a Mission the operator has left never replaces the newer card. `mission/ticket-not-found` and `mission/not-found` map to distinct failures, and every other code maps to a generic Host failure. Reviewing a pass follows the same rule with its own in-flight application and failure channel: `mission/pass-not-found`, `mission/review-invalid`, and `mission/not-found` map to distinct failures, and a saved review also rewrites the row's phase, which an accepted last pass moves to Merge.

Detail reads and the design gate share a second ordinal. Selecting a row publishes the loading card, then the detail or its load failure; a later selection supersedes a read or gate already in flight. A confirmed gate publishes the detail the Host returns and rewrites the matching row's phase, so neither the card nor the row waits for a list read. A gate the operator superseded by another selection still updates its row, but never replaces the card that selection opened.

Executor lines ride their own channel: selecting a Mission whose detail carries executors publishes a loading state, then the returned lines or a read failure; a Mission without executors leaves the channel idle, and a selection resets it. The page reads them only through that channel, so a failed read never clears the recorded status.

`src/client/mission-view.ts` owns the browser-stored tab stop: the open tabs and active tab under `dsh.missions.tabs` and `dsh.missions.active`, and one `dsh.missions.<id>` key per Mission holding its phase and context tab. Its window copy is authoritative, so a browser that refuses storage keeps the tabs usable, and a missing or malformed value reads as no saved view. Deleting a Mission removes exactly its own key.

`src/client/MissionPage.tsx` renders the semantic page body through the injected `useMissions` hook, the global `useSessionStatus` hook the executor cards read live state with, and the `t` seat. Rows are buttons marked with `aria-current`, the design card is a region named by the locale, the gate button renders only while the verdict allows it, each role row opens an inline picker bound to the shared catalog, and the slicing card groups tickets by application. The form keeps its draft in local state, and its submit handler ignores a submit event while validation fails. `src/client/MissionIcon.tsx` supplies the sidebar glyph, and `src/client/locales.ts` owns the eight dictionaries.

| Source | Responsibility |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Locale namespace, Remote mount, page, sidebar, and row-configuration contributions |
| [`src/client/mission-settings-form.ts`](src/client/mission-settings-form.ts) | Staged five-group draft, named refusals, the single fenced write, and the preset roster |
| [`src/client/MissionSettings.tsx`](src/client/MissionSettings.tsx) | The row's Configure page: repository, application rows, role routes, executor policy, and validation pool |
| [`src/client/mission-source.ts`](src/client/mission-source.ts) | Observable list, detail card, design gate, role routes, slicing, executor lines, pass review, deletion, failure, and submission state |
| [`src/client/mission-view.ts`](src/client/mission-view.ts) | Browser-stored open tabs, active tab, and per-Mission phase and context tab |
| [`src/client/MissionPage.tsx`](src/client/MissionPage.tsx) | Page body, tab strip, phase and context tabs, mission rows, design card, role-route pickers, slicing card, executor cards, merge card, deletion confirmation, empty and failure states, and create form |
| [`src/client/MissionIcon.tsx`](src/client/MissionIcon.tsx) | Decorative sidebar glyph |
| [`src/client/locales.ts`](src/client/locales.ts) | Eight `mission.page` dictionaries |

## Further Exploration

<a id="further-exploration"></a>

- [Mission Host package](../mission/README.md) — durable Mission records, the application registry, the preflight verdict, and the `mission` Remote namespace.
- [Web Client architecture](../../../docs/subsystems/web-client.md) — the browser plugin layers and their channels.
- [Slots reference](../../../docs/subsystems/slots.md) — registration, injected hooks, locale seats, and disposal.

-----

<a id="model-experience"></a>
## Model Experience

None, as this package only renders Host Mission records and sends the create, design-gate, route, and ticket-acceptance calls the user initiates; it registers no model-facing surface.

#### KV Cache effect

None; the package contributes no request tokens and therefore cannot invalidate a cached prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **The merge card shows and reviews, it does not merge** — the merge itself runs from the lead Session through `mission_merge`; the page reads the steps the Host recorded and records each pass review. A merge that another browser started appears only after a later read or a remount.
- **Lines are read once per selection** — the executor cards read their last lines when the operator selects the Mission; a line written later appears only after another selection or a reload, while the live running state keeps updating.
- **The model catalog is read on demand** — the picker loads the catalog when it first opens and keeps it for the page lifetime. A catalog changed in another browser appears only after a remount.
- **Reads happen on demand** — the page reads the list once per subscriber and on Retry, and reads one detail card per selection. A Mission changed in another browser appears only after a later read or a remount; the page does not poll.
- **No pagination or search** — the page renders every row the Host returns and offers no filter. A large catalog stays one list.
- **Configuration is read at load** — the Configure page writes the profile, but the running plugin keeps the configuration it resolved; reload after saving.
- **The preset roster is read on demand** — the application rows read `agentPresets.list` when the page opens; a roster changed in another browser appears only after a remount.
- **The tab stop is browser-local** — the open tabs and the place inside each Mission live in the window that wrote them; another browser starts on the list. Browser storage is best effort: a refused write keeps the current window's tabs but does not survive a reload.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
