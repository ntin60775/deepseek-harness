# 03-evidence — формат сессий v5 (Г4 / К3.2)

Дата: 2026-12-15. Слитое дерево сохраняет форковую линию writer формата сессий v5.

## Состояние после мержа

- `SESSION_FORMAT_VERSION = 5` в `packages/core/session/src/types.ts`.
- Пакет `packages/session/session-format-v4-to-v5` с finalized v5 на месте; `release`/`releasedV5Origin` допускает `mission` рядом с `subagent`, `side`, `rewind`.
- Изменения цели в `session-format-v3-to-v4` адаптированы под v5: v4-артефакты читаются и классифицируются как `migration-required` при текущей версии 5, v4-origin `side`/`rewind` проходят физический кодек, `mission` допускается только на уровне v5.
- `session-format-catalog` перегенерирован; физический JSONL и SQLite сохраняют v5, SQLite холодные архивы читает `restoreReleasedV5Artifact`.
- Удаление сессии сохранено в JSONL и SQLite (новая SQLite-схема с `sessions`, `segments`, `segment_paths`, `events`, `cold_segments`); SQLite-тесты `delete`, `persistence`, `cold`, `derive`, `rows`, `schema` зелёные.
- `session-format-v3-to-v4` сохраняет форковые хелперы проверки released-артефактов, а `mission` входит в union origin `SessionHeader`/`SessionOrigin`; документация `SessionHeader` обновлена и проходит `verify-type-equiv`.

## Focused-тесты формата и миграции

Команда: `pnpm exec vitest run packages/session/session-format-v4-to-v5 packages/session/session-format-v3-to-v4 packages/session/session-format-catalog packages/session/session-persistence-jsonl packages/session/session-persistence-sqlite`.

Результат: 83 файла, 1775 passed (всего 1776, 1 skipped). Ключевые файлы — `v4-to-v5/tests/{codec,migration,validation}.spec.ts`, `v3-to-v4/tests/{codec,migration,attribution,developer-relationships,fork,interrupted-turn}.spec.ts`, `session-persistence-sqlite/tests/{delete,persistence,cold,derive,rows,schema}.spec.ts`.

## Форк-поверхности

- `QueueDock` (todo dock / очередь ввода), карточки реплик и нейтральный лифт финала, сайдбар, `mcp` `structuredContent`, `ui-mermaid`, `mission` и `mission-bundle` собраны и покрыты focused-прогонами.
- Focused UI-прогон (все перечисленные client-пакеты, включая `ui-conversation`, `ui-chat`, `ui-sidebar`, `ui-mermaid`): 442 файла, 8158 тестов passed.
- Focused mission/UI-mermaid: 37 файлов, 306 тестов passed; в том числе `mission`-сервер после перехода на `tool-registry-native` и общий `ToolRuntime`.
- `packages/mcp/mcp-client`: 21 файл, 323 теста passed; `structuredContent` сохранён, session recovery адаптирован к автоматическому переподключению цели.
- `client-ui-mission` снят с UI и из дерева решением оператора 2026-12-15; исходники доступны в родительских коммитах git. `mission-bundle` и `mission` не удалялись.

## Пробелы

- Полные `test:gui`, replay `test:web` и unit-лайн не гонялись; их место занимают focused-прогоны и `test:docs`.
- Снапшоты, OMP-тема и внешние плагины — тикет 04; живая проба `:3081`, `:3080` не рестартился.
- Push не выполнялся (origin отсутствует); значения commit id в отчёт не переносились.
