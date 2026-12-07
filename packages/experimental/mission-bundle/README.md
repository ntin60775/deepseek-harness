---
description: "Run Mission mode from the Plugins page: design a task across applications, build each application in its own executor Session, and merge by mission."
kind: "package-bundle"
---

# @deepseek-ai/dsh-mission-bundle

English | [中文](README.zh.md)

## Summary

Turn one task into a unit. An architect Session designs the change across the applications of a registry, the lead slices it into tickets per application, and one executor Session per application builds its tickets in its own worktree and branch. The Mission merges the application branches in edge order and closes the unit. Enable Mission mode on the Web or Desktop Plugins page; shipped profiles leave it disabled, and a deployment supplies the mission configuration in its own profile patch.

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

Open Plugins, switch the Mission mode bundle on, and switch its `mission` and `ui-missions` rows on. The profile must already carry the mission configuration: the bundle names no repository, application registry, or role routes because only the deploying profile knows them. A profile patch supplies the five groups of the `mission` row's config — `repository`, `applications`, `roles`, `executor`, and `validationPool` — and mounts the worktree runtime the executors allocate their checkouts with:

```yaml
- insert:
    - id: worktrees
      name: '@deepseek-ai/dsh-experimental-worktree'

- id: mission
  config:
    repository: /absolute/repository
    applications:
      - name: web
        path: apps/web
    roles:
      architect: { provider: deepseek-official, model: deepseek-v4-flash }
      lead: { provider: deepseek-official, model: deepseek-v4-flash }
      executor: { provider: deepseek-official, model: deepseek-v4-flash }
    executor:
      sandboxMode: workspace-write
    validationPool:
      - { provider: deepseek-official, model: deepseek-v4-flash }
      - { provider: deepseek-anthropic, model: claude-sonnet-4-5 }
      - { provider: deepseek-official, model: deepseek-v4-flash, reasoningEffort: high }
```

Switching the `mission` row on without that configuration fails the row at load with the loader's named configuration error; there is no built-in fallback registry. Once the row runs, Configure on its page edits the same five groups and writes them to the profile. The configuration is read when the plugin loads, so a saved change takes effect after the next reload.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

[`cordis.patch.yml`](cordis.patch.yml) inserts the two mode rows with `disabled: true`; later profile patches override them by id, and the Plugins page switches each row. The `mission` row is the Host service: the durable Mission domain, the architect Session, the preflight verdict, slicing, executor spawn, pass review, and the edge-ordered merge. The `ui-missions` row is the browser page and sidebar entry. The five configuration groups are declared volatile in the Host package's settings namespace, which lets the row's page edit them without remounting the plugin; the plugin still resolves them once at load, so the page names the reload the change needs. The worktree runtime is not part of this bundle: the deployment mounts it in the same patch layer that enables the rows.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Mission Host package](../mission/README.md) — the durable domain, configuration, executor policy, and merge rules.
- [Missions page](../client-ui-mission/README.md) — the page, its cards, and the stored tab stop.
- [Worktree runtime](../worktree/README.md) — the checkouts executor Sessions run in.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the [Mission Host package](../mission/README.md#model-experience): each Mission creates architect, lead, and executor Sessions whose prompts and tools belong to that package. The bundle itself adds no request content.

#### KV Cache effect

None directly; the Host package owns cache effects from its role prompts and the six mission tools. Switching the rows changes which Sessions exist, not the prefix of an existing Session.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Deployment configuration is mandatory** — the bundle ships no repository, applications, roles, executor policy, or validation pool; enabling the `mission` row without a profile patch fails at load, while the `ui-missions` page row mounts without configuration.
- **Configuration is load-time** — the Configure page writes the profile, but the running Host keeps the configuration it resolved; reload the page after saving.
- **The worktree runtime is a separate row** — the bundle mounts only the mode's own two rows; a deployment that enables them also mounts `@deepseek-ai/dsh-experimental-worktree`.
- [Mission Host limitations](../mission/README.md#known-limitations-and-deferred-work) and [page limitations](../client-ui-mission/README.md#known-limitations-and-deferred-work) apply.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
