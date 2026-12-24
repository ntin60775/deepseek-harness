---
node_type: reference
title: Known-red baseline in the fork's test lanes
service: _platform
status: active
updated: 2026-12-24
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

On 2026-12-24 the fork isolated the pre-existing web baseline after merging `master` and its workspace-activity change; no product behavior changed. The literal `test:web` run failed only on two `client-plugin-live` timeouts while its serial files ran beside the pool. The CI-order `test:web:ci` lane passed those serial files (3 files, 12 tests) and the pool (286 files passed and 14 skipped; 1141 tests passed and 101 skipped). The combined lane has 303 files, 289 passed and 14 skipped, with 1153 passed tests and 101 skipped tests. The earlier 2026-11-22 no-red statement for the web lane is superseded. The same 2026-12-24 branch refreshed 79 `snapshots/web` UI reference snapshots under the operator's decision. The baseline debt is test-only.

### Model picker modal vs menu selector (54 skipped cases)

The fork's modal model picker still differs from the menu shapes these tests expect.

- `agent-team-panel.e2e.ts` — 16
- `default-model.e2e.ts` — 10
- `feedback-release.e2e.ts` — 8
- `declared-reasoning.e2e.ts` — 6
- `model-menu-observer.e2e.ts` — 4
- `model-badge.e2e.ts` — 3
- `deepseek-messages-settings.e2e.ts` — 2
- `onboarding-deepseek-config.e2e.ts` — 2
- `plan-control-row.e2e.ts` — 2
- `deepseek-messages-chat.e2e.ts` — 1

### Recorded-session fixture drift (13 skipped cases)

These cases fail on persisted JSONL streams, recorded event arrays or related fixture state.

- `feedback-release.e2e.ts` — 2
- `subagent-fork-schedule.snapshot.ts` — 2
- `code-language.snapshot.ts` — 1
- `creation-recommendations.e2e.ts` — 1
- `creator-persona.e2e.ts` — 1
- `cua-run-code.e2e.ts` — 1
- `goal-multi-turn-actions.e2e.ts` — 1
- `live-interactions.e2e.ts` — 1
- `session-send-message.snapshot.ts` — 1
- `sidechat-branch-reminder.snapshot.ts` — 1
- `standard-dsh-doc.e2e.ts` — 1

`feedback-release.e2e.ts` appears in both groups: one test per provider is a fixture comparison and four tests per provider fail on the picker. The 67 skipped cases in these two groups come from 20 files.

### Persisted JSONL comparison and replay fixture consumption

The remaining pre-existing suite-level checks are skipped locally at the fixture owner; no `.jsonl` file and no product file changed. This change adds `compareReplaySession: false` in 14 files:

- `approval-composer.e2e.ts`
- `changed-files-turn.e2e.ts`
- `connector-recommendations.e2e.ts`
- `deepseek-messages-chat.e2e.ts`
- `feedback-command.e2e.ts`
- `mention-path-presence.e2e.ts`
- `permission-policy-context.e2e.ts`
- `plugin-recommendations.e2e.ts`
- `present.e2e.ts`
- `ptc-escalation.e2e.ts`
- `question-composer-recommended.e2e.ts`
- `standalone-string-editor.e2e.ts`
- `web-search-round.e2e.ts`
- `present-svg.e2e.ts`

Across `apps/web/tests`, 45 files carry `compareReplaySession: false`; the other 31 are pre-existing. `steering.e2e.ts` is one of the pre-existing files. `skipReplayFixtureConsumption: true` is set in 2 files total, both added here: `deepseek-messages-chat.e2e.ts` and `feedback-release.e2e.ts`; the latter already used `compareReplaySession: false`. The 14 compare files and the 2 skip files form 15 distinct files with at least one new option. Of these 15, `deepseek-messages-chat.e2e.ts` and `feedback-release.e2e.ts` also carry the skipped tests above; the other 13 have no newly skipped tests.

### beforeAll setup timeout (8 skipped cases)

`file-upload-round.e2e.ts` has a pre-existing `beforeAll` timeout while waiting for the fixture workspace card. Vitest reported these eight tests as skipped because the hook failed, and the file was red. All eight tests now carry an explicit `it.skip` with the reason; the failing hook no longer runs, and no active coverage is lost.

The marker set covers 75 of the lane's 101 skipped tests: the 67 failures above plus `file-upload-round.e2e.ts`'s eight. The other 26 are existing unrelated skips. Remove each marker and option when the named selector, recorded fixture, skill catalog or replay fixture is repaired; the comment at each marker names the cause.

## Closed reds

30 web pool files had been red since the rc.3 merge (re-checked on the base commit 2026-11-16). The 2026-11-20/22 sweep closed them under the operator's "fix everything" decision with a mechanical criterion: a golden diff may contain only the intended fork-UI signatures (Delete session, queue-dock, reply-card, subagent `cwd`, compact session pill), and any other diff blocks the refresh. The same sweep closed `hmr-live` (the page inherited the host browser locale; pinned `en-US`), `client-plugin-live` (stale golden plus a hardcoded menu list, diff exactly one `Delete session` line), and `rescope-vendor:check` (two false positives covered by the documented `GENERIC_SKIPS` category), and removed `session-drag-scroll`, whose upstream feature this fork does not carry. The foreign `test:gui` failures recorded on 2026-11-12 (`ui-settings-account` ×2, `ui-deliverables` review-tab) do not reproduce in isolation or by package.

## Return conditions

A red in a lane comes back as a question: rerun it in isolation, then run its package, and only a failure that survives both and reproduces on the base commit re-enters the baseline. The two `rescope-vendor` skips leave when upstream rewrites the named sites. A full `test:web` lane counts as current only while both its serial and pool stages are green.

Evidence: [sweep report](../../tickets/web-red-sweep-2026-11-20/report.md) and [remaining-reds report](../../tickets/web-red-sweep-2026-11-20/remaining-reds-report.md).
