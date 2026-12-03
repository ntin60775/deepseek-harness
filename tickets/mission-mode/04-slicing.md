# Тикет 04 — Нарезка по приложениям

Блокеры: 03
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г6, Г12.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-03

## Демо-путь

Лид режет дизайн на тикеты по приложениям с рёбрами и демо-путями, оператор принимает каждый отдельным вопросом; в юните появляются `00-obligations.md` и `00-logic-report.md`, валидатор зелёный.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К4.1 | Г6 | tickets/mission-mode/04-evidence/tickets.txt | probe tickets/mission-mode/04-evidence/tickets.txt | нарезка — тикеты-срезы по приложениям, каждый с демо-путём, критериями и рёбрами; каждый принят оператором |
| К4.2 | Г6 | tickets/mission-mode/04-evidence/check.txt | probe tickets/mission-mode/04-evidence/check.txt | `validate_criteria.py --check` зелёный и пишет `00-obligations.md` |
| К4.3 | Г6 | tickets/mission-mode/04-evidence/logic-report.txt | probe tickets/mission-mode/04-evidence/logic-report.txt | `logika` по спеке и тикетам пишет `00-logic-report.md` с триажем; без отчёта `ship` не стартует |
| К4.4 | Г6 | tickets/mission-mode/04-evidence/unit-commit.txt | probe tickets/mission-mode/04-evidence/unit-commit.txt | спека, тикеты и записи гейтов закоммичены в ветку миссии до спавна исполнителей |

## Примечания

Критерии тикетов — форма `probe` с артефактом в `evidence/`; `pytest`-форма в TS-репозитории не разрешается.
