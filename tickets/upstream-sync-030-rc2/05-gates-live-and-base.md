# Тикет 05 — Гейты, живая проба, база, fast-forward, доки

Блокеры: 04.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункты «Готово» Г7–Г9.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

Лайт-контур на `sync/rc2` зелёный; второй хост на `:3081` из worktree с новым `~/.dsh-probe-rc2` открывается, экраны прочитаны, консоль без ошибок форк-плагинов (ожидаемый 400 balance-panel назван), 1C-DSH/Unica/OntoShip проверены; `packages/fork/upstream-base.json` несёт тег `dsh-v0.3.0-rc.2`, `master` fast-forward до `sync/rc2`, доки и KB обновлены, ни одного push.

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К5.1 | Г7 | tickets/upstream-sync-030-rc2/05-evidence/01-gates.md | probe tickets/upstream-sync-030-rc2/05-evidence/01-gates.md | Все команды выходят с кодом 0: `pnpm run build`, `pnpm run typecheck`, `pnpm run constraints`, `pnpm run check:ci:static`, `pnpm run fork:patch-check`, `pnpm run test:docs`, `pnpm run doc-sync`, `pnpm run verify-persistence-formats`, `pnpm run fork:invariants`, `pnpm run fork:upgrade-audit --strict --base "$MB" --target dsh-v0.3.0-rc.2`, `pnpm run fork:profile-audit --strict`, focused-прогоны (`pnpm exec vitest run <пути>` и `pnpm run test -- <пути>`), `pnpm run test:snapshot` на Node 24; снят базовый список гейтов на `master`, чужие базово-красные названы; полный `test:gui`, `test:web` и unit-лайн целиком названы пробелами. На базе: слитого дерева и адаптации нет. |
| К5.2 | Г8 | tickets/upstream-sync-030-rc2/05-evidence/02-live-probe.md | probe tickets/upstream-sync-030-rc2/05-evidence/02-live-probe.md | Второй инстанс из worktree с `DSH_HOME=/home/prog7/.dsh-probe-rc2` той же глубины, скопированы только профили, без credentials и сессий; `:3081`, Node 24; HTTP 200; лог без `skipping profile bundle` и `patch: ... not found`; прочитаны экраны композера, шапки, тогла панели, Plugins без красных строк, Settings → General, «Раскладки Онтошип»; консоль без ошибок форк-плагинов, ожидаемый 400 `balance-panel/refresh` назван; 1C-DSH: `tsc --noEmit` против типов 0.3.0-rc.2 и юнит-тесты зелёные; Unica: live contract отвечает; OntoShip: `roles_check` и `spawn_role` доступны; `:3080` не рестартился. На базе: второй инстанс не поднят. |
| К5.3 | Г9 | tickets/upstream-sync-030-rc2/05-evidence/03-base-docs.md | probe tickets/upstream-sync-030-rc2/05-evidence/03-base-docs.md | `pnpm run fork:upgrade-audit --record-base --target dsh-v0.3.0-rc.2` записал тег и `mergedAt` без sha; `master` fast-forward до `sync/rc2` после зелёных Г7/Г8; обновлены `docs/ops/fork-upgrade.md`, `docs/reference/fork-merge-ritual.md`, `packages/fork/README.md`, Agent Note, `docs/plans/README.md` и исключение в `scripts/translation-pairing.manifest.json` проверено; `python3 .agents/skills/kb-search/gitmark.py index`, `lint --strict`, `map -o docs-map.html` без `ERR`; push не сделан. На базе: тег старый, `master` не сдвинут, доки старые. |

## Отклонения от критериев по решению оператора

Решения оператора 2026-12-15 записаны в разделе «Решения» спеки. К5.1 принимается без буквального нуля у `pnpm run check:ci:static` и `pnpm run doc-sync`: 31 место гейтового долга и история форматов закрываются в тикете 06 (К6.0), `pnpm run test:snapshot` — там же (К6.1, К6.2). К5.3 принимается без fast-forward: `master` не сдвигается, fast-forward и переключение `:3080` — тикет 06 (К6.3). Запись базы, доки и KB закрыты здесь и лежат в `05-evidence/03-base-docs.md`. UI миссий снята из дерева и профиля решением оператора.

## Охранники

- `:3080` не рестартится и не гасится; рестарт и сужение engines до `^0.3.0-0` — шаг оператора после финальной приёмки, в этот тикет не входят.
- `:3081` поднимается только из worktree с новым `~/.dsh-probe-rc2`; старый `~/.dsh-probe` не используется; `rm -rf` пробы не направляется на живой `DSH_HOME`.
- Полный `test:gui`, `test:web` и unit-лайн целиком не гоняются; `test:snapshot:record` без ключа и согласия не запускается; значения commit id в отчёт не переносятся; внешние репозитории коммитятся в своих деревьях.

## Примечания исполнения

- Базовый список состояния гейтов снимается на `master` до старта и переносится в отчёт этого тикета; `MB` зафиксирован до мержа.
- `fork:upgrade-audit` получает `--base "$MB" --target dsh-v0.3.0-rc.2`; без этого после мержа диапазон пустой или чужой.
- После fast-forward основной чекаут меняется под живым хостом: до рестарта оператором допускается смешанное состояние загруженных модулей; `:3080` не рестартится агентом.
- Доказательства — в `tickets/upstream-sync-030-rc2/05-evidence/`, отметка в этом файле.

## Отчёт прохода

### Что сделано

- Базовый список гейтов снят на `master` до старта: единственная базовая краснота — `fork:invariants`
  (нейтральный хайрлайн рядом с elevation в правиле `.preview`); мерж снял `border` из правила, полоса позеленела.
  Прогон `test:snapshot` в изолированном чекауте `master` дал 11 падений `ptc-*`, которые на живом чекауте не
  воспроизвелись (276 passed / 3 skipped) — это условие изолированного чекаута, а не базовая краснота.
- Лайт-контур на `sync/rc2`: зелёные `build`, `typecheck`, `constraints`, `test:docs` (22/22),
  `verify-persistence-formats`, `fork:invariants`, `fork:patch-check`, `fork:upgrade-audit --strict`,
  `fork:profile-audit --strict`, focused-GUI (6993 теста) и focused-unit (101 файл, 2078 тестов).
  `check:ci:static` — 74 passed / 4 failed, `doc-sync` красный на том же корне истории форматов,
  `test:snapshot` — 10 failed / 319 passed / 3 skipped. Все три отнесены к тикету 06.
- Живая проба `:3081` из worktree на `~/.dsh-probe-rc2`: два инстанса (до и после правок), итоговый — 11:16.
  HTTP 303 по URL с токеном, 401 без него; диагностик в логе 0; 20 строк плагинов без красноты;
  «Раскладки Онтошип» рисуется (2 раскладки, 10 ролей, 14 маршрутов); в консоли только ожидаемый 400
  `balance-panel/refresh`. `:3080` не рестартился и не гасился.
- Потребители: 1C-DSH — `tsc --noEmit` против 0.3.0-rc.2 без ошибок, 338 юнит-тестов зелёные.
  Unica — MCP-контракт отвечает (11 инструментов, `unica.view` отклоняет вызов без host-контекста по делу);
  мост пинит `mcp-client` 0.2.2-rc.5, порт на снятые корневые экспорты проверен импортом против rc.2.
  OntoShip — плагин грузится и рисует страницу в пробе; `roles_check` и `spawn_role` вызваны в основной
  сессии `:3080`, в пробном хосте — нет (нет модели).
- База записана: `dsh-v0.3.0-rc.2`, `mergedAt 2026-12-15`, без sha. `master` не сдвинут.
- Доки: `docs/reference/fork-known-red-baseline.md`, `docs/ops/fork-upgrade.md`, `docs/README.md`, спека юнита;
  KB — `index`, `lint --strict` (0 ERR, 1 WARN про копию онтологии в паке OntoShip), `map`.

### Находки гейтов и правки

| находка | правка |
|---|---|
| `constraints`: четыре форк-пакета на 0.2.2-rc.5 при корне 0.3.0-rc.2 | версии подняты |
| `verify-typescript-compiler`: форк-скрипт упоминал `tsc <file>` | текст переписан |
| `verify-plugin-packages`: устаревший `references/packages.md` | перегенерирован |
| `verify-css-selectors`: универсальный селектор в мокапе тикета | строка-исключение с причиной |
| `fork:patch-check`: путь патча `composer-model-picker` устарел после переноса файла в `src/client/` | путь приведён к новому месту, патч `Modal.style` жив |
| `fork:upgrade-audit`: строка `ui-missions` ссылалась на удалённый мержем пакет | по решению оператора UI миссий снята: строка профиля, зависимость `mission-bundle`, запись `tsconfig.client.json` |
| `verify-package-paths` / `verify-repository-references`: мои же артефакты (мёртвый путь в доке, sha в логе, веб-токен пробы) | путь переписан, sha → `<sha>`, токен → `<redacted>` |

### Ревью-панель

Один прогон, четыре роли раскладки `fresh` (`roles_check`: пробелов нет): `reviewer-spec` — вернуть,
`reviewer-tests` — находки в процессе, `reviewer-code` — принять с находками, `reviewer-kb` — вернуть.

| находка | исход |
|---|---|
| P1: мои правки доки сами уронили `ci-static` (`verify-package-paths`) и `test:docs` (`verify-repository-references`) | исправлено, обе полосы зелёные |
| P1: живой контракт Unica не вызван | вызван напрямую: рукопожатие, 11 инструментов, ответ `unica.view` |
| P1: К5.1/К5.3 не приведены к решению оператора | добавлен раздел «Отклонения от критериев по решению оператора» |
| P2: `replay`/`Г7` всё ещё требовали нулей | в Г7 записано решение, отложенное закрывается в Г10 |
| P2: `03-base-docs.md` отсутствовал | создан, критерий К5.3 закрыт |
| P2: `docs/reference/fork-merge-ritual.md` выпал из таблицы; Agent Note назван ложно | строка добавлена, формулировка про Agent Note исправлена |
| P2: противоречие в runbook о порядке базы и ff | правило переписано одним абзацем |
| P2: устаревшая фраза о записанной базе в «Цели» спеки | заменена на текущую |
| P2: «красный на семи гейтах» против фактических четырёх из 78 | числа приведены к логу |
| P2/P3: покрытие Г10 без К6.0, `office_*` против `office-docx`, «гейты не позволяют», push в К6.3, HTTP и grep не записаны, падение приписано переносу файла, а не снятому border | исправлено тем же проходом |

### Пробелы

- `check:ci:static`, `doc-sync`, `test:snapshot` красные — тикет 06 (К6.0–К6.2), решения оператора записаны.
- Fast-forward `master`, переключение `:3080`, сужение `engines.dsh` — тикет 06 (К6.3).
- Полный `test:gui`, replay-лайн `test:web`, unit-лайн целиком — рамки юнита.
- Вызов `roles_check`/`spawn_role` внутри пробного хоста не выполнялся.
- Push не делался: вне рамок юнита.

Статус: влит 2026-12-15

sync: `origin` настроен, push вне рамок тикета по спеке; коммиты остаются на `sync/rc2`, fast-forward `master` — тикет 06.
