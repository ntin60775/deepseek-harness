# 01-corpus-and-fixtures — политика корпуса и фикстуры (К7.1 / Г11)

Дата: 2026-12-17. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`, Node `v24.22.3`.

## База

До правок корпусная политика отвергала выбранное поколение v4: `scripts/session-snapshot-corpus.corpus.ts` падал с `session/office-progressive-ptc-scoped: selected Session generation v4 must be retained baseline v3 or current v5`, spec-тест `scripts/session-snapshot-corpus-policy.spec.ts` — 6 failed / 13 passed из-за отсутствия покрытия v4 в синтетических фикстурах, а фокусный прогон `office-|model-switch-compaction` — 9 failed / 1 passed / 253 skipped. Прежний полный лог базового прогона — [05-evidence/02-snapshot-current.log](../05-evidence/02-snapshot-current.log): 10 failed / 319 passed / 3 skipped (девять сценариев `office-*` и `model-switch-compaction` плюс падение корпусного теста), сценарии `office-*` и `model-switch-compaction` падали на устаревших fork-only v5-входах, `office-progressive-ptc-scoped` и `office-render-tools-ptc-scoped` — на устаревшем `system-prompt.expected.md`, `office-render-tools` и `office-render-tools-ptc` — на общем pin-заголовке.

## Политика корпуса

- `scripts/session-snapshot-corpus-policy.ts`: историческими базовыми поколениями объявлены v3 и v4 (`RETAINED_BASELINE_VERSIONS = new Set([3, 4])`); оба считаются в `baselineRoles`, покрытие `adjacent-migration` ставится каждому встреченному базовому поколению, сообщение об отвергнутом поколении называет `retained baseline v3/v4 or current v5`.
- `scripts/session-snapshot-corpus-policy.spec.ts`: v4 принят рядом с v3 и текущим v5, добавлены случаи «родитель/ребёнок v4↔v5», отвергнут уход всех прямых v4-входов (`Session corpus lacks v4 coverage`), доли baseline/current считаются с v4; устаревшая проверка потолка ролей приведена к действующему в форке `MAX_RETAINED_ROLES = 14`. Прогон: 22 passed — [corpus-policy.log](corpus-policy.log).
- `scripts/session-snapshot-corpus.corpus.ts`: имя теста корпуса называет «V3 and V4 replay input»; прогон — 4 passed — [corpus.corpus.log](corpus.corpus.log).
- `snapshots/AGENTS.md`: правило говорит о выборе retained V3 или V4 baseline и о требовании V3/V4-входов для прямого покрытия миграции.
- `packages/test-support/session-snapshot/README.md`, `README.zh.md`: формулировка о «retained V3 or V4 baseline»; пара переснята в `README.i18n.yaml`, проверка `pnpm run verify-translation-pairing packages/test-support/session-snapshot/README.md` — 1 named pair consistent.
- `docs/reference/fork-known-red-baseline.md`: базовая таблица known-red приведена к зелёному `test:snapshot` (329 passed / 3 skipped из 332) и закрытому `issues/01`.

## Фикстуры

Перед refresh удалены пять устаревших fork-only v5-файлов: `snapshots/session/model-switch-compaction/session.v5.jsonl`, `snapshots/session/office-authoring-checker/session.v5.jsonl`, `snapshots/session/office-progressive-native/session.v5.jsonl`, `snapshots/session/office-progressive-ptc/session.v5.jsonl`, `snapshots/session/office-skills/session.v5.jsonl`. Все пять пересняты из апстримных `session.v4.jsonl`; для `office-progressive-ptc-scoped` создан новый `session.v5.jsonl` и обновлён `system-prompt.expected.md` (в схемах `subagent` и `subagent_fork` появилось форковое поле `cwd`). `pnpm exec vitest run --config vitest.snapshot.config.ts snapshots/session/headless.snapshot.ts -t 'office-|model-switch-compaction'` (refresh) прошёл 10/10, затем replay — 10 passed / 253 skipped (девять целевых сценариев и контрольный `office-skills-no-renderer`) — [focused-nine.log](focused-nine.log).

Изменённые ожидания — ровно шесть v5 (`model-switch-compaction`, `office-authoring-checker`, `office-progressive-native`, `office-progressive-ptc`, `office-skills`, новый `office-progressive-ptc-scoped`) и один prompt `office-progressive-ptc-scoped/system-prompt.expected.md`; `git diff --name-only` не содержит ни одного `*.v4.jsonl`, исторические генерации и `writer.expected.jsonl` не тронуты.

## Рантайм

Правок рантайма нет: изменены только скрипты политики/тестов, документация, фикстуры и трекер. Восстановление объявленных тулов проверено существующим тестом `packages/document/tool-document/tests/activation.spec.ts` — 26 passed — [activation.log](activation.log); он покрывает старые имена `office_*`, а `restore()` уже читает объекты-схемы. Фокусные прогоны девяти сценариев зелёные, оба предполагавшихся рантайм-дефекта из [issues/01](../../../issues/01-session-resume-v4-and-model-switch.md) не воспроизводятся; механика — в [06-evidence/00-pre-investigation.md](../06-evidence/00-pre-investigation.md), раздел К7.1.

## Пробелы

- Роли `reviewer-code` и `reviewer-tests` в ревью-панели не запускались по решению оператора 2026-12-17.
- Полный `test:gui`, replay-лайн `test:web` и unit-лайн целиком не гонялись — рамки юнита.
- `:3080` не перезапускался; значения commit id в отчёт не переносились.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- Push не делался — вне рамок тикета; коммиты остаются на `sync/rc2`.
