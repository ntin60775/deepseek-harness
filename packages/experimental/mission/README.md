---
description: "Mission mode host half: the durable Mission domain, the architect Session a created Mission starts, the preflight verdict tool, and the Typert Remote namespace behind the Missions page."
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

English | [中文](README.zh.md)

## Summary

The host half of Mission mode stores one durable record per Mission: title, task, phase, application registry, the architect's preflight verdict, ticket indexes with blocker edges, role Session ids, branches, and return marks. Creating a Mission starts a durable architect Session on the configured route with the `mission_preflight` tool; the verdict keeps the Mission in `design` until the operator's plan gate approves the design or closes the Mission with the reason, and no executor or ticket exists before it. One domain read serves the Missions page.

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

Mount the package in a Host profile that already loads `dsh-storage` and `dsh-storage-domain` with a KV backend. The service injects `storageDomain`, opens the `mission` domain once, and serves the browser through the Typert Remote namespace `mission`.

```yaml
- plugin: '@deepseek-ai/dsh-mission'
  config:
    repository: /absolute/repository
    applications:
      - name: web
        path: apps/web
      - name: api
        path: packages/api
        preset: headless
    roles:
      architect: { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      lead: { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      executor: { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
    executor:
      sandboxMode: danger-full-access
      maxSteps: 120
      maxMinutes: 90
      writableRoots: [/absolute/dependency-store]
    validationPool:
      - { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      - { provider: deepseek, model: deepseek-reasoner, reasoningEffort: high }
      - { provider: anthropic, model: claude-sonnet-4-5, reasoningEffort: high }
```

`repository` must be an absolute existing directory. Application `path` values are repository-relative or absolute, must exist, and must stay inside `repository`; a missing `preset` means the mode default. `validationPool` must hold exactly three distinct routes, identified by provider, model, and reasoning effort; a route may omit `reasoningEffort` for models that declare no effort tiers, and the role pin then records the route without one. `resolveMissionConfig` checks those rules once when the service is constructed, so an invalid configuration fails the plugin at load instead of failing the first call.

### Remote calls

| Call | Request | Result |
| --- | --- | --- |
| `list` | none | every stored Mission, sorted by `updatedAt` newest first |
| `create` | `{ title, task }` | the stored row in phase `design`, with the configured application registry snapshot |
| `detail` | `{ id }` | task, registry, verdict, architect and lead Sessions, and the recorded architect and lead routes |
| `confirmDesign` | `{ id }` | the same detail after the operator's plan gate moved the phase to `gates` |
| `setArchitectRoute` | `{ id, provider, model, reasoningEffort? }` | the detail card after the architect Session's route changed |
| `setLeadRoute` | `{ id, provider, model, reasoningEffort? }` | the detail card after the lead Session's route changed |
| `acceptTicket` | `{ id, ticket }` | the detail card after the operator accepted one ticket slice |

`create` rejects a blank title or task with the Remote error `mission/input-invalid`; its `details.field` names `title` or `task`, and no record is written. `list` iterates the `missions` table once per call and projects each record to the page row: id, title, phase, application names in registry order, and `updatedAt`. `confirmDesign` is the operator's single plan gate: an applicable design moves to `gates`, and a not-applicable verdict closes the Mission with its stored reason. It refuses with `mission/gate-invalid` and a named reason: `no-verdict` or `wrong-phase`.

### Design gates and handover

After the plan gate the architect calls the `mission_handover` tool once. The service starts the lead Session in the configured repository, pins the `roles.lead` route as its durable `model/selection`, and delivers the lead prompt: run `critic` as it is with exactly the three `validationPool` routes; the critic writes `tickets/<slug>/00-consilium/*` and the lead writes the gate record `tickets/<slug>/00-projection-report.md`, one critic run per design iteration. The record then carries `sessions.lead`, and a second run is refused with `MISSION_HANDOVER_CLOSED` until the tool receives the operator decision, which is stored as `criticDecision` and delivered with the lead prompt. The architect prompt directs `logika` to write `tickets/<slug>/00-logic-spec.md` before the plan gate.

### Slicing

After the critic gate the lead calls the `mission_slice` tool once. The service validates the slice — one or more tickets, each with a unique id, a title, a registered application, a demo path, and blockers that exist without cycles — writes the rows with `accepted: false`, and moves the phase to `slicing`. The operator accepts each ticket through `acceptTicket`; an unknown ticket fails with `mission/ticket-not-found`. The unit checks `00-obligations.md`, `00-logic-report.md`, and the commit of the unit files belong to the lead's prompt, not to this service.

### Role route

`detail` reports the Mission's recorded role routes: the architect pin is written from the mode config when the Mission is created and the lead pin when the handover starts the lead; `setArchitectRoute` and `setLeadRoute` replace them, so the card reads the Mission record instead of the config or the live Agent. Both setters delegate to `sessionController.selectModel`, so availability validation and the durable event stay with the controller, and the deployment default selection that call also stores is restored. A change applies to that Mission only: the mode config remains the default for Missions created later. A route change in the Session's own model selector does not update the card: it shows the Mission's pin. `setArchitectRoute` fails with `mission/architect-unavailable` when the Mission has no architect Session, and `setLeadRoute` fails with `mission/lead-unavailable` before the handover.

### Architect Session and preflight

Creating a Mission starts one durable architect Session: `ctx.sessionController.create({ cwd: repository })`, then `selectModel` with the configured `roles.architect` route, then the architect prompt as the first user message. The route is pinned by the durable `model/selection` event; the Session header carries no model field. The prompt makes the preflight verdict the first step and names the `mission_preflight` tool the architect must call exactly once:

- `applicable` names at least one registered application with concrete entry points and the verifiable result; the Mission stays in `design` until the operator confirms the design at the plan gate.
- `not_applicable` carries the reason; the operator's plan gate then closes the Mission, and no executor Session or ticket is created.

The tool refuses a caller that does not own the Mission's architect Session (`MISSION_PREFLIGHT_FOREIGN_SESSION`) and a verdict recorded outside `design` or failing the registry checks (`MISSION_PREFLIGHT_INVALID`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`MissionService` extends `TypertRemoteService` and declares `static inject = ['storageDomain', 'sessionController', 'sessions', 'agentDefaultModel']`. Its constructor validates the configuration and starts one domain open; `[Service.init]` awaits that open, and an effect registered in the same path closes the domain when the plugin fiber is disposed. The facility's single-open rule means a second `mission` domain cannot be opened while this service is mounted.

| Source | Contents |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `MissionService`, Remote `list`/`create`/`detail`/`confirmDesign`/`setArchitectRoute`/`setLeadRoute`, architect and lead spawn, verdict persistence, handover, domain lifecycle |
| [`src/handover.ts`](src/handover.ts) | handover refusal codes, `MissionHandoverError`, operator-decision normalization |
| [`src/config.ts`](src/config.ts) | schemastery `Config`, `resolveMissionConfig`, `MissionConfigError` and its codes |
| [`src/spec.ts`](src/spec.ts) | `mission` domain declaration, `missions` table, record schema with the verdict |
| [`src/preflight.ts`](src/preflight.ts) | `validatePreflight`, `MissionPreflightError`, refusal codes |
| [`src/prompt.ts`](src/prompt.ts) | the architect and lead first messages, including tool names, the verdict rule, the design gates and the critic routes |
| [`src/tool.ts`](src/tool.ts) | model-facing `mission_preflight`, `mission_handover`, and `mission_slice` tools, argument mapping, caller checks |
| [`src/slice.ts`](src/slice.ts) | slice validation: ticket ids, applications, demo paths, blocker edges and cycles |
| [`src/types.ts`](src/types.ts) | wire and record vocabulary |
| [`src/phases.ts`](src/phases.ts) | `MISSION_PHASES` and `MISSION_TICKET_STATUSES` runtime vocabulary |

The domain is `mission` version 2 with one `missions` table keyed by `MissionId`; version 1 records stay readable because `preflight` is optional and `compatibleVersions` lists 1. A record carries the phase, the resolved application snapshot, the optional preflight verdict, ticket indexes (`id`, `title`, `application`, `demoPath`, `accepted`, `status`, `blockers`), role Session ids, optional spec path and mission branch, per-application branches, return marks, and creation/update timestamps. Ticket file contents stay in the unit; the record stores only indexes and edges. Records are validated by the domain schema on every durable write and on open, so a record written directly through the domain handle must satisfy the same shape.

`resolveMissionConfig` runs in order: repository absolute and existing, then each application's unique name, existing directory, and containment in the repository, then the validation pool size and route distinctness. Each failure throws `MissionConfigError` with one of `mission/config/repository-not-absolute`, `mission/config/repository-missing`, `mission/config/application-duplicate`, `mission/config/application-path-missing`, `mission/config/application-outside-repository`, `mission/config/validation-pool-size`, or `mission/config/validation-pool-duplicate`.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Mission mode design](../../../docs/plans/mission-mode.md) — the workflow phases, role Sessions, and merge rules this record shape serves.
- [Storage domains](../../storage/storage-domain/README.md) — domain declarations, schemas, and the facility lifecycle.
- [Typert Remote protocol](../../typert/protocol/README.md) — the `Remote` decorator, namespaces, and typed failures used by `list` and `create`.
- [Package conventions](../../../docs/cookbook/adding-a-package.md) — the repository layout, Config contract, and README rules this package follows.

-----

<a id="model-experience"></a>
## Model Experience

### Mission page calls

#### What the model sees

Two role Sessions are created by this package, each receiving one prompt as its first user message. The architect gets the operator's task text, the application registry, the verdict rule naming the `mission_preflight` tool, and the design-gate steps naming the `logika` artefact and the handover tool. The lead gets the task text, the registry, the three `validationPool` routes as a list, and the artefact paths it owns. Three tools are registered for the whole composition, described once in the tool list each request carries: `mission_preflight` (`verdict`, `applications`, `reason` → mission id, verdict, phase), `mission_handover` (`operatorDecision` → mission id, lead Session, phase), and `mission_slice` (`tickets` → mission id, phase, ticket count). No mission record is pasted into a request outside those prompts.

#### Token effect

The architect prompt is one user message per Mission creation and the lead prompt one per handover: the task text plus fixed instructions, registry lines, the critic routes, and the slicing rules. Each tool definition is one entry of the request's tool list for every Session in the composition, whether or not it calls the tool.

#### KV Cache effect

The prompt and the tool definition are stable for a Mission: the same text and schema are sent on each architect turn, so a cached prefix holds. Creating another Mission sends a different first message, which invalidates the prefix for that Session only. Tool results append after the cached prefix and do not rewrite it.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Architect and lead only** — executor Sessions, worktree creation, branch setup, merges, and return handling are later slices; the record already carries the fields they will fill.
- **Gate artefacts are prompts, not service writes** — the `logika` spec, the consilium records, the projection report, `00-obligations.md`, and `00-logic-report.md` are written by the role Sessions following the prompts; this service validates and stores the ticket index, not those files. Executor spawn, worktrees, merges, and the per-pass acceptance stay in later slices.
- **Bounded Remote set** — `list`, `create`, `detail`, `confirmDesign`, `setArchitectRoute`, `setLeadRoute`, and `acceptTicket` only. There is no rename, phase rollback, delete, or return call yet.
- **Unbounded list** — `list` reads every Mission in one table pass and returns the complete set; there is no pagination or filter because the page lists all Missions.
- **Load-time configuration only** — the repository, application registry, role routes, executor policy, and validation pool are fixed for the life of the plugin. Changing them requires reloading the plugin.
- **Verdict refusal for close calls** — the tool refuses a caller that is not the Mission's architect Session and a second verdict; a verdict submitted after the Mission left `design` is refused with `MISSION_PREFLIGHT_CLOSED`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

This package is the first slice of Mission mode. Later slices extend the record and add service operations; keep the domain schema and the wire types consistent when they do. Tests boot a real Cordis Context, a real `DomainFacility` over `MemoryStorageBackend`, and a temporary repository with real application directories, so configuration resolution and restart durability run without mocks. The package deliberately registers no model-facing surface; add the Model Experience entry when a slice introduces one.

</details>
