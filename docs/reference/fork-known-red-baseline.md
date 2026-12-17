---
node_type: reference
title: Known-red baseline in the fork's test lanes
service: _platform
status: active
updated: 2026-12-17
tags: [testing, fork, baseline, lanes]
links:
  part_of: [README.md]
  relates_to:
    - ../testing.md
    - fork-gui-test-loop.md
    - ../ops/fork-upgrade.md
---

# Known-red baseline in the fork's test lanes

A baseline red is a failure that already exists on the untouched base commit, so it cannot be attributed to the change under review. The label requires the same failure on the base commit, in an isolated rerun, and in the owning package; a test that passes one of those checks is a stale pin, an environmental condition, or a load flake, and is classified as such rather than as a product defect. A unit records its own baseline reds with evidence in `tickets/<slug>/hooks.md` and reports them as named gaps; [GUI development test loop](fork-gui-test-loop.md) owns the local lane rules, [the upgrade runbook](../ops/fork-upgrade.md) the merge-time rules, and [testing.md](../testing.md) the tier policy.

## Current baseline

The tree after the `dsh-v0.3.0-rc.2` merge (base record in [packages/fork/upstream-base.json](../../packages/fork/upstream-base.json)) carries no baseline red: the pre-merge `master` was red in `pnpm run fork:invariants` on the table-lightbox `.preview` rule in the client primitives (a neutral hairline beside elevation); the merge dropped that border from the rule, which is what closes the red, and moved the stylesheet under the package's client face. `test:snapshot` on the merge branch is green (329 passed, 3 skipped of 332) after the v4 corpus policy and refreshed fixtures; [issues/01](../../issues/01-session-resume-v4-and-model-switch.md) is closed. The base commit runs that lane green (276 passed, 3 skipped), so a merge-time failure here is an adaptation defect, not a baseline red. The `dsh-v0.2.2-rc.5` tree had no known-red tests. The last full-lane checkpoint, 2026-11-22, ran `test:web:ci` in CI order: a clean serial stage, then 253 passed / 3 skipped across 256 files (1101 passed / 26 skipped), no failures; the same change set kept `test:docs` at 21/21 and `rescope-vendor:check` verified. The most recent full `test:gui` evidence, a 2026-11-19 run on a merged tree, finished 14,327 passed / 2 skipped with no failures. `test:gui`, the replay web lane, and the full unit lane stay opt-in per the loop page: a unit that skips one names the gap in its report, and skipping is not a baseline exemption.

## Closed reds

30 web pool files had been red since the rc.3 merge (re-checked on the base commit 2026-11-16). The 2026-11-20/22 sweep closed them under the operator's "fix everything" decision with a mechanical criterion: a golden diff may contain only the intended fork-UI signatures (Delete session, queue-dock, reply-card, subagent `cwd`, compact session pill), and any other diff blocks the refresh. The same sweep closed `hmr-live` (the page inherited the host browser locale; pinned `en-US`), `client-plugin-live` (stale golden plus a hardcoded menu list, diff exactly one `Delete session` line), and `rescope-vendor:check` (two false positives covered by the documented `GENERIC_SKIPS` category), and removed `session-drag-scroll`, whose upstream feature this fork does not carry. The foreign `test:gui` failures recorded on 2026-11-12 (`ui-settings-account` ×2, `ui-deliverables` review-tab) do not reproduce in isolation or by package.

## Return conditions

A red in a lane comes back as a question: rerun it in isolation, then run its package, and only a failure that survives both and reproduces on the base commit re-enters the baseline. The two `rescope-vendor` skips leave when upstream rewrites the named sites. A full `test:web` lane counts as current only while both its serial and pool stages are green.

Evidence: [sweep report](../../tickets/web-red-sweep-2026-11-20/report.md) and [remaining-reds report](../../tickets/web-red-sweep-2026-11-20/remaining-reds-report.md).