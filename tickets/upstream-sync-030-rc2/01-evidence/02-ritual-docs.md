# 02-ritual-docs — Г2 / К1.2

Дата: 2026-12-14. Изменения приготовлены до мержа тега.

## scripts/fork-merge-ritual.sh

Дифф — [`02-ritual.diff`](02-ritual.diff).

- `GENERATED_CONFLICTS`: удалены `docs/graph-atlas.md`, `docs/event-producer-consumer.md`, `docs/event-producer-consumer.zh.md`, `docs/event-producer-consumer.i18n.yaml` (удалены апстримом); добавлены точные пути `docs/persistence-changes/historical-formats/README.md`, `docs/persistence-changes/historical-formats/README.zh.md`, `docs/persistence-changes/historical-formats/README.i18n.yaml`, `docs/persistence-changes/README.i18n.yaml`, `THIRD_PARTY_NOTICES.md`.
- docs-фаза: после генераторов добавлен `pnpm run verify-persistence-formats --write`; перезапись pairing идёт `pnpm run verify-translation-pairing --write docs/config-catalog.md docs/persistence-catalog.md docs/capability-seams.md docs/agent-lifecycle.md docs/tool-execution-pipeline.md` (вместо удалённой пары `event-producer-consumer`), затем те же пять пар перепроверяются без `--write`.

## Ссылки на удалённые доки

Дифф — [`02-docs.diff`](02-docs.diff).

- `docs/README.md`: сняты строки про `event-producer-consumer.md`, `graph-atlas.md`, `module-graph.md`.
- `docs/AGENTS.md`: из перечня генерируемых ссылок снят `module-graph.md`.
- `packages/README.md`: ссылка `docs/module-graph.md` заменена фразой про генерацию графа по требованию (`pnpm run gen-module-graph`, `--out <path>`); парная строка `packages/README.zh.md` обновлена так же, `packages/README.i18n.yaml` перезаписан командой `pnpm run verify-translation-pairing --write packages/README.md`.

## Протокольные доки

- `docs/ops/fork-upgrade.md`: гейт пробы описывает отложенную визуальную половину (решение оператора, причина в отчёте мержа, вердикт — живая проба после мержа) и порядок «строки профиля → база → engines → проба» с неизменностью профиля и манифестов после подготовки; гейт ритуала — перегенерация исторических форматов через `verify-persistence-formats --write`, ручной мерж тега фазами в порядке ритуала (без `actions`).
- `docs/reference/fork-merge-ritual.md`: ритуал мержит только `upstream/master`, тег — вручную теми же фазами (baseline, probe, merge, install, audit, build, docs, verify, record, commit); порядок подготовки профиля/базы/engines; отказ от визуальной половины до мержа; новая docs-фаза и новый список `GENERATED_CONFLICTS`.
- `packages/fork/README.md`: шаги 4–6 — отложенная визуальная проба, порядок подготовки и ручной мерж тега, обновлённая docs-фаза ритуала.
- `.agents/notes/implemented/process/2026-09-08-fork-merge-ritual.md`: обновлены состав генерируемых конфликтов (persistence-changes/historical-formats, `THIRD_PARTY_NOTICES.md`), docs-фаза, порядок подготовки, ручной мерж тега и правило отложенной визуальной половины.

## Проверки (все exit 0)

- `bash -n scripts/fork-merge-ritual.sh` — синтаксис в порядке.
- `pnpm run test:docs` — `run-gates: 21 passed, 0 failed, 0 skipped`; лог [`02-test-docs.log`](02-test-docs.log).
- `pnpm run verify-persistence-formats` — `Persistence formats: v0 through v5 verified (6 complete references).`; лог [`02-verify-persistence-formats.log`](02-verify-persistence-formats.log).
- `pnpm run verify-translation-pairing` — `1361 pair(s) checked across all in-scope documentation, all consistent.`; лог [`02-verify-translation-pairing.log`](02-verify-translation-pairing.log).

## Bookkeeping юнита

Коммит `docs(kb): open the upstream-sync-030-rc2 unit with its projection gate and tickets` (2026-12-14 18:35 +02:00) лежит в `master` до ветки `sync/rc2`: в нём спека `docs/plans/upstream-sync-030-rc2.md`, тикеты `tickets/upstream-sync-030-rc2/`, строка спеки в `docs/plans/README.md` и исключение в `scripts/translation-pairing.manifest.json`. Ветка `sync/rc2` не создана.
