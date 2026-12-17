# 00-pre-investigation — состояние ишью Unica для тикета 08

Дата: 2026-12-17. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`. Проверка сделана до формулировки записи поставщику; при исполнении тикета состояние перепроверяется, итог пишется в артефакт К8.1.

## Что проверено

- `gh issue list --repo IngvarConsulting/unica --author ntin60775 --state all --limit 100 --json number,title,state,createdAt,updatedAt,comments` — все ишью, отправленные нами в трекер Unica.
- `gh search issues` по трекеру `IngvarConsulting/unica` на `resolveReconnectPolicy`, `dsh-mcp-client`, `0.3.0`, `DeepSeek Harness`, `deepseek`, `dsh`.
- `gh repo view IngvarConsulting/unica-marketplace` — трекер marketplace; `gh release list --repo IngvarConsulting/unica` — последний выпуск; `gh api` по `package.json` и `dsh/tools.mjs` в `main` marketplace.
- Профиль `web`: строка `@ingvarconsulting/unica` в `~/.dsh/profiles/web/package.json`; установленный пакет `@ingvarconsulting/unica/package.json` и `dsh/tools.mjs`.

## Наши отправленные ишью в `IngvarConsulting/unica`

Всего 10: 5 open, 5 closed. Ни одно не про `resolveReconnectPolicy`, `dsh-mcp-client` или совместимость с DSH `0.3.0`.

| № | состояние | обновлён | комментариев | тема |
|---|---|---|---|---|
| #3444 | open | 2026-12-01 | 0 | DSH: поток Unica стартует без DISPLAY — GTK |
| #3454 | open | 2026-12-02 | 0 | парсер BSL: `#Удаление`/`#Вставка` в заимствованном модуле |
| #3262 | open | 2026-11-21 | 1 | bsl-analyzer 0.4.6: `ExternalDataSource` |
| #1877 | open | 2026-10-21 | 0 | push: ConfigFilesError на расширении с формой |
| #1797 | open | 2026-11-16 | 0 | extensions.list: сегфолт ibcmd |
| #1798 | closed | 2026-11-09 | 0 | pull: IBCMD-бэкенд выгрузки исходников |
| #1309 | closed | 2026-10-13 | 1 | daemon: вызов крупнее ~16 КБ отвергается |
| #1128 | closed | 2026-10-11 | 3 | unica-bootstrap prefetch: sha-пути |
| #1127 | closed | 2026-10-19 | 4 | v8-runner: кириллические имена source-set'ов |
| #826 | closed | 2026-11-18 | 4 | full dump расширения не идемпотентен |

Открытый DSH-ишью среди наших один — `#3444` про DISPLAY/GTK, не про снятый экспорт.

## Остальной трекер Unica

- `resolveReconnectPolicy` — совпадений нет.
- `dsh-mcp-client` — совпадений нет.
- `DeepSeek Harness` — 5 закрытых ишью вендора: `#3333`, `#3393`, `#3400`, `#3404`, `#3406`; плюс закрытые DSH-задачи `#3402` (результат Unica в чате DSH) и `#3408` (иконка Unica в DSH и ZCode). Открытых DSH-ишью вендора нет.
- `0.3.0` — только `#2738` (closed, выпуск v0.15 и bsl-analyzer), к DSH отношения не имеет.
- `0.3.0-rc.2` — совпадений нет.
- Открытые совпадения по `dsh`: наш `#3444` и `#1246` вендора (upload/apply/reset, не снятый экспорт).
- `IngvarConsulting/unica-marketplace` — issue tracker отключён (`hasIssuesEnabled: false`), трекер поставщика — `IngvarConsulting/unica`.

## Версия Unica и находка

- Последний выпуск `IngvarConsulting/unica` — `v0.18.0` от 2026-12-14; `main` marketplace несёт `@ingvarconsulting/unica` 0.18.0.
- В `main` marketplace `plugins/unica/package.json` 0.18.0 пин `@deepseek-ai/dsh-mcp-client` — `0.2.2-rc.5`; `plugins/unica/dsh/tools.mjs` всё ещё импортирует `resolveReconnectPolicy` (импорт на строке 3, вызов на строке 91).
- Профиль `web` пинит `github:IngvarConsulting/unica-marketplace` на коммит стадии v0.17.0, установлен `@ingvarconsulting/unica` 0.17.0; в нём тот же импорт и тот же пин `dsh-mcp-client: 0.2.2-rc.5`.
- Следствие: переход нашего профиля на 0.18.0 сам по себе находку не снимает; вендору есть что портировать в обеих версиях, а запись не дублирует существующий ишью.

## Вердикт

Запись поставщику имеет смысл: дублирующего ишью нет, проблема подтверждена на последнем выпуске `v0.18.0`, а у вендора нет открытого ишью про совместимость с DSH `0.3.0` и снятый корневой экспорт `resolveReconnectPolicy`.
