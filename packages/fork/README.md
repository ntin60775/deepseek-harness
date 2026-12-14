---
description: "The fork/ package group: fork-local integrations that live in this checkout but are not upstream product packages."
kind: "package-group"
---

# fork/ — fork-local integrations

## Summary

Packages under `packages/fork/` exist for this fork's operating environment, not for upstream release. They stay out of shipped profiles until a fork profile selects them, are `private`, and use the `@local` scope so they cannot be mistaken for product packages. Each entry names the capability it attaches to and the service it depends on. Upstream merges leave the group untouched; the merge ritual regenerates the catalogs that include it.

## Table of Contents

- [Packages](#packages)
- [Upstream upgrade protocol](#upstream-upgrade-protocol)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

No package currently lives here. An entry stays `private`, uses the `@local` scope, and never joins a shipped profile.

-----

<a id="upstream-upgrade-protocol"></a>
## Upstream upgrade protocol

A merge is not an upgrade: the fork carries packages, external plugins, and machine-local profile rows that upstream never sees, and upstream releases move the surfaces they attach to. Each upstream release is first a decision — what it fixes or adds against what the fork pays to absorb it — and only then a merge. The fork follows `-rc.N` and stable upstream tags; an `-alpha.N` target stops the ritual before any merge, and only `FORK_ALLOW_ALPHA=1` overrides that. Every upstream release goes through these gates in order, and the merge is done only when the audit is green and the UI surfaces were checked in a running Web session.

1. `pnpm run fork:upgrade-audit` measures from the fork's merge base with `upstream/master` and lists new and changed upgrade guides, the files both sides touched, and the fork's packages, external plugins, and profile patches. The tag in [`upstream-base.json`](upstream-base.json) names the release line; a tag outside `HEAD` prints the commits and guides it hides. It fails (`--strict`) on a fork plugin slot the merged tree no longer declares and on a profile row whose package or subpath no longer resolves.
2. Read every listed upgrade guide before adapting anything. A guide entry that names a removed slot, tool, package, export, or default is an adaptation task in the same change, not a note.
3. Adapt the fork surfaces: `packages/fork/*`, the external plugins under `DSH_FORK_PLUGIN_DIRS` (default `~/home/dev/dsh-plugins`), and the `~/.dsh` profile patch rows. Rebuild each external plugin after its source changes.
4. Check the UI surfaces in the probe host from step 5: the Session header and its Session panel toggle, the composer dock, the Plugins page, the Settings pages the profile overrides, and every screen a fork plugin renders. The OMP theme's element classifier runs in step 6 and catches a moved or removed carrier; the probe pass covers what the classifier cannot see, such as a plain button whose slot stayed the same or a composer whose stylesheet now paints a nested card. A silent break has no failing gate, so the verdict belongs in the merge report. An operator decision may defer this pass to the post-merge live probe — for example, when the OMP theme is adapted only after the merge; the merge report then names the refusal and its reason, and the post-merge live probe carries the verdict.
5. Probe the target tree: `scripts/fork-premerge-probe.sh <tag|branch>` builds the target in a scratch worktree, copies the installed profiles into a throwaway `DSH_HOME`, boots a second host, and fails when a `link:`-resolved plugin is skipped, when its `engines.dsh` excludes the target version, when a plugin fails to import, or when a profile stops composing. Bundles this repository owns are absent from the target by construction, so their skip is printed as expected and their adaptation stays with post-merge `typecheck` and the profile audit. `--serve` keeps the host up for the visual pass in step 4; `FORK_SKIP_PREMERGE_PROBE=1` replaces the whole probe with a printed named substitution. The probe follows the profile baseline: profile rows are final before the baseline is recorded, a plugin's `engines.dsh` range is widened to accept both the current host and the target after the baseline and before the probe, and neither the profile nor the plugin manifests change after that preparation until the target host switches. The script merges `upstream/master` and takes no tag target, so a release tag is merged by hand with the same phases in order.
6. Run `scripts/fork-merge-ritual.sh`. It records the profile-inventory baseline and runs the probe before it merges, so a red probe leaves no merge commit; then it installs, runs this audit in strict mode, runs the fork invariant lane (`pnpm run fork:invariants`) and the theme's `verify/classify.mjs --strict` against the merged tree (set `DSH_THEME_AUDIT_DIR` when the theme is not at `~/home/dev/dsh-plugins/theme-omp`), then builds, regenerates catalogs and notices, refreshes the historical persistence-format facts and the regenerated pairing records, and verifies typecheck, constraints, the shared static lane (`pnpm run check:ci:static`), doc gates, GUI units, and snapshots. The generated client slot catalog (`packages/extensions/cordis-client-runner/src/client/slot-catalog.ts`) is on the ritual's generated-conflict list and returns through `gen-client-catalog`. `FORK_SKIP_FULL_GUI=1` replaces the full `test:gui` lane with a printed named substitution; focused runs and the live UI pass carry the evidence, and the report names the gap.
7. Record the merged upstream release tag and date with `pnpm run fork:upgrade-audit --record-base`; the ritual does this itself on a green run, so a hand-run merge must do it explicitly. Push only after the audit and the UI check pass.

The strict audit is the mechanical gate. The UI check is the part no gate covers, so a green audit without it still leaves the upgrade incomplete.

Every named surface carries one evidence command: in-tree fork packages through `typecheck` and the build, profile rows through the recorded inventory, external plugins and the theme through the classifier plus the live pass, and consumers outside this repository (1C-DSH, OntoShip, Unica) through their own live contract, because they compile against published `@deepseek-ai/dsh-*` packages and keep their own `node_modules`. A surface without a command that proves it is reported as unchecked, and a gate with nothing to compare against counts as missing rather than passing.

-----

<a id="related-documentation"></a>
## Related documentation

- [Web subsystem](../../docs/subsystems/web.md) — the seam these providers register into.
- [Fork upgrade runbook](../../docs/ops/fork-upgrade.md) — the operational procedure for a new upstream release, including the theme classifier and the live UI pass.
- [Fork merge ritual rationale](../../.agents/notes/implemented/process/2026-09-08-fork-merge-ritual.md) — why upstream merges run `scripts/fork-merge-ritual.sh` and what it restores.

## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The group carries no product-package clock: entries may lag upstream API churn because only this fork's owner upgrades them. Keep each package's tests and README current; the fork merge ritual regenerates `docs/config-catalog.md`, which includes these packages' `Config` schemas. Workstation surfaces recorded here so root `AGENTS.md` stays under its word ceiling: Web UI refinements live in the `web`-profile bundle `/home/prog7/home/dev/dsh-plugins/ui-refinement` (balance widget; README there), and `~/.local/bin/pnpm` wraps the checkout's pnpm for `plugin_manager`. `scripts/check-workspace-constraints.ts` exempts this group from release-member policy — a fork-local edit the merge ritual preserves — and `scripts/verify-locale-metadata.ts` skips it, because a fork-local package's metadata is maintained in English and Russian only. The ritual composes every installed profile and records its entry and tool inventory in `.scratch/fork-upgrade/profiles.json`; a lost entry or tool fails the next merge, and `invalid config:` rows block the record.

</details>
