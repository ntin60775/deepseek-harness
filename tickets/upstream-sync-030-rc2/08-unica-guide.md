# Тикет 08 — Upgrade guide и запись поставщику Unica

Блокеры: 05.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункт «Готово» Г13, решения оператора 2026-12-15 и 2026-12-17.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

В `docs/upgrade-guide/v0.3.0-rc.2/` лежит guide о сужении корневого экспорта `resolveReconnectPolicy` у `@deepseek-ai/dsh-mcp-client`; запись поставщику Unica содержит порт `dsh/tools.mjs` со снятым импортом и локальной константой дефолтов, проверенный против rc.2.

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К8.1 | Г13 | tickets/upstream-sync-030-rc2/08-evidence/01-unica-guide.md | probe tickets/upstream-sync-030-rc2/08-evidence/01-unica-guide.md | В `docs/upgrade-guide/v0.3.0-rc.2/` появился guide о снятии корневого экспорта `resolveReconnectPolicy` у `@deepseek-ai/dsh-mcp-client`, парные файлы и исключения оформлены по правилам docs; запись поставщику Unica содержит файл `dsh/tools.mjs`, снятый импорт и порт с локальной константой дефолтов (`enabled`, `initialDelayMs`, `maxDelayMs`, `maxAttempts`), проверенный против rc.2; пин Unica в профиле не менялся. На базе: guide и запись отсутствуют. |

## Охранники

- Пин `@deepseek-ai/dsh-mcp-client: 0.2.2-rc.5` в профиле и пин Unica не меняются: репозиторий поставщика сторонний, доступа к нему нет, запись уходит поставщику.
- Внешние репозитории (Unica, OntoShip, 1C-DSH, плагины в `~/home/dev/dsh-plugins`) коммитятся в своих деревьях; правки фиксируются в отчёте тикета.
- `:3080` не рестартится; push не делается; значения commit id в отчёт не переносятся.

## Примечания исполнения

- Unica — сторонний поставщик без доступа к репозиторию: её мост (`dsh/tools.mjs`) импортирует `resolveReconnectPolicy`, снятый апстримом с корневого экспорта `dsh-mcp-client`. Пин `0.2.2-rc.5` остаётся, поэтому сегодня пакет грузится; поставщику уходит запись с готовым портом: убрать импорт, локальная константа `{ enabled: true, initialDelayMs: 500, maxDelayMs: 30000, maxAttempts: 10 }` (дефолты `RECONNECT_DEFAULTS` rc.5), остальные поля `policy.*` не меняются. Импорт `createMcpToolDefinition` и порт проверяются против rc.2; в `docs/upgrade-guide/v0.3.0-rc.2/` фиксируется сужение корневого экспорта.
- Тикет не зависит от зелёного контура тикетов 06–07 и не блокирует fast-forward; он закрывает пункт юнита по Unica.
- Доказательства — в `tickets/upstream-sync-030-rc2/08-evidence/`, отметка в этом файле.
