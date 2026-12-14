# Тикет 02 — Чтение апстрим-гайдов

Блокеры: нет.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункт «Готово» Г5.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

До разрешения конфликтов лежит таблица «гайд → удаление или изменение → задача мержа» по всем 99 гайдам цели (94 новых, 5 изменённых); ни одно удаление слота, тула, пакета, экспорта или дефолта не осталось заметкой, у каждого есть задача в Г4/Г6/Г7.

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К2.1 | Г5 | tickets/upstream-sync-030-rc2/02-evidence/guides.md | probe tickets/upstream-sync-030-rc2/02-evidence/guides.md | Артефакт перечисляет 99 гайдов, 94 новых и 5 изменённых, и по каждому названному удалению или изменению указывает задачу в Г4/Г6/Г7 с путём-доказательством, как требует Г5; альтернативы «не касается форка» нет. На базе: таблицы нет. |
| К2.2 | Г5 | tickets/upstream-sync-030-rc2/02-evidence/audit-guides.txt | probe tickets/upstream-sync-030-rc2/02-evidence/audit-guides.txt | Вывод `pnpm run fork:upgrade-audit --strict --base "$MB" --target dsh-v0.3.0-rc.2` перечисляет те же гайды и выходит с кодом 0; в отчёте есть ссылки на задачи мержа. На базе: аудит без зафиксированного MB даёт пустой диапазон или чужие 40 коммитов. |

## Охранники

- Подготовка кода и профиля сюда не входит; значения commit id в отчёты не переносятся.
- Гайды не переводятся; перевод апстрим-гайдов вне рамок юнита.

## Примечания исполнения

- Чтение идёт по дереву цели `dsh-v0.3.0-rc.2` до адаптации; `MB` фиксируется до мержа, но в отчёт переносятся только тег и числа.
- Доказательства — в `tickets/upstream-sync-030-rc2/02-evidence/`, отметка в этом файле.

## Отчёт исполнения (2026-12-14)

### Что сделано

- Прочитаны все 99 гайдов цели `dsh-v0.3.0-rc.2` (94 новых + 5 изменённых) из дерева цели до адаптации; список и состав сверены с выводом аудита.
- Таблица [`02-evidence/guides.md`](02-evidence/guides.md): 99 строк «гайд → названное удаление или изменение → задача в Г4/Г6/Г7 → путь-доказательство»; у каждой строки ссылка на задачу мержа в `03-merge-and-conflicts.md`, `04-external-surfaces-and-snapshots.md` или `05-gates-live-and-base.md`. Альтернативы «не касается форка» нет: у каждой строки назван исход в одной из задач мержа.
- В таблице отмечены прямые зацепки форка: `AssistantNodeView` (`PresentationInjected`), `app-boot`/`mission` (`tool-executor-*`), `session-controller`/`ui-model-selection`/`client-ui-mission` (`session.modelCatalog` → `models.*`), `session-controller/list` и `tool-session-list` (удалённые кэш-фасады проекций), `core/session` и `session-format-v4-to-v5` (новая конструкция Session и состояние через `ctx.sessionData`), а также слоты/DOM-хуки для классификатора темы OMP и внешних плагинов.
- Аудит: `pnpm run fork:upgrade-audit --strict --base "$MB" --target dsh-v0.3.0-rc.2` выходит с кодом 0 и перечисляет те же 99 гайдов; вывод — [`02-evidence/audit-guides.txt`](02-evidence/audit-guides.txt) (commit id заменены на `<commit>`, тег и числа сохранены).
- Сопутствующая правка гейта: `scripts/fork-upgrade-audit.ts` разбирает `name:` профильных патчей как Loader-строки и `insert` (через `scripts/cordis-yaml.ts`), а не регуляркой по всему YAML; вложенные `name:` моделей (`GLM-5.4`, `DeepSeek-V4.1-Flash`) и приложений (`web`) больше не считаются пакетами. Без этого на базе `--strict` падал с тремя ложными `MISS` и K2.2 был недостижим. Регрессия добавлена в `scripts/fork-upgrade-audit.spec.ts`; профиль и код форка не менялись.

### Доказательства

- Г5 / К2.1: [`02-evidence/guides.md`](02-evidence/guides.md) — 99 строк, 94 новых + 5 изменённых, задачи Г4/Г6/Г7 и пути-доказательства.
- Г5 / К2.2: [`02-evidence/audit-guides.txt`](02-evidence/audit-guides.txt) — вывод команды с зафиксированным MB, exit 0, 99 гайдов.
- Краснота базы и регрессия: [`02-evidence/02-base-red.log`](02-evidence/02-base-red.log), [`02-evidence/02-audit-base-red.log`](02-evidence/02-audit-base-red.log), [`02-evidence/02-audit-spec.log`](02-evidence/02-audit-spec.log), [`02-evidence/02-test-docs.log`](02-evidence/02-test-docs.log).

### Проверки

- `pnpm run fork:upgrade-audit --strict --base "$MB" --target dsh-v0.3.0-rc.2` — exit 0, 99 гайдов.
- `pnpm exec vitest run scripts/fork-upgrade-audit.spec.ts` — exit 0, 12 тестов.
- `pnpm run test:docs` — exit 0, 21 passed, 0 failed, 0 skipped.
- Профиль и OntoShip не менялись; код форка не адаптировался — это задачи Г4/Г6.

### Пробелы

- Гайды не переводятся — рамки юнита; текст гайдов читался в дереве цели.
- Полный `test:gui`, replay `test:web`, unit-лайн целиком не гоняются — решение оператора о лайт-контуре; их доказательства в Г7/Г8.
- Механические гейты паков: паков нет (`паков нет`) — названный пробел.
- Аудит после мержа без явного `--base` даст пустой диапазон (merge-base станет целью); поэтому `--base "$MB"` зафиксирован до мержа и передаётся в Г7 явно.

### Ревью-панель

Проводится один прогон; результаты и открытые зацепки будут названы после него.
