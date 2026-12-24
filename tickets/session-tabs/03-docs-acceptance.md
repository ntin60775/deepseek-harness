# Тикет 03 — Документация и финальная приёмка

Блокеры: 01, 02.
Спека: [session-tabs.md](../../docs/plans/session-tabs.md), Г4.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

README `ui-workspace` и описание web-клиента описывают открытые вкладки и панель сессий без автовыбора. Все восемь словарей полны. Снимки и журнал сессии не меняются. Focused web-сценарий, сборка, статические гейты и `fork:invariants` зелёные. Визуальный осмотр двух тем, узкой ширины и длинных названий подтверждён снимками и GIF. Оператор принимает результат.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К3.1 | Г4 | tickets/session-tabs/03-evidence/docs.txt | probe tickets/session-tabs/03-evidence/docs.txt | README `ui-workspace` и `docs/subsystems/web-client.md` описывают открытые вкладки вместо полосы активных сессий и панель без автовыбора; упоминание о минимальном пустом состоянии удалено; новые строки и `tab.aria` есть во всех восьми словарях; новые строки используют «сессия»; существующие строки с «сеансом» не входят в юнит; `pnpm run test:docs`, `pnpm run verify-client-ui-i18n` и KB-линт зелёные. |
| К3.2 | Г4 | tickets/session-tabs/03-evidence/gates.txt | probe tickets/session-tabs/03-evidence/gates.txt | Финальное дерево: `pnpm exec vitest run packages/client/ui-workspace`, `pnpm run test:gui:changed`, `DSH_SNAPSHOT=replay pnpm run test:web`, `pnpm run build`, `pnpm run test:docs`, `pnpm run verify-client-ui-i18n`, `pnpm run check:ci:static`, `pnpm run fork:invariants` и KB-линт зелёные. Focused web-сценарий после `pnpm run build`: `pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/workspace-groups-active-strip.e2e.ts`. Под `snapshots/` и в `SessionEventMap` изменений нет. Полный дифф ограничен `packages/client/ui-workspace`, `apps/web/tests`, `docs` и `tickets/session-tabs`; ревью диффа это подтверждает. Модель-видимые данные, промпты, инструменты и публичные API не меняются. `upgrade: none`; upgrade guide не нужен. |
| К3.3 | Г4 | tickets/session-tabs/03-evidence/live.txt | probe tickets/session-tabs/03-evidence/live.txt | Визуальный осмотр в тёмной и светлой темах, на узкой ширине, с длинными названиями, многими вкладками, фокусом и пустой полосой; снимки и GIF приложены; результат сверен с `tickets/session-tabs/mockups/index.html` и снимками; оператор подтвердил приёмку. |

## Примечания

Тикет закрывает Г4. Артефакты создаются при исполнении. Base-proof: критерии документации проверяются отсутствием обновлённого текста до правки; результат сохраняется в evidence-файле критерия. Push без прямого решения оператора не выполняется.

Статус: влит 2026-12-24
sync: слито в локальный `master`, push не выполнялся без прямой команды оператора

Решение оператора: обновить только UI-эталоны `*.expected.md` в `snapshots/web/` без изменения `.jsonl` и `SessionEventMap`. Предсуществующие падающие веб-проверки и два статических гейта учтены штатными пометками долга; подробности записаны в `docs/reference/fork-known-red-baseline.md` и `03-evidence/gates.txt`.

Панель: reviewer-spec → minimax-high, high; reviewer-tests → minimax-high, high; reviewer-code → minimax-high, high; reviewer-kb → minimax-high, high. Пропусков областей нет, все четыре роли стартовали одним сообщением без рассрочки. Вердикты прогона: reviewer-spec, reviewer-code и reviewer-kb — принять с находками; reviewer-tests — вернуть. Обязательные замечания закрыты доработкой: стабилизированы `rail-search-expand` и `subagent-conversation`, исправлены неточности справочника базы, уточнены причины в пометках `plain-error`, обновлены доказательства. Повторный прогон панели не проводился.

Метрики: плановых осмотров воркера — более 40 (точный подсчёт не вёлся); поправок воркеру — 1; перезапусков воркера — 1 по прямому решению оператора; доработок — 2 (исправление наложения полосы на кнопку drawer и закрытие обязательных замечаний панели); запусков ролей — 7 (воркер 2, механик 1, панель 4). Пойманные отклонения: цель `master` изменилась до автоприёмки коммитом оператора `47868bb565` — учтена слиянием в ветку по решению оператора; старый воркер остановлен и заменён новым по решению оператора. Диапазон обзора: `git diff refs/ontoship/review/session-tabs/03/base..refs/ontoship/review/session-tabs/03/tip`. Проектный артефакт обзора: не объявлен паками — пробел отчёта. Дословный `test:web` ранее дал RC=1 из-за параллельной гонки серийного HMR с пулом; доказательный финальный прогон выполнен штатным CI-порядком `test:web:ci` с RC=0.
