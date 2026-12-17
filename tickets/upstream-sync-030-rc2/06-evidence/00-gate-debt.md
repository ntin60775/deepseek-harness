# 00-gate-debt — долг гейтов и история форматов (К6.1 / Г10)

Дата: 2026-12-17. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`, Node `v24.22.3`.

## База

На базе тикета `pnpm run check:ci:static` был красным на четырёх гейтах из 78: `typed errors` (20 мест), `no new nested conditionals` (10), `no new deprecated API uses` (1), `persistence type history` (1); `pnpm run doc-sync` падал на том же корне истории форматов. Лог базового прогона — [05-evidence/01-ci-static.log](../05-evidence/01-ci-static.log), сводка — [05-evidence/01-gates.md](../05-evidence/01-gates.md).

## Что исправлено

### typed errors — 20 мест

Три места переведены на `HarnessError`: `packages/experimental/mission/src/config.ts:131` (`MissionConfigError` теперь наследует `HarnessError`, код сохранён), `packages/session/session-persistence-sqlite/src/codec.ts:64` (код `SESSION_STORAGE_CORRUPT`), `packages/session/session-persistence-jsonl/src/index.ts:1766` (код `SESSION_STORAGE_CORRUPT`). Остальные 17 мест получили локальную пометку `/* plain-error: причина */` по классификации из [00-pre-investigation.md](00-pre-investigation.md): `packages/api/session-controller/src/agent.ts:488`, `packages/api/session-controller/src/client/sessions/service.ts:110`, `packages/boot/app-boot/src/config-schema/collect.ts:111`, `packages/client/ui-mermaid/src/client/MermaidFenceLayer.tsx:87`, `packages/client/ui-mermaid/src/client/sanitize.ts:24`, `packages/client/ui-mermaid/src/client/svg.ts:48`, `packages/client/ui-mermaid/src/skill.ts:30`, `:32`, `:34`, `:35`, `:36`, `packages/client/ui-settings-account/src/client/formatBalance.ts:22`, `packages/experimental/mission/src/index.ts:1409`, `:1411`, `packages/llm/llm-deepseek/src/config.ts:212`, `:217`, `:271`.

### no new nested conditionals — 10 мест

Переписаны операторами ветвления, подписями не подпорчены: `packages/client/ui-chat/src/client/chat/AssistantMarkdown.tsx:169`, `packages/client/ui-model-selection/src/client/ModelSelect.tsx:309`, `:520`, `:572`, `packages/client/ui-model-selection/tests/model-select.client.spec.tsx:441`, `packages/client/ui-workspace/src/client/session-actions/DeleteSession.tsx:112`, `packages/experimental/mission/src/index.ts:868`, `:876`, `packages/llm/llm/src/content-inspection.ts:36`, `packages/session/session-format-v3-to-v4/src/validation.ts:23`.

### no new deprecated API uses — 1 место

`packages/experimental/mission/src/index.ts:1257`: `sessionProjections.snapshot(session, ['sessionStats'])` заменён на объявленную замену `sessionProjections.getProjections(session, ['sessionStats'])`.

### История форматов

`docs/persistence-changes/2026-12-03-session-origin-mission.md` и `.zh.md`: predecessor для `JsonlHeaderLine` и `SessionHeader` переведён на `2026-12-03-session-origin-rewind`, after-digests взяты из текущего инвентаря. Цепочка стала линейной: `initial → side-session-origin → rewind → mission`. `docs/persistence-changes/2026-12-03-session-origin-mission.schema.json` пересобран как текущее подмножество `SessionHeader` и `JsonlHeaderLine`; описание и совместимость в паре уточнены до четырёх origin-значений (`subagent`, `side`, `rewind`, `mission`), bilingual-запись переснята. `docs/persistence-changes/finalized/v5.json` пересобран через `createPersistenceFinalizationCheckpoint` под линейную цепь: 41 accepted record, 68 roots; старый check-файл CLI `--update` не принимает.

### Baseline

Новых разрешений в `scripts/*.baseline.json` нет. После правок прогнан `--prune`; устаревшие записи удалены, счётчики изменились только удалением: `typed-errors.baseline.json` — 1 запись, `no-nested-ternary.baseline.json` — 9 записей, `no-new-deprecated-api-uses.baseline.json` — без изменений.

## Проверки

| команда | итог |
|---|---|
| `DSH_GATE_CONCURRENCY=1 pnpm run check:ci:static` | exit 0, 78 passed / 0 failed / 0 skipped, 670.36s — [01-ci-static.log](01-ci-static.log) |
| `DSH_GATE_CONCURRENCY=1 pnpm run doc-sync` | exit 0, 44 passed / 0 failed / 0 skipped, 413.81s — [02-doc-sync.log](02-doc-sync.log) |
| `pnpm run verify-typed-errors`, `verify-no-nested-ternary`, `verify-no-new-deprecated-api-uses`, `verify-persistence-changes` | exit 0; «no new», 68 roots match 41 history records — [05-targeted-gates.log](05-targeted-gates.log) |
| `pnpm exec vitest run --maxWorkers=1` по 12 unit-файлам затронутых пакетов | exit 0, 12 files / 144 tests passed — [03-focused-unit.log](03-focused-unit.log) |
| `pnpm exec vitest run` по 8 GUI-файлам затронутых пакетов | exit 0, 8 files / 149 tests passed — [04-focused-gui.log](04-focused-gui.log) |

## Ревью-панель

Сокращённая панель на раскладке OntoShip `fresh` по решению оператора 2026-12-17: `reviewer-spec` и `reviewer-kb` (код и тесты не ревьюились — названный пробел). Обе роли нашли P2: в описании V4-читателя mission-записи было сказано «только `subagent`», тогда как V4 принимает `subagent`, `side` и `rewind`. P2 исправлен в английской и китайской версиях, bilingual-запись переснята; P3 об отметке закрытия закрыт в файле тикета.

## Пробелы

Полный `test:gui`, `test:snapshot`, полный unit-лайн и replay-лайн `test:web` в рамках тикета не гонялись — названные пробелы юнита. Роли `reviewer-code` и `reviewer-tests` не запускались по решению оператора 2026-12-17. Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует). Push не делался — вне рамок юнита.
