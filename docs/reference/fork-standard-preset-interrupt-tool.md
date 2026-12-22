---
node_type: reference
title: Fork-local interrupt_agent setting in the standard preset
service: _platform
status: active
updated: 2026-12-22
tags: [fork, subagent, interrupt, presets, merge]
links:
  documents:
    - ../../packages/bundle/web-app/presets/standard.patch.yml
    - ../../packages/subagent/tool-subagent-control/src/index.ts
    - ../upgrade-guide/v0.2.2-rc.1/subagent-interrupt-default/guide.md
  part_of: [README.md]
  relates_to:
    - fork-merge-ritual.md
    - fork-profile-config-validation.md
---

# Fork-local interrupt_agent setting in the standard preset

This page records the upstream decision to disable the model-facing `interrupt_agent` tool in the shipped configurations, the fork's chosen way to restore it, and what an upstream merge must check before the setting is kept or revisited.

## Upstream state

The base bundle and the Web `standard`, `cordis`, and `ptc` presets set `config.interrupt: false` on their `tool-subagent-control` row; the fork merged that change with the upstream release. The plugin itself defaults to `interrupt: true`, the other three control tools remain registered, and `ctx.subagents.interrupt()` remains available. Models using these configurations no longer receive `interrupt_agent`; the upgrade guide [Built-in configurations disable agent interruption](../upgrade-guide/v0.2.2-rc.1/subagent-interrupt-default/guide.md) states the change and the migration steps.

The upstream change recorded no rationale in the commit, the upgrade guide, or an Agent Note. It also added no replacement model-facing tool. A model cannot stop a descendant through the normal tool list; a user still stops a running child from the Web client, which calls the same service with user authority. The service remains the authority for both paths and checks that an ancestor caller is a live ancestor of the target.

The tool registration lives in [tool-subagent-control](../../packages/subagent/tool-subagent-control/src/index.ts). `apply` registers `interrupt_agent` unless `config.interrupt === false`, and the tool passes `exec.agent` as the ancestor authority to `ctx.subagents.interrupt()`. Removing the tool removes the model's only programmatic route to that service; it does not remove the service or its permission checks.

## Fork decision

The fork chooses to restore the tool by editing the shipped standard preset directly, not by overriding the preset in a profile patch.

- The edit is one value in [standard.patch.yml](../../packages/bundle/web-app/presets/standard.patch.yml): the `tool-subagent-control` row under the `delegation` group changes `interrupt: false` to `interrupt: true`. On 2026-12-22 that line still holds `interrupt: false`; this page records the decision and the merge check, not an already-applied edit.
- A profile patch that targets `preset-standard` replaces its whole `config` and requires copying the complete plugin list. The [profile patch gotcha](fork-profile-config-validation.md) explains that replacement rule. That copy would need manual synchronization after every upstream preset change, so this fork avoids it.
- A profile patch that targets the host-level `tool-subagent-control` row is also unsuitable. The Host row is disabled because presets own the delegation tools, and re-enabling or inserting another copy at the host layer exposes all four control tools to every preset, including `minimal` and `chat`.
- A dedicated host-level plugin with only `interrupt_agent` avoids copying the preset but adds another fork-local package to maintain. The fork keeps the one-line upstream edit instead and accepts the upstream conflict when the preset changes.

## Merge attention

Before accepting an upstream merge, check these points:

1. Open [standard.patch.yml](../../packages/bundle/web-app/presets/standard.patch.yml) and find the `tool-subagent-control` row under `delegation`. If the file came from upstream, the row may again say `interrupt: false`; restore `interrupt: true` only if the fork still wants the tool.
2. Check whether upstream changed `interrupt_agent`, its `Config`, its authority rules, or `tool-subagent-control` registration. If upstream replaced interruption with another tool or an opt-in mechanism, adapt the fork to the new mechanism instead of restoring the old tool.
3. Check whether upstream changed the shipped presets or introduced a supported partial override. If a partial preset edit exists, prefer it over editing the shipped file.
4. Expect the tool inventory to differ from upstream while this edit is active. Upstream tests and snapshots assert the absence of `interrupt_agent` in the shipped presets; a merge that restores those expectations needs an explicit decision about the fork's divergence and its snapshot updates.
5. Confirm the other shipped presets (`cordis`, `ptc`) still have the upstream value unless the operator explicitly asks to enable them as well.

## Verification

After enabling the line and restarting the Host profile, create a new Session. Existing Sessions retain the preset revision with which they were created. Confirm that the model sees `interrupt_agent`, `send_message`, `list_agents`, and `wait_agent`, and that the tool card renders for a running local subagent. The plugin's tests in `packages/subagent/tool-subagent-control/tests` prove the service authorization and the tool behavior with interruption enabled.
