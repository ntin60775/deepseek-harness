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
