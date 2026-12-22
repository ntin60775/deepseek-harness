---
node_type: plan
title: interrupt_agent в пресетах standard и cordis
service: _platform
status: active
unit: open
upgrade: none
updated: 2026-12-22
tags: [fork, subagent, interrupt, preset, ontoship]
links:
  part_of: [README.md]
  documents:
    - ../../packages/bundle/web-app/presets/standard.patch.yml
    - ../../packages/bundle/web-app/presets/cordis.patch.yml
    - ../../packages/subagent/tool-subagent-control/src/index.ts
    - ../reference/fork-standard-preset-interrupt-tool.md
    - ../../apps/cli/tests/web-agent-presets.e2e.ts
  relates_to:
    - ../reference/fork-merge-ritual.md
    - ../reference/fork-profile-config-validation.md
---

# interrupt_agent в пресетах standard и cordis

## Цель

Вернуть модели инструмент `interrupt_agent` в пресетах `standard` и `cordis` (Creator использует `cordis`) правкой поставляемых объявлений пресетов, без копирования пресета в профиль. Решение оператора: путь 3 — прямая правка файлов пресетов в форке. Пресеты `ptc`, `minimal`, `chat` и базовая сборка остаются как у апстрима.

## Критерии готовности

- **Г1 — Включение в standard и cordis.** В [standard.patch.yml](../../packages/bundle/web-app/presets/standard.patch.yml) и [cordis.patch.yml](../../packages/bundle/web-app/presets/cordis.patch.yml) у строки `tool-subagent-control` в группе `delegation` стоит `config.interrupt: true`. Копии в `packages/bundle/sdk-preset/presets/` обновляются генератором `pnpm run gen-sdk-preset-patches`; строка `ptc` остаётся `interrupt: false`, базовая сборка не меняется. В новом Сеансе под `standard` и `cordis` модель видит `interrupt_agent` вместе с `send_message`, `list_agents` и `wait_agent`; прежние Сеансы сохраняют ревизию пресета. Носитель: composition-спека пресетов и e2e-проверка списка инструментов.
- **Г2 — Зелёный контур тестов и снимков.** Тест [web-agent-presets.e2e.ts](../../apps/cli/tests/web-agent-presets.e2e.ts) проверяет включённый инструмент в `standard` и `cordis`, выключенный в `ptc`, и сохраняет проверку миграционного override. Снимки с наборами инструментов и записанными вызовами для затронутых Сеансов обновляются только по механическому критерию: допустим только дифф, связанный с добавлением `interrupt_agent` в набор инструментов или его схемы; любой иной дифф блокирует refresh. `pnpm run test:snapshot`, затронутые focused-тесты и `pnpm run verify-sdk-preset-patches` зелёные. Носитель: вывод команд и дифф снимков.
- **Г3 — Защита от потери при мерже.** Оба файла пресетов несут комментарий-маркер `fork-patch: interrupt-agent-presets`, а [scripts/check-fork-patches.ts](../../scripts/check-fork-patches.ts) имеет записи для них в таблице `PATCHES`. e2e-проверка из Г2 остаётся охранником значения: если апстрим вернёт `interrupt: false` или снимет инструмент, проверка краснеет. `pnpm run fork:patch-check` зелёный. Носитель: вывод `fork:patch-check` и base-proof: снятие маркера или возврат `false` краснит своего охранника.
- **Г4 — Документация и заметка о мерже.** Заметка [fork-standard-preset-interrupt-tool.md](../reference/fork-standard-preset-interrupt-tool.md) переводится в состояние «правка применена» и перечисляет `standard`, `cordis`, копии `sdk-preset` и защитный маркер. Обновляются резюме в [docs/reference/README.md](../reference/README.md) и пункт о ручной проверке в [fork-merge-ritual.md](../reference/fork-merge-ritual.md). `pnpm run test:docs` и KB-линт зелёные без новых находок. Носитель: вывод гейтов и дифф документации.

## Рамки

Меняются только объявления пресетов `standard` и `cordis` в web-app, их копии в sdk-preset и связанные тесты, снимки и документация. Пресеты `ptc`, `minimal`, `chat`, базовая сборка и профили (`cordis.patch.yml`) не меняются. Код плагина `tool-subagent-control`, сервис `ctx.subagents.interrupt()`, права и схемы инструментов не меняются. Новых плагинов, бандлов, настроек и событий нет.

## Ограничения

Правка живёт в upstream-файле и может потеряться при мерже; потеря ловится маркером из Г3 и e2e-проверкой. Снимки обновляются только по механическому критерию Г2. Полный `test:snapshot` и focused-проверки обязательны; полный `test:gui` — по решению о приёмке. Push без команды оператора не делается. Существующее открытое состояние KB-линта (битая ссылка в тикетном файле `tickets/workspace-groups/00-consilium/environment.md`) вне объёма и называется пробелом, если останется.

## Контекст

Апстрим выключил `interrupt_agent` в базовой сборке и пресетах `standard`, `cordis`, `ptc` (`config.interrupt: false`), описав лишь миграцию в [guide.md](../upgrade-guide/v0.2.2-rc.1/subagent-interrupt-default/guide.md); замены для модели нет, сервис и ручная остановка из UI остались. Плагин [tool-subagent-control](../../packages/subagent/tool-subagent-control/src/index.ts) регистрирует инструмент при `config.interrupt !== false` и передаёт вызывающего агента как ancestor. Профильный патч `preset-standard` заменяет `config` целиком и требует копии пресета; хост-строка `tool-subagent-control` выключена и при включении протекала бы в `minimal` и `chat`. Форк выбрал прямую правку объявлений и уже зафиксировал разбор в [fork-standard-preset-interrupt-tool.md](../reference/fork-standard-preset-interrupt-tool.md). Копии sdk-preset генерируются из web-app скриптом [gen-sdk-preset-patches.ts](../../scripts/gen-sdk-preset-patches.ts), поэтому `sdk-preset` получает то же изменение.

## Решения

- **Оператор: путь.** Включить прямым редактированием поставляемых файлов пресетов в форке, без копирования пресета и без отдельного плагина.
- **Оператор: пресеты.** Включить в `standard` и `cordis` (Creator); `ptc` и остальные оставить как у апстрима.
- **Оператор: доказательства.** Полный зелёный контур: тесты, снимки и защитный маркер.
- **Агент: следствие генератора.** `sdk-preset` получает изменение через обязательную перегенерацию копий; это не отдельный выбор пресета.
- **Агент (тривиальное решение): `upgrade: none`.** Форк не выпускает пакетов, а изменение касается только его веб-пресетов; пакет перехода для внешних потребителей не нужен.
- **План-гейт, оператор: спека утверждена.** Юнит открыт.
