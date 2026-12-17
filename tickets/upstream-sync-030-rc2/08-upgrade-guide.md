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

## Отчёт исполнения (2026-12-17)

Критерий К8.1 закрыт: в `docs/upgrade-guide/v0.3.0-rc.2/mcp-client-reconnect-policy-export-removed/guide.md` описан снятый корневой экспорт `resolveReconnectPolicy` у `@deepseek-ai/dsh-mcp-client`, разделы `Change` и `Migration`; guide добавлен полной парой `guide.md` / `guide.zh.md` / `guide.i18n.yaml`: сборочный `stage-dsh-docs` строит индекс по обеим языкам, поэтому исключение из pairing не применялось; `docs/README.md` отражает добавленный форком guide; исключение из pairing не потребовалось (критерий перечисляет исключения по общему правилу docs). Проверка состояния ишью Unica, её пин и запись поставщику не правились — они перенесены в `ntin60775/1C-DSH#32`. Доказательства — [01-upgrade-guide.md](08-evidence/01-upgrade-guide.md), [test-docs.log](08-evidence/test-docs.log), [verify-docs.log](08-evidence/verify-docs.log).

### Проверки

| команда | итог |
|---|---|
| `pnpm run verify-upgrade-guides` | exit 0, upgrade guides conform — [verify-docs.log](08-evidence/verify-docs.log) |
| `pnpm run verify-md-links` | exit 0, 2518 files checked — [verify-docs.log](08-evidence/verify-docs.log) |
| `pnpm run verify-translation-pairing` | exit 0, 1221 pairs consistent — [verify-docs.log](08-evidence/verify-docs.log) |
| `pnpm run test:docs` | exit 0, 22 passed / 0 failed / 0 skipped — [test-docs.log](08-evidence/test-docs.log) |

### Ревью-панель

Один прогон, сокращённая панель на раскладке OntoShip `fresh` по решению оператора 2026-12-17: `reviewer-spec` — принять с находками (P3: нет отметки исполнения и статуса в тикете), `reviewer-kb` — принять с находками (P3: `resolveReconnectPolicy` используется и plugin entry, не только host; P3: нет отметки исполнения и статуса в тикете). Оба P3 исправлены в этом проходе: формулировка guide уточнена про plugin entry и host, отчёт и статус добавлены в тикет.

Панель: reviewer-spec → cash-latest-high, high; reviewer-kb → cash-latest-high, high; reviewer-code и reviewer-tests не запускались по решению оператора — названный пробел.

### Пробелы

- `reviewer-code` и `reviewer-tests` не запускались по решению оператора 2026-12-17; код и тесты отдельной ролью не ревьюились.
- Полный `test:gui`, replay-лайн `test:web` и unit-лайн целиком не гонялись — рамки юнита.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- `:3080` не перезапускался; значения commit id в отчёт не переносились.
- Push не делался — вне рамок тикета; коммиты остаются на `sync/rc2`.

Статус: влит 2026-12-17

sync: `origin` настроен, push вне рамок тикета по спеке; коммиты остаются на `sync/rc2`.
