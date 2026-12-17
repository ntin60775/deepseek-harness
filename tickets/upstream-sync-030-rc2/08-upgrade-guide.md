# Тикет 08 — Upgrade guide о снятом корневом экспорте

Блокеры: 05.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункт «Готово» Г13, решения оператора 2026-12-15 и 2026-12-17.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

В `docs/upgrade-guide/v0.3.0-rc.2/` лежит guide о снятии корневого экспорта `resolveReconnectPolicy` у `@deepseek-ai/dsh-mcp-client`; парные файлы и исключения оформлены по правилам docs, `pnpm run test:docs` зелёный. Проверка ишью Unica и запись поставщику перенесены в `ntin60775/1C-DSH#32` и в тикет не входят.

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К8.1 | Г13 | tickets/upstream-sync-030-rc2/08-evidence/01-upgrade-guide.md | probe tickets/upstream-sync-030-rc2/08-evidence/01-upgrade-guide.md | В `docs/upgrade-guide/v0.3.0-rc.2/` появился guide о снятии корневого экспорта `resolveReconnectPolicy` у `@deepseek-ai/dsh-mcp-client`, парные файлы и исключения оформлены по правилам docs; `pnpm run test:docs` выходит с кодом 0. Проверка ишью и запись поставщику Unica в тикет не входят — они перенесены в `ntin60775/1C-DSH#32`. На базе: guide отсутствует. |

## Охранники

- Guide описывает изменение DSH API; Unica, её пин и запись поставщику не правятся — это работа `ntin60775/1C-DSH#32`.
- `:3080` не рестартится; push не делается; значения commit id в отчёт не переносятся.

## Примечания исполнения

- В `docs/upgrade-guide/v0.3.0-rc.2/` guide регистрируется по правилам docs: парные файлы, исключения; проверка `pnpm run test:docs`.
- Доказательства — в `tickets/upstream-sync-030-rc2/08-evidence/`, отметка в этом файле.
