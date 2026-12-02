---
description: "Missions sidebar entry and page for the opt-in mission mode: list, design card, design gate, and creation over the mission Remote."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mission

English | [中文](README.zh.md)

## Summary

The optional Missions page adds a sidebar entry and a main-panel page for Mission mode. It lists the durable Missions the Host returns, shows each mission's workflow phase and applications, opens the selected mission's design card, and runs its single plan gate without leaving the page. The page mounts the generated `mission` Remote itself, so the feature works as an opt-in plugin outside the default Remote assembly.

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

Mount this package beside the [Mission Host package](../mission/README.md) in a Web profile. The sidebar entry opens the Missions page in the main column without selecting or activating a Session, and the page addresses the Host through the `mission` Remote namespace that the Host package provides.

The page reads the stored Missions once when it first renders and lists the newest first. A loading line shows while the read runs. A failed read keeps the rows already shown, states that missions could not be loaded, and offers Retry. An empty list states that no missions exist yet.

New mission reveals a form with a title field and a task text area. Submit stays disabled while either field is blank and while a create call runs, when it reads Creating…. Cancel closes the form and clears both fields. A successful creation closes the form and adds the returned mission to the list immediately without reading the list again; a failed creation keeps the form and its values, states the failure, and allows another attempt.

Selecting a mission's row reads its design card below the list and marks the row as current. The card shows the task text, the workflow phase, and the architect's verdict. An applicable verdict lists every application the change touches with its entry points and the verifiable result it must produce. A not-applicable verdict shows the reason and states that no later stages follow. A mission without a verdict states that the architect has not answered yet.

The single plan gate appears for every mission in the design phase that carries a verdict. It reads Approve design for an applicable verdict and Close mission for a not-applicable one, and stays disabled while the call runs, reading Approving… or Closing…. A successful approval moves the row and the card to Gates; a successful close moves both to Closed and preserves the recorded reason. Neither action reads the list again. A refused gate states that the mission is unchanged and keeps the card and its phase.

Every visible string, including the sidebar label, form labels, phase names, verdict names, and failure messages, follows the application language: Chinese, English, Japanese, Spanish, French, German, Russian, or Portuguese.

## Understand the implementation

<a id="understand-the-implementation"></a>

`src/client/index.ts` registers the `mission.page` dictionaries, then mounts the generated Remote contribution on a child fiber. The namespace that contribution installs is read on a further child scope, which owns the observable source and both slot contributions: the `main` entry keyed by the Missions panel id and the matching `sidebar.panellist` row. Disposing the plugin fiber removes the Remote namespace, the page, and the sidebar entry together.

`src/client/mission-source.ts` is the page's only data path. Its first framework subscriber starts the initial read, and the last unsubscriber ends the subscription set. Each list read carries an ordinal: a read superseded by a later read or by a successful creation never publishes. A Remote failure and a rejected call both publish the load failure; `mission/input-invalid` maps to a validation failure, and every other create failure maps to a Host failure. A successful creation appends the returned summary, so the list updates without a reload.

Detail reads and the design gate share a second ordinal. Selecting a row publishes the loading card, then the detail or its load failure; a later selection supersedes a read or gate already in flight. A confirmed gate publishes the detail the Host returns and rewrites the matching row's phase, so neither the card nor the row waits for a list read. A gate the operator superseded by another selection still updates its row, but never replaces the card that selection opened.

`src/client/MissionPage.tsx` renders the semantic page body through the injected `useMissions` hook and the `t` seat. Rows are buttons marked with `aria-current`, the design card is a region named by the locale, and the gate button renders only while the verdict allows it. The form keeps its draft in local state, and its submit handler ignores a submit event while validation fails. `src/client/MissionIcon.tsx` supplies the sidebar glyph, and `src/client/locales.ts` owns the eight dictionaries.

| Source | Responsibility |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Locale namespace, Remote mount, page and sidebar contributions |
| [`src/client/mission-source.ts`](src/client/mission-source.ts) | Observable list, detail card, design gate, failure, and submission state |
| [`src/client/MissionPage.tsx`](src/client/MissionPage.tsx) | Page body, selectable rows, design card, empty and failure states, and create form |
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

None, as this package only renders Host Mission records and sends create and design-gate calls the user initiates, and registers no model-facing surface.

#### KV Cache effect

None; the package contributes no request tokens and therefore cannot invalidate a cached prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Only the design gate** — the page lists Missions, opens their design cards, runs the single plan gate, and creates Missions. Gate, slicing, execution, and merge cards, role Sessions, tickets, and the remaining phase transitions belong to later slices; the page offers no delete or open-session action.
- **Reads happen on demand** — the page reads the list once per subscriber and on Retry, and reads one detail card per selection. A Mission changed in another browser appears only after a later read or a remount; the page does not poll.
- **No pagination or search** — the page renders every row the Host returns and offers no filter. A large catalog stays one list.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
