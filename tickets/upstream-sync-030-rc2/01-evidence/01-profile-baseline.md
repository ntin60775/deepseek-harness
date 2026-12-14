# 01-profile-baseline — Г1 / К1.1

Дата замера: 2026-12-14, часы Europe/Kaliningrad (+02:00). Строгий порядок соблюдён: снятие строки профиля → запись базы профилей → подъём `engines.dsh` → проба (проба — в `03-probe.log`).

## Профиль

`~/.dsh/profiles/web/package.json`: из массива `dsh.profile.bundles` снята строка `"@deepseek-ai/dsh-personalized-recommendations"`. Файл изменён в 22:41:07 +02:00, `mtime` — 22:41:07.683. Дифф — [`01-profile-diff.txt`](01-profile-diff.txt):

```diff
@@ -22,7 +22,6 @@
         "@deepseek-ai/dsh-mission-bundle",
         "@deepseek-ai/dsh-experimental-auto-review",
         "@deepseek-ai/dsh-experimental-plugin-market-bundle",
-        "@deepseek-ai/dsh-personalized-recommendations",
         "@local/dsh-omp-theme",
```

## База профилей

Команда: `pnpm run fork:profile-audit --strict --record` (из корня чекаута, `DSH_HOME=/home/prog7/.dsh`). Лог — [`01-profile-audit-record.log`](01-profile-audit-record.log). Файл `.scratch/fork-upgrade/profiles.json` записан в 22:41:27 +02:00 (его рабочая копия в worktree — 22:41:31 +02:00), после правки профиля (22:41:07 +02:00) и до правки OntoShip (22:41:35 +02:00); merge-коммита ещё нет, ветка `sync/rc2` не создана, поэтому дата базы раньше merge-коммита.

- `generatedAt`: `"2026-12-14"`.
- Заголовок аудита без пометки `(отсутствует)`: `базовая линия: .scratch/fork-upgrade/profiles.json`; в JSON строки `отсутствует` нет.
- Запись OntoShip в базе: `"ontoship-layouts|dsh-ontoship"` (профиль `web`, строка 379 файла базы).
- `pnpm run fork:profile-audit --strict` в worktree против этой базы выходит с кодом 0: `headless` 103 записи, `sdk` 117, `web` 356, потерянных нет — [`01-profile-audit-strict.log`](01-profile-audit-strict.log). У `web` одна schema-ошибка (`unrecognized Loader tree carrier; use cordis:group or cordis:include for native child collection`); она записана в базу при `--record`, поэтому strict-прогон её не считает новой и печатает `ok`.
- В логе записи строки `LOST web` и `новых записей: img-guard` относятся к сравнению с прежней базой (11:26): исчезли 6 записей удалённого бандла `personalized-recommendations` и добавилась `img-guard`; это ожидаемое следствие снятия строки, новая база записана.

## engines.dsh OntoShip

Внешний репозиторий OntoShip, файл `plugins/dsh-ontoship/package.json`: поле `engines.dsh` поднято с `^0.2.2-rc.5` до `^0.2.2-rc.5 || ^0.3.0-0`, остальные поля не менялись. Дифф — [`01-ontoship-engines.diff`](01-ontoship-engines.diff). Правка закоммичена в его дереве сообщением `chore(dsh-ontoship): accept the 0.3.0-rc line in engines.dsh` (22:41:37 +02:00), рабочее дерево OntoShip чисто. Файл изменён в 22:41:35 +02:00 — после записи базы.

После подготовки (база и engines) профиль и манифест OntoShip не менялись: на момент запуска пробы контрольные суммы — `sha256 317441b054feb6af8e19b3484d426b324d5167a39f032aed0792de801cae5dd6` у `~/.dsh/profiles/web/package.json` и `sha256 884eda4ac762a0a49ba1578035c8fe89c8e12b1f67359802778fd7bfcc0094eb` у `plugins/dsh-ontoship/package.json`.

## Живой хост и композиция

`pnpm dsh --profile web --dump-config` в worktree выходит с кодом 0; полный дамп — [`01-web-dump-config.txt`](01-web-dump-config.txt), в нём есть OntoShip:

```
# == dsh-ontoship
- id: ontoship-layouts
  name: dsh-ontoship
```

`roles_check` на живом хосте `:3080` (0.2.2-rc.5) после подъёма `engines.dsh`, профиль `web`:

```
profile: web
layout: fresh
pool: q38, glm-high, qmax
roles:
  chairman -> cash-latest (deepseek-account/deepseek-flash, max)
  critic -> qmax (qwen-token-plan-max/qwen4-max, medium)
  curator -> q38 (qwen-token-plan/qwen3.8-flash, xhigh)
  mechanic -> cash-plan-high (qwen-token-plan-deepseek/deepseek-v4.1-flash-1017, high)
  reviewer-code -> cash-plan (qwen-token-plan-deepseek/deepseek-v4.1-flash-1017, max)
  reviewer-kb -> cash-plan-high (qwen-token-plan-deepseek/deepseek-v4.1-flash-1017, high)
  reviewer-spec -> qmax (qwen-token-plan-max/qwen4-max, medium)
  reviewer-tests -> cash-plan (qwen-token-plan-deepseek/deepseek-v4.1-flash-1017, max)
  scout -> ds-low (qwen-token-plan-deepseek/deepseek-v4.1-flash-1017, low)
  worker -> cash-latest (deepseek-account/deepseek-flash, max)
gaps: none
```

Живой хост по-прежнему загружает OntoShip, `:3080` не перезапускался.
