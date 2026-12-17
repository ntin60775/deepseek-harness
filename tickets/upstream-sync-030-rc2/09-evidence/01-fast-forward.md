# 01-fast-forward — fast-forward, переключение хоста и engines (К9.1 / Г14)

Дата: 2026-12-17. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`, Node `v24.22.3`.

## Вход

К6.1 зелёный по [06-evidence/00-gate-debt.md](../06-evidence/00-gate-debt.md): `check:ci:static` — 78 passed, `doc-sync` — 44 passed, exit 0. К7.2 зелёный по [07-evidence/02-snapshot-green.md](../07-evidence/02-snapshot-green.md): `test:snapshot` — 329 passed / 3 skipped из 332, exit 0.

## Fast-forward и база

`git -C /home/prog7/home/dev/contrib/forks/deepseek-harness merge --ff-only sync/rc2` — exit 0, `master` переведён на tip `sync/rc2` (детали — [fast-forward.log](fast-forward.log)). Записанная тикетом 05 база `packages/fork/upstream-base.json` осталась `tag: dsh-v0.3.0-rc.2`, `mergedAt: 2026-12-15` и не переписана. Перед приёмкой fast-forward повторён после закрывающего коммита тикета 09; итоговое равенство `master` и `sync/rc2` проверено.

Перед рестартом в основном чекауте выполнены `pnpm install --frozen-lockfile` (exit 0 — [pnpm-install.log](pnpm-install.log)) и `./scripts/web-launcher/rebuild-web.sh --check` — 10 passed / 0 failed, артефакты новее исходников, `mcp-client/lib` содержит проекцию `structuredContent` ([main-checkout-rebuild.log](main-checkout-rebuild.log)). По пути закрыта нехватка пары у guide тикета 08: `guide.zh.md` и `guide.i18n.yaml` добавлены, без них `stage-dsh-docs` падал; `master` догнан после этой правки.

## Хост

Оператор подтвердил рестарт `:3080`. Процесс из основного чекаута с версией `0.3.0-rc.2` запущен 2026-12-17T14:29:42+02:00, `node --import tsx/esm apps/cli/src/bin.ts web --no-open`, порт `127.0.0.1:3080` слушает; в стартовом логе `/run/user/1000/dsh-web.log` нет `skipping profile bundle`, `patch: ... not found`, `is incompatible` и `failed to import` ([host-switch.log](host-switch.log)). `roles_check` после рестарта и после сужения engines: `profile: web`, `layout: fresh`, `gaps: none` ([roles-check.log](roles-check.log)). `spawn_role` проверена ролью `scout` на маршруте `cash-off`: роль стартовала и ответила `OK` ([host-switch.log](host-switch.log)).

## Engines OntoShip

В `/home/prog7/home/dev/contrib/forks/ontoship-ntin/plugins/dsh-ontoship/package.json` значение `engines.dsh` сужено с `^0.2.2-rc.5 || ^0.3.0-0` до `^0.3.0-0`; коммит `chore(dsh-ontoship): сузить engines.dsh до ^0.3.0-0` сделан в репозитории OntoShip, других правок нет ([ontoship-engines.log](ontoship-engines.log)). `roles_check` после сужения — `gaps: none`; `spawn_role` на живом хосте стартует.

## Проба

`~/.dsh-probe-rc2` снесён после проверки абсолютного пути: `readlink -f` совпал с `/home/prog7/.dsh-probe-rc2`, путь не равен живому `/home/prog7/.dsh`, каталог не был симлинком; живой `~/.dsh` остался на месте. Содержимое и файл креденшелов не читались и не копировались ([probe-cleanup.log](probe-cleanup.log)).

## Пробелы

- Push в `origin` вне рамок юнита; коммиты остаются на `sync/rc2`.
- `reviewer-code` и `reviewer-tests` не запускались; полный `test:gui`, replay `test:web` и unit-лайн целиком не гонялись.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- Значения commit id в отчёт не переносились.
