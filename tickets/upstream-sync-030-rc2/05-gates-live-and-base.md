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

## Охранники

- `:3080` не рестартится и не гасится; рестарт и сужение engines до `^0.3.0-0` — шаг оператора после финальной приёмки, в этот тикет не входят.
- `:3081` поднимается только из worktree с новым `~/.dsh-probe-rc2`; старый `~/.dsh-probe` не используется; `rm -rf` пробы не направляется на живой `DSH_HOME`.
- Полный `test:gui`, `test:web` и unit-лайн целиком не гоняются; `test:snapshot:record` без ключа и согласия не запускается; значения commit id в отчёт не переносятся; внешние репозитории коммитятся в своих деревьях.

## Примечания исполнения

- Базовый список состояния гейтов снимается на `master` до старта и переносится в отчёт этого тикета; `MB` зафиксирован до мержа.
- `fork:upgrade-audit` получает `--base "$MB" --target dsh-v0.3.0-rc.2`; без этого после мержа диапазон пустой или чужой.
- После fast-forward основной чекаут меняется под живым хостом: до рестарта оператором допускается смешанное состояние загруженных модулей; `:3080` не рестартится агентом.
- Доказательства — в `tickets/upstream-sync-030-rc2/05-evidence/`, отметка в этом файле.
