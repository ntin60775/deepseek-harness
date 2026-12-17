# Тикет 09 — Fast-forward, переключение хоста и сужение engines

Блокеры: 06, 07.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункт «Готово» Г14, решения оператора 2026-12-15, 2026-12-16 и 2026-12-17.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

После зелёных К6.1 и К7.2 `master` fast-forward до `sync/rc2`, оператор перезапускает `:3080` на 0.3.0, `engines.dsh` OntoShip сужен до `^0.3.0-0`, `roles_check` и `spawn_role` на новом хосте отвечают.

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К9.1 | Г14 | tickets/upstream-sync-030-rc2/09-evidence/01-fast-forward.md | probe tickets/upstream-sync-030-rc2/09-evidence/01-fast-forward.md | После зелёного К6.1 и К7.2 `master` fast-forward до `sync/rc2`; записанная тикетом 05 база `dsh-v0.3.0-rc.2` не переписана; по подтверждению оператора `:3080` перезапущен на 0.3.0, `engines.dsh` OntoShip сужен до `^0.3.0-0`, `roles_check` на новом хосте отвечает без пробелов, `spawn_role` стартует; проба `~/.dsh-probe-rc2` снесена (в каталоге есть файл креденшелов: не читать и не копировать; перед сносом проверить абсолютный путь), живой `~/.dsh` не тронут; push в `origin` вне рамок юнита («Рамки» спеки): коммиты остаются на `sync/rc2`. На базе: `master` стоит на домержном коммите, `:3080` на 0.2.2-rc.5, `engines.dsh` в union-диапазоне. |

## Охранники

- `:3080` рестартует и гасит только оператор; агент его не касается.
- `engines.dsh` в OntoShip сужаются до `^0.3.0-0` только после подтверждения рестарта; до этого действует union-диапазон.
- `master` fast-forward — конец тикета, не начало: до зелёного К6.1 и К7.2 ветка `sync/rc2` остаётся единственным носителем мержа.
- `~/.dsh-probe-rc2` содержит файл креденшелов: его не читают и не копируют; перед сносом проверить абсолютный путь и не трогать живой `~/.dsh`.
- push в `origin` вне рамок юнита; значения commit id в отчёт не переносятся.

## Примечания исполнения

- После fast-forward основной чекаут меняется под живым хостом: до рестарта оператором допускается смешанное состояние загруженных модулей; `:3080` не рестартится агентом.
- Откат до fast-forward — удаление ветки и возврат машинных поверхностей (engines в OntoShip, строка профиля, база `.scratch`, бандлы внешних плагинов, `pnpm install`); после fast-forward — `git revert -m 1` решением оператора.
- Доказательства — в `tickets/upstream-sync-030-rc2/09-evidence/`, отметка в этом файле.

## Отчёт исполнения (2026-12-17)

Критерий К9.1 закрыт. После зелёных К6.1 и К7.2 выполнен `master` fast-forward до `sync/rc2`; записанная тикетом 05 база `packages/fork/upstream-base.json` осталась `tag: dsh-v0.3.0-rc.2`, `mergedAt: 2026-12-15`. Оператор подтвердил рестарт `:3080` на 0.3.0; перед рестартом в основном чекауте выполнены `pnpm install --frozen-lockfile` и `rebuild-web.sh --check` (10 passed), после рестарта `roles_check` — `profile: web`, `layout: fresh`, `gaps: none`, `spawn_role` проверила роль `scout` (ответ `OK`). В `plugins/dsh-ontoship/package.json` внешнего репозитория OntoShip `engines.dsh` сужен с union-диапазона до `^0.3.0-0` и закоммичен там же. `~/.dsh-probe-rc2` снесён с проверкой абсолютного пути, живой `~/.dsh` не тронут. Доказательства — [01-fast-forward.md](09-evidence/01-fast-forward.md), логи в той же папке.

Попутно для ребилда основного чекаута закрыта нехватка китайской пары у guide тикета 08; правило `docs/AGENTS.md` уточнено: upgrade guides требуют обе языковые версии. Это единственная правка вне операционной части К9.1.

### Проверки

| команда | итог |
|---|---|
| `pnpm install --frozen-lockfile` в основном чекауте | exit 0 — [pnpm-install.log](09-evidence/pnpm-install.log) |
| `./scripts/web-launcher/rebuild-web.sh --check` в основном чекауте | exit 0, 10 passed / 0 failed, артефакты свежие — [main-checkout-rebuild.log](09-evidence/main-checkout-rebuild.log) |
| `roles_check` после рестарта и сужения `engines.dsh` | `profile: web`, `layout: fresh`, `gaps: none` — [roles-check.log](09-evidence/roles-check.log) |
| `spawn_role` (`scout`, маршрут `cash-off`) | стартовала, ответ `OK` — [host-switch.log](09-evidence/host-switch.log) |
| `pnpm run test:docs` после исправлений | exit 0, 22 passed / 0 failed / 0 skipped — [test-docs.log](09-evidence/test-docs.log) |

### Ревью-панель

Один прогон, сокращённая панель на раскладке OntoShip `fresh` по решению оператора 2026-12-17: `reviewer-spec` — вернуть (P2: китайская пара guide против правила English-only; P3: правка принятого тикета 08 внутри тикета 09; P3: нет отчёта и статуса; P3: `pnpm install` не подкреплён логом), `reviewer-kb` — принять с находками (P3: нет отчёта и статуса; P3: `unit: open` у последнего тикета; P3: «исключения» в критерии К8.1 при их отсутствии; P3: закрывающего коммита тикета 09 ещё нет в истории). P2 и P3 исправлены в этом проходе: правило `docs/AGENTS.md` уточнено для upgrade guides с обязательной парой, правка тикета 08 оформлена как исправление, отчёт и статус добавлены, `pnpm install` подкреплён логом, спека переведена в `unit: done`, уточнение про исключение в К8.1 добавлено, закрывающий коммит создан этим изменением, финальный fast-forward выполнен после него.

Панель: reviewer-spec → cash-latest-high, high; reviewer-kb → cash-latest-high, high; reviewer-code и reviewer-tests не запускались по решению оператора — названный пробел.

### Пробелы

- Push в `origin` вне рамок юнита; коммиты остаются на `sync/rc2`.
- `reviewer-code` и `reviewer-tests` не запускались по решению оператора 2026-12-17.
- Полный `test:gui`, replay `test:web` и unit-лайн целиком не гонялись — рамки юнита.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- Значения commit id в отчёт не переносились.

Статус: влит 2026-12-17

sync: `origin` настроен, push вне рамок тикета по спеке; коммиты остаются на `sync/rc2`.
