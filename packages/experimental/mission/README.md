---
description: "Mission mode host half: the durable Mission domain, its application-registry Config, and the Typert Remote list/create namespace behind the Missions page."
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

English | [中文](README.zh.md)

## Summary

The host half of Mission mode stores one durable record per Mission: title, task text, workflow phase, the application registry the Mission was opened against, ticket indexes with blocker edges, role Session ids, branch names, and return marks. A single domain read serves the Missions page, which lists records newest first and creates them in the design phase. This slice owns persistence and the Remote list/create calls; role Sessions, worktrees, merges, and ticket files belong to later slices.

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
| `detail` | `{ id }` | task, registry, verdict, and architect Session of one Mission |
| `confirmDesign` | `{ id }` | the same detail after the operator's plan gate moved the phase to `gates` |

`create` rejects a blank title or task with the Remote error `mission/input-invalid`; its `details.field` names `title` or `task`, and no record is written. `list` iterates the `missions` table once per call and projects each record to the page row: id, title, phase, application names in registry order, and `updatedAt`. `confirmDesign` refuses with `mission/gate-invalid` and a named reason: `no-verdict`, `not-applicable`, or `wrong-phase`.

### Architect Session and preflight

Creating a Mission starts one durable architect Session: `ctx.sessionController.create({ cwd: repository })`, then `selectModel` with the configured `roles.architect` route, then the architect prompt as the first user message. The route is pinned by the durable `model/selection` event; the Session header carries no model field. The prompt makes the preflight verdict the first step and names the `mission_preflight` tool the architect must call exactly once:

- `applicable` names at least one registered application with concrete entry points and the verifiable result; the Mission stays in `design` until the operator confirms the design at the plan gate.
- `not_applicable` carries the reason and closes the Mission. No executor Session and no ticket is created.

The tool refuses a caller that does not own the Mission's architect Session (`MISSION_PREFLIGHT_FOREIGN_SESSION`) and a verdict recorded outside `design` or failing the registry checks (`MISSION_PREFLIGHT_INVALID`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`MissionService` extends `TypertRemoteService` and declares `static inject = ['storageDomain']`. Its constructor validates the configuration and starts one domain open; `[Service.init]` awaits that open, and an effect registered in the same path closes the domain when the plugin fiber is disposed. The facility's single-open rule means a second `mission` domain cannot be opened while this service is mounted.

| Source | Contents |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `MissionService`, Remote `list` and `create`, domain open and close |
| [`src/config.ts`](src/config.ts) | schemastery `Config`, `resolveMissionConfig`, `MissionConfigError` and its codes |
| [`src/spec.ts`](src/spec.ts) | `mission` domain declaration, `missions` table, record schema |
| [`src/types.ts`](src/types.ts) | wire and record vocabulary |
| [`src/phases.ts`](src/phases.ts) | `MISSION_PHASES` and `MISSION_TICKET_STATUSES` runtime vocabulary |

The domain is `mission` version 1 with one `missions` table keyed by `MissionId`. A record carries the phase, the resolved application snapshot, ticket indexes (`id`, `application`, `status`, `blockers`), role Session ids, optional spec path and mission branch, per-application branches, return marks, and creation/update timestamps. Ticket file contents stay in the unit; the record stores only indexes and edges. Records are validated by the domain schema on every durable write and on open, so a record written directly through the domain handle must satisfy the same shape.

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

Nothing. This package registers no tool, prompt section, Session event, or other model-facing surface; its `mission` Remote namespace serves the browser list and create calls only.

#### Token effect

Zero direct tokens: no model request reads a Mission record, and the service appends nothing to a prompt.

#### KV Cache effect

None. The package never adds to, replaces, or reorders model request tokens, so it cannot invalidate a reusable prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **No role Sessions or worktrees** — this slice stores records and registry snapshots only. Architect, lead, and executor Sessions, worktree creation, branch setup, merges, and return handling are later slices; the record already carries the fields they will fill.
- **List and create only** — the Remote namespace exposes no open, rename, phase transition, or delete call yet. The page reads summaries from `list`; every record mutation beyond creation has no service API.
- **Unbounded list** — `list` reads every Mission in one table pass and returns the complete set; there is no pagination or filter because the page lists all Missions.
- **Load-time configuration only** — the repository, application registry, role routes, executor policy, and validation pool are fixed for the life of the plugin. Changing them requires reloading the plugin.
- **No model-facing surface** — nothing in this package reaches a model request; any future Mission tool or prompt contribution belongs to the slice that introduces it.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

This package is the first slice of Mission mode. Later slices extend the record and add service operations; keep the domain schema and the wire types consistent when they do. Tests boot a real Cordis Context, a real `DomainFacility` over `MemoryStorageBackend`, and a temporary repository with real application directories, so configuration resolution and restart durability run without mocks. The package deliberately registers no model-facing surface; add the Model Experience entry when a slice introduces one.

</details>
