---
description: "Missions sidebar entry and page for the opt-in mission mode, mounted over the mission Remote."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mission

English | [中文](README.zh.md)

## Summary

The optional Missions page adds a sidebar entry and a main-panel page for Mission mode. It lists the durable Missions the Host returns, shows each mission's workflow phase and applications, and creates a new mission from a title and task description without leaving the page. The page mounts the generated `mission` Remote itself, so the feature works as an opt-in plugin outside the default Remote assembly.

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

Every visible string, including the sidebar label, form labels, phase names, and failure messages, follows the application language: Chinese, English, Japanese, Spanish, French, German, Russian, or Portuguese.

## Understand the implementation

<a id="understand-the-implementation"></a>

`src/client/index.ts` registers the `mission.page` dictionaries, then mounts the generated Remote contribution on a child fiber. The namespace that contribution installs is read on a further child scope, which owns the observable source and both slot contributions: the `main` entry keyed by the Missions panel id and the matching `sidebar.panellist` row. Disposing the plugin fiber removes the Remote namespace, the page, and the sidebar entry together.

`src/client/mission-source.ts` is the page's only data path. Its first framework subscriber starts the initial read, and the last unsubscriber ends the subscription set. Each read carries an ordinal: a read superseded by a later read or by a successful creation never publishes. A Remote failure and a rejected call both publish the load failure; `mission/input-invalid` maps to a validation failure, and every other create failure maps to a Host failure. A successful creation appends the returned summary, so the list updates without a reload.

`src/client/MissionPage.tsx` renders the semantic page body through the injected `useMissions` hook and the `t` seat. The form keeps its draft in local state, and its submit handler ignores a submit event while validation fails. `src/client/MissionIcon.tsx` supplies the sidebar glyph, and `src/client/locales.ts` owns the eight dictionaries.

| Source | Responsibility |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Locale namespace, Remote mount, page and sidebar contributions |
| [`src/client/mission-source.ts`](src/client/mission-source.ts) | Observable list, create, failure, and submission state |
| [`src/client/MissionPage.tsx`](src/client/MissionPage.tsx) | Page body, mission list, empty and failure states, and create form |
| [`src/client/MissionIcon.tsx`](src/client/MissionIcon.tsx) | Decorative sidebar glyph |
| [`src/client/locales.ts`](src/client/locales.ts) | Eight `mission.page` dictionaries |

## Further Exploration

<a id="further-exploration"></a>

- [Mission Host package](../mission/README.md) — durable Mission records, the application registry, and the `mission` Remote namespace.
- [Web Client architecture](../../../docs/subsystems/web-client.md) — the browser plugin layers and their channels.
- [Slots reference](../../../docs/subsystems/slots.md) — registration, injected hooks, locale seats, and disposal.

-----

<a id="model-experience"></a>
## Model Experience

None, as this package only renders Host Mission records and sends create calls the user initiates, and registers no model-facing surface.

#### KV Cache effect

None; the package contributes no request tokens and therefore cannot invalidate a cached prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **No mission detail or phase transitions** — this slice lists Missions and creates them in the design phase only. Mission detail, role Sessions, tickets, and phase changes belong to later slices; the page has no delete or open action.
- **Reads happen on demand** — the page reads once per subscriber and on Retry. A Mission created in another browser appears only after a later read or a remount; the page does not poll.
- **No pagination or search** — the page renders every row the Host returns and offers no filter. A large catalog stays one list.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
