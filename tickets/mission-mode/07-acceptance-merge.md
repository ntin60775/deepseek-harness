# Тикет 07 — Приёмка исполнения и мерж по рёбрам

Блокеры: 06
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г10, Г11, Г12.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

Исполнители доходят до «готов к merge»; лид показывает сводку, оператор принимает проход; миссия мержит ветки в порядке рёбер. Конфликт останавливает мерж и уводит фазу в дизайн с отметкой возврата.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К7.1 | Г11 | tickets/mission-mode/07-evidence/acceptance.txt | probe tickets/mission-mode/07-evidence/acceptance.txt | сводка прохода называет тикеты, прогнанные тесты и дифф; без приёмки мерж не начинается; отказ возвращает замечание исполнителю |
| К7.2 | Г10 | tickets/mission-mode/07-evidence/merge-order.txt | probe tickets/mission-mode/07-evidence/merge-order.txt | мерж идёт в порядке рёбер в ветку миссии; конфликт ставит отметку возврата и уводит фазу в дизайн |
| К7.3 | Г12 | tickets/mission-mode/07-evidence/page-merge.txt | probe tickets/mission-mode/07-evidence/page-merge.txt | карточка мержа показывает шаги и состояние каждой ветки |

## Примечания

Слияние ветки миссии в базовую — действие оператора, не миссии.
