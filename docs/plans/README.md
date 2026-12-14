---
node_type: index
title: Draft specs and tickets
service: _platform
status: active
updated: 2026-11-30
tags: [kb, plans, tickets]
links:
  part_of: [../README.md]
---

# Draft specs and tickets

`docs/plans/` holds the durable spec of one unit: goal, "готово" carriers, scope, constraints, and context. The `grilling` skill writes a draft here, `to-tickets` slices it, and `ship` executes one ticket per run.

- [verify-md-wrap-kb-scope.md](verify-md-wrap-kb-scope.md) — narrow the `verify-md-wrap` corpus so knowledge-base carrier files stop failing the DSH prose rule.
- [doc-budgets-ontoship-region.md](doc-budgets-ontoship-region.md) — split the root `AGENTS.md` word budget between its body and the knowledge-base region the `init` skill writes.
- [transcript-readability.md](transcript-readability.md) — separate machine work, agent speech, and the final answer in the visible transcript; keep the todo list live during work.
- [subagent-route-visibility.md](subagent-route-visibility.md) — show each subagent's recorded model selection (`provider/model` + effort) as a catalog row line and a spawn-card chip.
- [upstream-sync-rc3.md](upstream-sync-rc3.md) — merge upstream `0.2.2-rc.3` into the fork, restore the fork surfaces, and turn the UI element classifiers into a checked table.
- [upstream-sync-rc5.md](upstream-sync-rc5.md) — merge upstream `0.2.2-rc.5` into the fork, pin the search provider the upstream base stopped fixing, and make `fork:upgrade-audit` measure from the fork's merge base instead of the release tag.
- [upstream-sync-030-rc2.md](upstream-sync-030-rc2.md) — merge upstream `0.3.0-rc.2` into the fork on `sync/rc2`, restore the fork surfaces and external plugins, and raise the OntoShip `engines.dsh` requirement before the merge.
- [mermaid-fence-render.md](mermaid-fence-render.md) — render ` ```mermaid ` chat fences as SVG diagrams through an opt-in `ui-mermaid` fence layer: one card mode, fit-based wide handling, DOMPurify-sanitized output.
- [mermaid-shipped-default.md](mermaid-shipped-default.md) — enable the `ui-mermaid` row in the shipped web-app roster so diagrams render out of the box, with a promotion clause in the opt-in policy and an upgrade guide.
- [mermaid-viewer-scale-zoom.md](mermaid-viewer-scale-zoom.md) — open the fullscreen mermaid viewer at the chat's live scale with vector SVG, overflow scrollbars, and +/− zoom; extract the lightbox chrome into a shared LightboxShell.
- [gui-test-loop-policy.md](gui-test-loop-policy.md) — keep the plugin/UI edit-verify loop off the full `test:gui` lane: halved local vitest and gate worker budgets under the 48/12 caps, nice-19 priority for heavy local runs across parallel sessions, a `test:gui:changed` selector, and a fork-local loop policy that replaces the client check ladder's full-lane rung.
- [mission-mode.md](mission-mode.md) — a Missions mode where one task becomes a unit: preflight verdict, architect design split across the application registry, executor Session per application in its own worktree, and merges by dependency edges performed by the mission.
- [mission-harness-session-rollback.md](mission-harness-session-rollback.md) — make the Mission test harness roll a Session back when Agent setup throws, so the acceptance test that claims "no Session left behind" proves it and issue #18 closes with its real cause.
- [mission-mode-promote.md](mission-mode-promote.md) — promotion of Mission mode from the experimental group to the product composition: optional product policy, roster without the Experimental badge, upgrade guide and user docs; the rows stay opt-in.
