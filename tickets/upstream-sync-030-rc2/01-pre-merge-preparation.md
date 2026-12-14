# Тикет 01 — Подготовка профиля, engines и механическая проба до мержа

Блокеры: нет.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункты «Готово» Г1–Г3.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

До любого мержа: строка мёртвого бандла снята, база профилей снята и содержит OntoShip, `engines.dsh` у OntoShip временно покрывает и 0.2.2-rc.5, и всю линию 0.3, ритуал и доки исправлены, механическая проба цели `scripts/fork-premerge-probe.sh dsh-v0.3.0-rc.2` выходит с кодом 0 и печатает положительное подтверждение загрузки семи внешних пакетов; живой `:3080` всё ещё держит `roles_check` и `spawn_role`. Визуальная проверка цели до мержа не проводится по решению оператора.

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К1.1 | Г1 | tickets/upstream-sync-030-rc2/01-evidence/01-profile-baseline.md | probe tickets/upstream-sync-030-rc2/01-evidence/01-profile-baseline.md | В артефакте: строка `@deepseek-ai/dsh-personalized-recommendations` снята из профиля; база профилей не содержит `(отсутствует)`, её дата раньше merge-коммита, в базе есть записи `ontoship-layouts` и `dsh-ontoship`; `engines.dsh` в репозитории OntoShip — union-диапазон 0.2.2-rc.5 и 0.3.0-0; `pnpm dsh --profile web --dump-config` на текущем дереве содержит OntoShip; `roles_check` на живом хосте зелёный. На базе: строка ещё есть, engines старые, базы нет или она снята после строки. |
| К1.2 | Г2 | tickets/upstream-sync-030-rc2/01-evidence/02-ritual-docs.md | probe tickets/upstream-sync-030-rc2/01-evidence/02-ritual-docs.md | Дифф `scripts/fork-merge-ritual.sh`: удалены мёртвые `docs/graph-atlas.md` и `docs/event-producer-consumer.*`, добавлены точные пути `docs/persistence-changes/historical-formats/README.md`, `docs/persistence-changes/historical-formats/README.zh.md`, `docs/persistence-changes/historical-formats/README.i18n.yaml`, `docs/persistence-changes/README.i18n.yaml`, `THIRD_PARTY_NOTICES.md`; docs-фаза вызывает `verify-persistence-formats --write` и `verify-translation-pairing --write`; ссылки на удалённые доки сняты из `docs/README.md`, `docs/AGENTS.md`, `packages/README.md`; `bash -n scripts/fork-merge-ritual.sh`, `pnpm run test:docs`, `pnpm run verify-persistence-formats`, `pnpm run verify-translation-pairing` выходят с кодом 0; bookkeeping юнита закоммичен в `master` до ветки `sync/rc2`. На базе: массив и docs-фаза ссылаются на удалённые апстримом пути, мёртвые ссылки в доках. |
| К1.3 | Г3 | tickets/upstream-sync-030-rc2/01-evidence/03-probe.log | probe tickets/upstream-sync-030-rc2/01-evidence/03-probe.log | `scripts/fork-premerge-probe.sh dsh-v0.3.0-rc.2` выходит с кодом 0; `FORK_SKIP_PREMERGE_PROBE` не задан; в логе и диффе `--dump-config` пробного профиля присутствуют все семь внешних пакетов (`dsh-ontoship`, `dsh-1c-contour`, `@ingvarconsulting/unica`, `@local/dsh-omp-theme`, `@local/dsh-omp-demo-panel`, `@local/dsh-balance-panel`, `@local/dsh-img-guard`); нет строк `skipping profile bundle`, `is incompatible with dsh`, `failed to import`, `patch: ... not found`; в отчёте тикета названа причина отказа от визуальной половины. На базе: проба падает на `dsh-ontoship` из-за engines. |

## Охранники

- `:3080` не рестартится и не гасится; профиль и manifest OntoShip после записи базы и до переключения не меняются; старый `~/.dsh-probe` не используется.
- Внешний репозиторий OntoShip правится только в поле `engines.dsh`, коммит остаётся в его дереве.
- `web-search-zai` не возвращается, полный `test:gui` и визуальная проба до мержа не запускаются; `FORK_PROBE_HOME` не указывает на живой `DSH_HOME`.

## Примечания исполнения

- Порядок строгий: снять строку профиля → снять базу профилей → поднять engines до union-диапазона → прогнать пробу; после базы профиль не трогать.
- Значения commit id в отчёты и артефакты не переносить: только теги, числа и имена команд.
- Доказательства — в `tickets/upstream-sync-030-rc2/01-evidence/`, отметка в этом файле.

## Отчёт исполнения (2026-12-14)

### Что сделано

- Профиль: из `~/.dsh/profiles/web/package.json` снята строка `@deepseek-ai/dsh-personalized-recommendations`; после этого переснята база `.scratch/fork-upgrade/profiles.json` (`generatedAt: 2026-12-14`, без `(отсутствует)`, запись `ontoship-layouts|dsh-ontoship`), затем в дереве OntoShip поднят `engines.dsh` до `^0.2.2-rc.5 || ^0.3.0-0` и закоммичен; после подготовки профиль и манифест OntoShip не менялись.
- Ритуал: `scripts/fork-merge-ritual.sh` приведён к дереву цели — из `GENERATED_CONFLICTS` сняты `docs/graph-atlas.md` и `docs/event-producer-consumer.*`, добавлены `docs/persistence-changes/historical-formats/README.md`, `README.zh.md`, `README.i18n.yaml`, `docs/persistence-changes/README.i18n.yaml`, `THIRD_PARTY_NOTICES.md`; docs-фаза вызывает `verify-persistence-formats --write` и `verify-translation-pairing --write` по пяти парам.
- Доки: ссылки на удалённые `event-producer-consumer.md`, `graph-atlas.md`, `module-graph.md` сняты из `docs/README.md`, `docs/AGENTS.md`, `packages/README.md` (парная строка и pairing `packages/README.zh.md`/`packages/README.i18n.yaml` обновлены); `docs/ops/fork-upgrade.md`, `docs/reference/fork-merge-ritual.md`, `packages/fork/README.md` и Agent Note описывают новые пути, ручной мерж тегом, порядок подготовки профиля/базы/engines и отказ от визуальной половины пробы до мержа.
- Проба: `scripts/fork-premerge-probe.sh dsh-v0.3.0-rc.2` без `FORK_SKIP_PREMERGE_PROBE` вышла с кодом 0; семь внешних пакетов присутствуют в композиции пробного профиля, внешние плагины загружаются, профили собираются. Визуальная половина не проводилась по решению оператора 2026-12-14: тема OMP адаптируется после мержа, визуальный носитель — живая проба `:3081` после мержа (Г8).

### Доказательства

- Г1: [`01-evidence/01-profile-baseline.md`](01-evidence/01-profile-baseline.md), диффы и логи рядом: `01-profile-diff.txt`, `01-profile-audit-record.log`, `01-profile-audit-strict.log`, `01-ontoship-engines.diff`, `01-web-dump-config.txt`.
- Г2: [`01-evidence/02-ritual-docs.md`](01-evidence/02-ritual-docs.md), диффы `02-ritual.diff` и `02-docs.diff`, логи `02-test-docs.log`, `02-verify-persistence-formats.log`, `02-verify-translation-pairing.log`.
- Г3: [`01-evidence/03-probe.log`](01-evidence/03-probe.log) — лог пробы, выдержки `--dump-config` пробного профиля по семи пакетам, отметка `FORK_SKIP_PREMERGE_PROBE` и `probe-exit=0`.

### Проверки

- `bash -n scripts/fork-merge-ritual.sh` — exit 0.
- `pnpm run test:docs` — exit 0, `run-gates: 21 passed, 0 failed, 0 skipped`.
- `pnpm run verify-persistence-formats` — exit 0, `Persistence formats: v0 through v5 verified (6 complete references).`
- `pnpm run verify-translation-pairing` — exit 0, `1361 pair(s) checked across all in-scope documentation, all consistent.`
- `scripts/fork-premerge-probe.sh dsh-v0.3.0-rc.2` — exit 0, `проблем нет: внешние плагины грузятся, профили собираются`.
- `pnpm run fork:profile-audit --strict` — exit 0 против новой базы; `pnpm dsh --profile web --dump-config` содержит `ontoship-layouts|dsh-ontoship`; `roles_check` на живом `:3080` — `profile: web`, `layout: fresh`, `gaps: none`.
- Bookkeeping юнита закоммичен в `master` до ветки `sync/rc2` (коммит `docs(kb): open the upstream-sync-030-rc2 unit with its projection gate and tickets`, 2026-12-14 18:35 +02:00): спека, тикеты, строка в `docs/plans/README.md` и исключение в `scripts/translation-pairing.manifest.json`; ветка `sync/rc2` не создана.

### Пробелы

- Полный `test:gui` не гонялся — решение оператора о лайт-контуре.
- Визуальная половина пробы цели до мержа не проводилась по решению оператора; причина названа выше, носитель — живая проба после мержа.
- Сам ритуал целиком на этом тикете не запускался: merge-коммита ещё нет, его фазы исполняются вручную в тикете 03; правка проверена `bash -n`, диффом и `test:docs`.

### Ревью-панель

Проводится один прогон; открытые зацепки называются после прогона.
