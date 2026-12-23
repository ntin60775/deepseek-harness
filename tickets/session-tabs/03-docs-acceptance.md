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
