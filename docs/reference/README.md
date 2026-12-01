---
node_type: index
title: Fork-local capability references
service: _platform
status: active
updated: 2026-12-01
tags: [kb, reference, fork]
links:
  part_of: [../README.md]
---

# Fork-local capability references

Each page here records one capability or adaptation this fork carries on top of `upstream/master`: what differs, where the owning contract lives, and which check proves it. Type definitions stay on [subsystems/](../subsystems/README.md) pages, package contracts on package READMEs, and decision rationale in [Agent Notes](../../.agents/notes/README.md); a page below links those owners instead of restating them.

- [fork-web-search-zai.md](fork-web-search-zai.md) — the z.ai MCP web search and reader provider under `packages/fork/`, its credential, and how a profile selects it.
- [fork-web-launcher.md](fork-web-launcher.md) — the Linux desktop window that starts and stops this checkout's `dsh web` server, records why a server died, restarts it, and what it does not do.
- [fork-session-permanent-deletion.md](fork-session-permanent-deletion.md) — one permanent Session deletion traced from the sidebar action through the Remote command, storage removal, and registry cleanup, with its irreversibility limits and tests.
- [fork-merge-ritual.md](fork-merge-ritual.md) — the phase order of `scripts/fork-merge-ritual.sh`, what each upstream merge restores, and the script exceptions that keep fork-local surfaces alive.
- [fork-composer-model-picker.md](fork-composer-model-picker.md) — the composer's model chip, reasoning chips, and dialog picker that replace upstream's two-level menu, with the markers an upstream merge has to keep.
- [fork-build-and-gate-adaptations.md](fork-build-and-gate-adaptations.md) — edits to the catalog generators, the Model Experience gate, and the two TypeScript program manifests that fork additions require.
- [fork-gui-test-loop.md](fork-gui-test-loop.md) — the plugin/UI edit-verify loop off the full `test:gui` lane, the `test:gui:changed` selector, and the halved budgets plus nice-19 priority that let parallel sessions share the workstation.
- [fork-profile-config-validation.md](fork-profile-config-validation.md) — a profile patch row replaces an entry's whole `config`, the 2026-11-18 preset-registry outage it caused, and the required-entry and schema-dump guards that now catch it.
- [fork-package-adaptations.md](fork-package-adaptations.md) — the single-file differences in liveshare, conversation, feedback, both inspect catalogs, and the client test runtime, each traced to the fork's Session-deletion API.
- [fork-known-red-baseline.md](fork-known-red-baseline.md) — which failures count as baseline reds, the green 2026-11-22 lane checkpoint after the rc.5 merge, and the conditions that bring a red back into the baseline.
