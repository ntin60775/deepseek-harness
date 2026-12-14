# Консилиум проекционной валидации — член `member-environment`

- Маршрут: слот `pool`; фактическая модель — `glm-5.4` (из преамбулы сессии), провайдер и уровень усилия изнутри сессии не видны; ожидаемый маршрут — `qwen-token-plan-glm/glm-5.4`, уровень `high`.
- Проекция: **окружение**.
- Дата: 2026-12-14. Проверки read-only: дерево `master` (`[commit]`), тег `dsh-v0.3.0-rc.2` (`[commit]`), хост `:3080`, профиль `web`, внешние репозитории, собранное пробное дерево `/tmp/dsh-upstream-probe`.
- Статус: **есть находки** — 1 × P1, 2 × P2, 3 × P3.

## Находки

### Э-1. Правки linked-плагинов доезжают до живого `:3080` без рестарта

- Проекция: окружение (связность с Ограничениями «`:3080` не рестартится»).
- Приоритет: **P1**.
- Место: спека, Г1 (`engines.dsh` → `^0.3.0-rc.2`, «профиль переустановлен»), Г5 (снятие строки из `~/.dsh/profiles/web/package.json`, пересборка четырёх внешних плагинов), Ограничения («после рестарта такой плагин отклонит, поэтому до переключения `:3080` не рестартовать»).
- Утверждение спеки: пока `:3080` не рестартован, плагин с поднятым `engines` на нём не действует; риск возникнет только после рестарта.
- Что на самом деле: внешние плагины подключены в профиль `web` через `link:` на живые каталоги (`~/home/dev/dsh-plugins/*`, `.../ontoship-ntin/plugins/dsh-ontoship`) — правки Г1 и Г5 меняют файлы, которые хост на `:3080` (версия 0.2.2-rc.5) уже загрузил. HMR подменяет плагины, чьи файлы ниже каталога профиля или в цели `link:` изменились, при следующей рекомпозиции профиля; изменение `package.json` сбрасывает кэш конфигурации пакета. Снятие строки из `dsh.profile.bundles` (Г5) — это и есть правка профиля, то есть триггер рекомпозиции. На хосте 0.2.2-rc.5 плагин с диапазоном `^0.3.0-rc.2` загрузчик отклоняет (`is incompatible with dsh`). Итог: до переключения хоста живая сессия может потерять `roles_check`/`spawn_role`, а тема `theme-omp`, пересобранная под новый DOM, начнёт красить старый хост. Это же касается сессии, исполняющей юнит: консилиум и `ship` берут роли из пула через `spawn_role`.
- Доказательство: `packages/boot/hmr/README.md:49` («…also replace plugins whose loaded files below the profile directory changed on disk. This covers installed packages below `node_modules` and the targets of linked packages»), `:65` («File comparison covers the profile directory and linked package targets»), `:73` («A changed `package.json` outside `node_modules` expires that package's cached configuration»); `packages/boot/app-boot/src/plugin-compatibility.ts:112` (текст отказа по `engines`); `~/.dsh/profiles/web/package.json` — семь `link:`-зависимостей; `readlink ~/.dsh/profiles/web/node_modules/dsh-ontoship` → относительная ссылка на `ontoship-ntin/plugins/dsh-ontoship`; в прецеденте rc5 (`docs/plans/upstream-sync-rc5.md:53`) прямо сказано, что «правка профиля доезжает до него через `dsh-hmr`». Точный момент срабатывания (сразу ли на смену `package.json` или только на следующую рекомпозицию) не проверялся — механика документирована, для спеки достаточно того, что триггер внутри самого юнита есть.
- Что править:
  1. В Г1 для пробы взять двойной диапазон `^0.2.2-rc.5 || ^0.3.0-rc.2` (проба на цели с ним проходит так же, живой хост плагин не теряет), а сузить до `^0.3.0-rc.2` в шаге переключения — тем самым снять условие «допустим только после пробы на обеих версиях» для периода до мержа.
  2. Перенести сужение `engines`, снятие строки из профиля и пересборку четырёх плагинов на шаг переключения (после merge-коммита и зелёного контура), либо явно записать в Ограничениях ожидаемый эффект на живом хосте: после Г5 на `:3080` тема может красить неправильно, а OntoShip-инструменты — пропасть до рестарта.
  3. Базу профилей `.scratch/fork-upgrade/profiles.json` снимать до этих правок (в спеке так и есть — сохранить порядок явно: база → правки профиля).

### Э-2. `DSH_HOME=/home/prog7/.dsh-probe` уже существует и содержит credentials и сессии

- Проекция: окружение (честность критериев Г8).
- Приоритет: **P2**.
- Место: спека, Г8 — «Второй инстанс `DSH_HOME=/home/prog7/.dsh-probe …` … с копией профиля той же глубины, без сессий и credentials»; Демо-путь.
- Утверждение: пробный `DSH_HOME` без сессий и credentials.
- Что на самом деле: каталог существует с 19 ноября (проба синка rc5) и содержит `.credentials.yaml`, `sessions/`, `storages/`, `cordis.patch.yml`. Команда из Г8 в таком виде поднимет хост 0.3.0 на старых сессиях формата 0.2.2 и с чужим патчем; «без сессий и credentials» станет ложью, а миграция старых сессий на копии даст шум, не относящийся к мержу.
- Доказательство: `ls -la /home/prog7/.dsh-probe` → `.credentials.yaml` (161 байт, 19 ноя), `sessions/`, `storages/`, `cordis.patch.yml`, `profiles/`; значения файлов не читались.
- Что править: назвать в Г8 новый пустой путь той же глубины (например `/home/prog7/.dsh-probe-rc2`), в который копируется только `~/.dsh/profiles` — так же делает `scripts/fork-premerge-probe.sh:89-93`. Удаление старого каталога — решение оператора: там credentials и сессии. Требование «той же глубины» верно: симлинки в профиле относительные (`../../../../../home/dev/dsh-plugins/theme-omp`), копия на другой глубине их ломает.

### Э-3. Не названо, где лежит ветка `sync/rc2` и что происходит с живым хостом при fast-forward

- Проекция: окружение (скрытые предположения, демо-путь).
- Приоритет: **P2**.
- Место: спека, Г6 («Ветка создаётся от `master`… после зелёного контура `master` догоняется fast-forward»), Г8 (второй инстанс на `:3081`), Ограничения.
- Утверждение: мерж и fast-forward происходят «сами собой», `:3080` не затрагиваются.
- Что на самом деле: хост на `:3080` (pid 404910) запущен из исходников этого чекаута (`node --import tsx/esm apps/cli/src/bin.ts web --no-open`, cwd — чекаут). Каждый тикет по скиллу `ship` исполняется в worktree `.agents/worktrees/` (пул сейчас пуст, в `.gitignore` есть); у worktree свои `node_modules` (2,4 ГБ) и сборка — на `/home` свободно 77 ГБ, это выполнимо, но не бесплатно и в спеке не названо. Fast-forward `master` в основном чекауте меняет дерево под работающим хостом: уже загруженные модули остаются старыми, лениво импортируемые становятся новыми — до рестарта хост живёт в смешанном состоянии. Шаг переключения (install и build в основном чекауте, затем рестарт `:3080` решением оператора) в спеке отсутствует. В синке rc5 мерж делали прямо в `master` — прецедент есть, но тогда не было worktree-флоу и объём был меньше.
- Доказательство: `pgrep -af 'bin.ts web'` → `404910 … --import tsx/esm apps/cli/src/bin.ts web --no-open`; `readlink /proc/404910/cwd` → чекаут; `.agents/skills/ship/SKILL.md:53-59` («вся реализация идёт в worktree, целевая ветка не меняется до merge»); `.gitignore:51` (`.agents/worktrees/`); `tickets/upstream-sync-rc5/02-merge-and-conflicts.md:38` (мерж в `master`); `df -h /home` — 77 ГБ свободно; `du -sh node_modules` — 2,4 ГБ.
- Что править: в Г6 записать: мерж идёт в worktree (`enter_worktree` с базовым коммитом юнита), в worktree выполняются `pnpm install`, `pnpm run build` и запуск инстанса на `:3081`; fast-forward `master` — отдельный шаг переключения: после него в основном чекауте `pnpm install` и `pnpm run build`, затем рестарт `:3080` по решению оператора. В Г8 указать, что `pnpm dsh web --port 3081` запускается из worktree с мержем, а не из живого чекаута.

### Э-4. «Node 24» неточен: цели нужен ровно `>=24.22.3`

- Проекция: окружение (версии).
- Приоритет: **P3**.
- Место: спека, Г7, Г8, Ограничения («на Node 24», «Node 24 из `/home/prog7/.local/share/node-lts/bin`»).
- Утверждение: подходит любой Node 24.
- Что на самом деле: `engines.node` цели — `^24.22.3 || >=26.13.1`; установленная версия — ровно `v24.22.3`, запаса нет. Любой другой Node 24 ниже 24.22.3 (например, тот «Node 22 в PATH хоста», о котором говорит комментарий ритуала) цель не примет.
- Доказательство: `git show dsh-v0.3.0-rc.2:package.json` → `"node": "^24.22.3 || >=26.13.1"`; `/home/prog7/.local/share/node-lts/bin/node -v` → `v24.22.3`; `scripts/fork-merge-ritual.sh:33` подставляет этот каталог первым в `PATH`.
- Что править: в Г7 и Г8 написать «Node `v24.22.3` из `/home/prog7/.local/share/node-lts/bin` (минимум цели — `^24.22.3`)»; доказательство `node -v` уже есть.

### Э-5. Правка ритуала в Г2 не имеет исполняемого доказательства

- Проекция: окружение (честность критериев, цена доказательства).
- Приоритет: **P3**.
- Место: спека, Г2 (массив `GENERATED_CONFLICTS` и docs-фаза), Ограничения («строку merge ритуала не используем, фазы исполняем вручную»).
- Утверждение: приведённый к цели массив и docs-фаза работают.
- Что на самом деле: в этом юните ритуал ни разу не запускается: его строка merge выбирает `$UPSTREAM_REMOTE/$UPSTREAM_BRANCH` по имени ветки на remote (`git fetch upstream master`), тег туда не подставить — и `UPSTREAM_BRANCH=<тег>` не спасает, `git fetch upstream <тег>` ищет `refs/heads/<тег>` и падает. Значит, массив и docs-фаза проверены только диффом; первый реальный прогон — следующий синк. Утверждение спеки «ритуал жёстко мержит `upstream/master` и тег не принимает» при этом верно.
- Доказательство: `scripts/fork-merge-ritual.sh:38,145,149,204` (`UPSTREAM_BRANCH`, `git fetch "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH"`, `TARGET_TIP=… "$UPSTREAM_REMOTE/$UPSTREAM_BRANCH"`, `git merge "$UPSTREAM_REMOTE/$UPSTREAM_BRANCH"`); в спеке нет команды, которая исполняет отредактированный массив.
- Что править: в Г2 честно назвать доказательство — дифф плюс статическая сверка: каждый конфликтующий файл из `git merge-tree --write-tree --name-only HEAD dsh-v0.3.0-rc.2`, лежащий в генерируемом каталоге, есть в массиве, и наоборот; исполнение ритуала переносится на следующий синк (записать в Г9 или в Agent Note).

### Э-6. «Форк стоит на `dsh-v0.2.2-rc.5`» расходится с фактической базой мержа

- Проекция: окружение (версии).
- Приоритет: **P3**.
- Место: спека, Цель.
- Утверждение: точка расхождения с апстримом — тег `dsh-v0.2.2-rc.5`.
- Что на самом деле: `merge-base(HEAD, dsh-v0.3.0-rc.2)` — коммит `[commit]` от 2026-11-18, `git describe` даёт `dsh-v0.2.2-rc.5-1640-g2e39e70496`: форк разошёлся на 1640 коммитов позже тега. Все числа спеки (3428, 351, 304, 40) посчитаны от этой базы и подтверждены, то есть измерения верны — неточна только формулировка.
- Доказательство: `git merge-base HEAD dsh-v0.3.0-rc.2` → `[commit]`; `git describe --tags [commit]`; `git rev-list --count` — 3428 / 351 / 304 / 40.
- Что править: в Цели: «последняя записанная база — `dsh-v0.2.2-rc.5`, фактический merge-base — `[commit]` (2026-11-18); числа ниже от него».

## Проверено и подтверждено

- Тег `dsh-v0.3.0-rc.2` есть локально, коммит от 2026-12-14; remote `upstream` — `git@github.com:deepseek-ai/deepseek-harness.git`; `packages/fork/upstream-base.json` — `dsh-v0.2.2-rc.5`, 2026-11-19.
- Cordis: в цели `vendor/cordis/package.json` — `4.2.0`, в `master` — `4.1.0`.
- `GENERATED_CONFLICTS` против дерева цели: `docs/graph-atlas.*`, `docs/event-producer-consumer.*`, `docs/module-graph.*` в цели отсутствуют; `docs/persistence-changes/README.i18n.yaml`, `docs/persistence-changes/historical-formats/README.{md,zh.md,i18n.yaml}`, `THIRD_PARTY_NOTICES.md` — есть. В цели есть `gen-third-party-notices` (пишет `THIRD_PARTY_NOTICES.md`, есть `--check`), `verify-persistence-formats --write`, `gen-module-graph` (stdout или `--out`); `gen-doc-graphs` в цели пишет только `agent-lifecycle`, `capability-seams`, `tool-execution-pipeline`.
- `docs/README.md` — форковый файл (в базе мержа его нет), содержит три мёртвые ссылки (`:42,44,45`) — правка Г2 нужна; в `docs/AGENTS.md` цели ссылок на удалённые доки нет.
- `StateDot.tsx`: в `master` — `packages/client/ui-primitives/src/StateDot.tsx`, в цели — `packages/client/ui-primitives/src/client/StateDot.tsx`. Обе спеки `fork:invariants` в цели существуют.
- Профиль `web`: `link:` на `theme-omp`, `omp-demo-panel`, `dsh-balance-panel`, `dsh-img-guard`, 1C-DSH, `dsh-ontoship` и `github:` Unica; строка `@deepseek-ai/dsh-personalized-recommendations` стоит в `dsh.profile.bundles`; профили `headless` и `sdk` внешних зависимостей не несут. `engines.dsh` у `dsh-ontoship` 0.1.0 — `^0.2.2-rc.5`, дерево OntoShip чистое; 1C-DSH — 0.2.0.
- Классификатор на собранной цели (`/tmp/dsh-upstream-probe`, тот же коммит `[commit]`): `MISSING` — 6 (слот `conversation.session.panel.indicator` и пять хуков из спеки), `NEW` — 17 хуков и 24 слота; `classify.mjs` принимает `--checkout` и `--strict`, `verify/surfaces.json` есть. Пробное дерево уже собрано — проба Г1 сборку пропустит.
- Порты: `:3080` слушает хост, `:3081` свободен (порт пробы по умолчанию — `3091`).
- Хуки: `core.hooksPath=.git/dsh-hooks`, `pre-commit` и `pre-merge-commit` на месте. `pnpm` 11.28.5 совпадает с `packageManager` цели.
- Ссылки на документы (`docs/ops/fork-upgrade.md`, `docs/reference/fork-merge-ritual.md`, `packages/fork/README.md`, Agent Note `2026-09-08-fork-merge-ritual.md`) существуют; `FORK_SKIP_PREMERGE_PROBE=1`, `FORK_SKIP_FULL_GUI=1`, `FORK_ALLOW_ALPHA=1` в скриптах описаны так же, как в спеке.

## Не проверено

- Числа 12 616 / 1366 / 99 / 484 / 1560 / 197 (`git merge-tree` не гонял — спека и так требует пересчёта перед стартом).
- Актуальность `upstream/master` (локальная ссылка от 2026-12-14 15:48 +0800, fetch не делал).
- «676 юнит-тестов» и `tsc --noEmit` 1C-DSH — из ишью #23, не повторял.
- Точный момент срабатывания HMR-рекомпозиции из Э-1 на живом хосте (проверять только на экземпляре `:3081`).
